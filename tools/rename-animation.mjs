// rename-animation.mjs — rename one animation clip: the .fbx file AND
// every reference to it, in one operation.
//
//   node tools/rename-animation.mjs <OldName> <NewName>
//       [--slot <actionKey>] [--slot-type actions|extra]
//       [--note "..."] [--category <destCategory>] [--dry-run]
//
// OldName / NewName are bare clip names, no .fbx (e.g. Walking,
// Walk_Carry_Heavy_Front). The new name must follow the convention in
// assets/animations/NAMING.md: <Action>_<Equip>_[<Modifier>_]
// <Direction|Position>[_<Variant>], PascalCase segments.
//
// What it does:
//   1. git mv assets/animations/<Old>.fbx assets/animations/<New>.fbx
//   2. Boundary-aware filename replacement in every repo text file
//      (.html/.js/.json/.md, excluding node_modules, .git, the registry,
//      and the animations dir itself): "<Old>.fbx" -> "<New>.fbx" and
//      the quoted bare token "<Old>" -> "<New>". The boundary checks
//      matter: "Walking.fbx" must not rewrite "Crouched_Walking.fbx",
//      and bare "Walking" must not rewrite "Walking away" prose.
//   3. Manifest (assets/animation-manifest.json): if --slot is given,
//      sets actions/extraClips[<slot>] = <New>.fbx and inserts
//      <New>.fbx into the files list in alphabetical position.
//      If --category is given and differs from the clip's current
//      category, moves the clip between categories (manifest +
//      viewer ANIMS + viewer ANIM_CATEGORIES).
//   4. Registry (assets/animation-names.json): renames the key, sets
//      file/slot/note/category, appends <Old> to previousNames.
//   5. Verifies no reference to the old name remains and reports
//      every file it changed.
//
// It does NOT clear the clip from any other slot it filled (a file can
// be a stand-in for one slot while truly filling another — see the
// walk slot). It does NOT write prose notes into the manifest's
// substitutionsAndGaps; those are hand-written per rename.
// It does NOT commit. Run node --check on edited pages, then commit.

import { execSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const MANIFEST = path.join(ROOT, 'assets', 'animation-manifest.json');
const REGISTRY = path.join(ROOT, 'assets', 'animation-names.json');
const VIEWER = path.join(ROOT, 'viewer.html');
const ANIM_DIR = path.join(ROOT, 'assets', 'animations');

// Convention: PascalCase segments separated by underscores.
const NAME_RE = /^[A-Z][A-Za-z0-9]*(_[A-Z][A-Za-z0-9]*)*$/;

function fail(msg) { console.error('rename-animation: ' + msg); process.exit(1); }
function esc(s) { return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'); }

const args = process.argv.slice(2);
const positional = [];
const flags = {};
for (let i = 0; i < args.length; i++) {
  const a = args[i];
  if (a === '--dry-run') flags.dryRun = true;
  else if (a === '--slot') flags.slot = args[++i];
  else if (a === '--slot-type') flags.slotType = args[++i];
  else if (a === '--note') flags.note = args[++i];
  else if (a === '--category') flags.category = args[++i];
  else if (a.startsWith('--')) fail('unknown flag ' + a);
  else positional.push(a);
}
if (positional.length !== 2) {
  fail('usage: node tools/rename-animation.mjs <OldName> <NewName> [--slot <key>] [--slot-type actions|extra] [--note "..."] [--category <cat>] [--dry-run]');
}
const [oldName, newName] = positional;
if (!NAME_RE.test(oldName)) fail(`old name "${oldName}" is not a PascalCase clip name`);
if (!NAME_RE.test(newName)) fail(`new name "${newName}" does not follow the convention (<Action>_<Equip>_[<Modifier>_]<Direction|Position>[_<Variant>], PascalCase segments) — see assets/animations/NAMING.md`);
if (flags.slotType && flags.slotType !== 'actions' && flags.slotType !== 'extra') fail('--slot-type must be actions or extra');
if (flags.slot && !flags.slotType) flags.slotType = 'actions';

const oldFile = oldName + '.fbx';
const newFile = newName + '.fbx';
const oldPath = path.join(ANIM_DIR, oldFile);
const newPath = path.join(ANIM_DIR, newFile);
if (!fs.existsSync(oldPath)) fail(`no such file: assets/animations/${oldFile}`);
if (fs.existsSync(newPath)) fail(`target already exists: assets/animations/${newFile}`);

// Insert a key into an object at its alphabetical position, keeping the
// existing keys in their current order (the manifest sections are
// alphabetical except for a few appended keys — do not re-sort them).
function insertKeySorted(obj, key, value) {
  const out = {};
  let inserted = false;
  for (const [k, v] of Object.entries(obj)) {
    if (!inserted && k.localeCompare(key, undefined, { sensitivity: 'base' }) > 0) {
      out[key] = value;
      inserted = true;
    }
    out[k] = v;
  }
  if (!inserted) out[key] = value;
  return out;
}

// --- 1. git mv ---------------------------------------------------------
console.log(`rename: ${oldFile} -> ${newFile}`);
if (!flags.dryRun) {
  try { execSync(`git mv ${JSON.stringify('assets/animations/' + oldFile)} ${JSON.stringify('assets/animations/' + newFile)}`, { cwd: ROOT, stdio: 'pipe' }); }
  catch (e) { fail('git mv failed: ' + (e.stderr || e.message)); }
  console.log('  git mv done');
} else console.log('  [dry-run] git mv skipped');

// --- 2. Boundary-aware text replacement across the repo --------------
const fbxRe = new RegExp(`(?<![A-Za-z0-9_])${esc(oldName)}\\.fbx`, 'g');
const bareRe = new RegExp(`(["'])${esc(oldName)}\\1`, 'g');
const TEXT_EXTS = new Set(['.html', '.js', '.json', '.md']);
const SKIP_DIRS = new Set(['.git', 'node_modules']);
const changed = [];
function walk(dir) {
  for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {
    if (ent.isDirectory()) {
      if (SKIP_DIRS.has(ent.name)) continue;
      if (path.join(dir, ent.name) === ANIM_DIR) continue;
      walk(path.join(dir, ent.name));
      continue;
    }
    if (!TEXT_EXTS.has(path.extname(ent.name))) continue;
    const p = path.join(dir, ent.name);
    if (p === REGISTRY) continue; // handled structurally below
    let text = fs.readFileSync(p, 'utf8');
    const before = text;
    let n = 0;
    text = text.replace(fbxRe, (m) => { n++; return m.replace(oldName + '.fbx', newFile); });
    text = text.replace(bareRe, (m, q) => { n++; return q + newName + q; });
    if (text !== before) {
      changed.push({ file: path.relative(ROOT, p), count: n });
      if (!flags.dryRun) fs.writeFileSync(p, text);
    }
  }
}
walk(ROOT);
for (const c of changed) console.log(`  ${c.file}: ${c.count} reference(s)`);

// --- helpers for structured edits --------------------------------------
function readJson(p) { return JSON.parse(fs.readFileSync(p, 'utf8')); }
// Write JSON the way the repo's JSON files are written: 2-space indent,
// trailing newline, and non-ASCII characters as \uXXXX escapes (the
// manifest uses \u2014 for em-dashes — a plain JSON.stringify round-trip
// would rewrite those lines as raw characters and pollute the diff).
function writeJson(p, obj) {
  const text = JSON.stringify(obj, null, 2).replace(/[^\x00-\x7F]/g, (ch) => '\\u' + ch.charCodeAt(0).toString(16).padStart(4, '0'));
  fs.writeFileSync(p, text + '\n');
}

// --- 3. Manifest: slot assignment + files-list insert ------------------
const manifest = readJson(MANIFEST);
if (flags.slot) {
  const section = flags.slotType === 'extra' ? manifest.extraClips : manifest.actions;
  if (!section) fail(`manifest has no ${flags.slotType} section`);
  const updated = insertKeySorted(section, flags.slot, newFile);
  if (flags.slotType === 'extra') manifest.extraClips = updated; else manifest.actions = updated;
  console.log(`  manifest: ${flags.slotType}.${flags.slot} = ${newFile}`);
  // Keep the files list in sync: insert the new file in alphabetical
  // position among the alphabetical run (the list has an appended tail,
  // so do not re-sort it wholesale). The text sweep already swapped
  // oldFile -> newFile in place, so skip the insert when oldFile is
  // present (in a dry run the sweep has not written yet).
  if (!manifest.files.includes(newFile) && !manifest.files.includes(oldFile)) {
    let idx = manifest.files.findIndex((f) => f.localeCompare(newFile, undefined, { sensitivity: 'base' }) > 0);
    if (idx < 0) idx = manifest.files.length;
    manifest.files.splice(idx, 0, newFile);
    console.log(`  manifest: files += ${newFile} (position ${idx})`);
  }
}
// Category move (manifest + viewer), if requested.
let fromCategory = null;
if (flags.category) {
  for (const [cat, items] of Object.entries(manifest.categories || {})) {
    if (items.includes(newFile) || items.includes(oldFile)) { fromCategory = cat; break; }
  }
  if (fromCategory && fromCategory !== flags.category) {
    const src = manifest.categories[fromCategory];
    const i = src.indexOf(newFile);
    if (i >= 0) src.splice(i, 1);
    if (!manifest.categories[flags.category]) manifest.categories[flags.category] = [];
    manifest.categories[flags.category].push(newFile);
    console.log(`  manifest: category ${fromCategory} -> ${flags.category}`);
  } else if (!fromCategory) {
    if (!manifest.categories[flags.category]) manifest.categories[flags.category] = [];
    manifest.categories[flags.category].push(newFile);
    console.log(`  manifest: category += ${newFile} under ${flags.category}`);
  }
}
if (!flags.dryRun) writeJson(MANIFEST, manifest);

// --- viewer category move (ANIM_CATEGORIES + ANIMS array) ---------------
if (flags.category && fromCategory && fromCategory !== flags.category) {
  let v = fs.readFileSync(VIEWER, 'utf8');
  // ANIM_CATEGORIES: '<cat>': [..., '<old>', ...] — remove the new name
  // from the source category, append it to the destination category.
  const srcM = v.match(new RegExp(`'${esc(fromCategory)}': \\[([^\\]]*)\\]`));
  if (srcM) {
    let items = srcM[1].split(',').map((s) => s.trim()).filter(Boolean);
    items = items.filter((s) => s !== `'${newName}'` && s !== `"${newName}"`);
    v = v.replace(srcM[0], `'${fromCategory}': [${items.join(', ')}]`);
    const dstM = v.match(new RegExp(`'${esc(flags.category)}': \\[([^\\]]*)\\]`));
    if (dstM) {
      let dItems = dstM[1].split(',').map((s) => s.trim()).filter(Boolean);
      dItems.push(`'${newName}'`);
      v = v.replace(dstM[0], `'${flags.category}': [${dItems.join(', ')}]`);
    }
    // ANIMS flat array: move the token to sit after the last member of
    // the destination category group (the array is grouped by category).
    const animsM = v.match(/const ANIMS = \[([\s\S]*?)\];/);
    if (animsM) {
      let names = animsM[1].split(',').map((s) => s.trim().replace(/^"|"$/g, '')).filter(Boolean);
      names = names.filter((n) => n !== newName);
      const dstMembers = (manifest.categories[flags.category] || []).map((f) => f.replace(/\.fbx$/, ''));
      let insertAt = names.length;
      for (const m of dstMembers) {
        const at = names.indexOf(m);
        if (at >= 0) insertAt = at + 1;
      }
      names.splice(insertAt, 0, newName);
      v = v.replace(animsM[0], 'const ANIMS = [' + names.map((n) => `"${n}"`).join(',') + '];');
    }
    if (!flags.dryRun) fs.writeFileSync(VIEWER, v);
    console.log(`  viewer: category ${fromCategory} -> ${flags.category} (ANIMS + ANIM_CATEGORIES)`);
  }
}

// --- 4. Registry ---------------------------------------------------------
if (fs.existsSync(REGISTRY)) {
  const reg = readJson(REGISTRY);
  const entry = reg.clips[oldName] || { file: oldFile, category: fromCategory || flags.category || null, slot: null, slotType: null, status: 'unwired', note: '', previousNames: [] };
  delete reg.clips[oldName];
  entry.file = newFile;
  entry.previousNames = [...(entry.previousNames || []), oldName];
  if (flags.slot) { entry.slot = flags.slot; entry.slotType = flags.slotType; entry.status = flags.slotType === 'extra' ? 'extra' : 'wired'; }
  if (flags.note !== undefined) entry.note = flags.note;
  if (flags.category) entry.category = flags.category;
  reg.clips[newName] = entry;
  if (flags.slot) {
    reg.slots = reg.slots || {};
    reg.slots = insertKeySorted(reg.slots, flags.slot, { file: newFile, status: flags.slotType === 'extra' ? 'extra' : 'filled', note: flags.note || '' });
  }
  if (!flags.dryRun) writeJson(REGISTRY, reg);
  console.log(`  registry: ${oldName} -> ${newName}${flags.slot ? ` (slot ${flags.slot})` : ''}`);
} else {
  console.log('  registry: assets/animation-names.json not found — skipping (create it first)');
}

// --- 5. Verify no stale references remain -------------------------------
function grepOld(dir) {
  const hits = [];
  for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {
    if (ent.isDirectory()) {
      if (SKIP_DIRS.has(ent.name)) continue;
      if (path.join(dir, ent.name) === ANIM_DIR) continue;
      hits.push(...grepOld(path.join(dir, ent.name)));
      continue;
    }
    if (!TEXT_EXTS.has(path.extname(ent.name))) continue;
    const p = path.join(dir, ent.name);
    const text = fs.readFileSync(p, 'utf8');
    const fbxHits = (text.match(fbxRe) || []).length;
    const bareHits = (text.match(bareRe) || []).length;
    if (fbxHits + bareHits > 0) hits.push(`${path.relative(ROOT, p)}: ${fbxHits + bareHits}`);
  }
  return hits;
}
const stale = grepOld(ROOT);
if (stale.length) {
  console.log('  WARNING — stale references to ' + oldName + ' remain:');
  for (const s of stale) console.log('    ' + s);
} else console.log('  verified: no references to ' + oldName + ' remain in repo text files');

console.log(flags.dryRun ? '[dry-run] no files were changed.' : 'Done. Run node --check on edited pages, then commit.');
