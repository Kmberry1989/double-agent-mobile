# Animation filename convention

Single rule: **the filename says what the clip actually depicts** — action,
what is in the hands, and direction — so a name is never a guess.

## The pattern

```
<Action>_<Equip>_[<Modifier>_]<Direction|Position>[_<Variant>].fbx
```

| Segment | Meaning | Examples |
|---|---|---|
| `Action` | What the body is doing (PascalCase verb) | `Walk`, `Run`, `Idle`, `Aim`, `Fire`, `Reload`, `Crouch`, `Crawl`, `Climb`, `Carry`, `Turn`, `Strafe`, `Jump`, `Fall` |
| `Equip` | Weapon / prop in hand, or the load | `Rifle`, `Pistol`, `Unarmed`, `Carry` (heavy item / character in both hands), `Box`, `Sword` |
| `Modifier` | Only when it changes the read | `Heavy` (a heavy load, not a light one) |
| `Direction` / `Position` | Where the body goes, or where the load sits | `Forward`, `Backward`, `Left`, `Right`, `Front` (carried in front of the body) |
| `Variant` | Alternate take of the same move | `_2`, `_Arc`, `_Crouch` |

Omit a segment only when it adds nothing (`Idle` needs no direction).
PascalCase, underscores only, no spaces, no version numbers in the name —
history lives in `assets/animation-names.json` (`previousNames`), not in
the filename.

## Examples (live renames, 2026-12-01)

| Old (misleading) | New | Why |
|---|---|---|
| `Walk_Forward.fbx` | `Walk_Rifle_Forward.fbx` | It is a forward walk with a rifle carried in both hands (left hand high on the foregrip). The bare name hid the weapon. |
| `Walking.fbx` | `Walk_Carry_Heavy_Front.fbx` | It is a walk while carrying one heavy large item / character in both hands in front — hands held steady at waist height, no arm swing. It was misfiled as the plain walk. |

## The plain walk — filled 2026-12-05

The plain unarmed walk slot (`walk`) is filled by `Walk_Unarmed_Forward.fbx`:
a relaxed forward walk, arms swinging at the sides, weapon lowered.
Kyle supplied it 2026-12-05 (uploaded as `Walking.fbx`) and it was verified
by pose inspection — arms swing ±0.12 m at the sides, hands at hip height,
feet plant in front and push back, clean 30-frame loop. The
`Walk_Carry_Heavy_Front.fbx` stand-in is retired from `walk` (it stays on
the `carryWalk` slot, which is its real use).

Two more walk clips arrived with it, filed as extras:

| File | What it is |
|---|---|
| `Walk_Unarmed_Backward.fbx` | Unarmed backwards walk — stance foot moves forward (body travelling backward), arms hang at the sides with minimal swing. Extra slot `walkBack`. |
| `Walk_Unarmed_Forward_2.fbx` | Second take of the unarmed relaxed forward walk — distinct from `Walk_Unarmed_Forward` (32 frames vs 30, more hip bob), not a duplicate. Extra slot `walkForward2`. |

## Legacy names

Older clips do not all follow this pattern yet (e.g. `Rifle_Walk.fbx`
is the same pattern as `Walk_Rifle_Forward`, word order aside).
Do **not** mass-rename them. Rename one clip at a time, through the
viewer or `tools/rename-animation.mjs`, when Kyle asks for it — and
never create two files that would read the same under this pattern
(`Rifle_Walk.fbx`, if ever renamed, needs a variant suffix such as
`Walk_Rifle_Forward_2`, because `Walk_Rifle_Forward` is taken).

## How a rename is done

A rename is one operation: the `.fbx` file moves **and** every reference
moves with it — the registry, the manifest (`actions` / `extraClips` /
`files` / `categories`), the viewer (`ANIMS` + categories), and every
game page that hardcodes the filename. The repeatable script is
`tools/rename-animation.mjs`; the viewer (Names panel) generates the
exact command for any rename Kyle composes. A rename is not complete
until the file **and** every code reference are updated and live.
