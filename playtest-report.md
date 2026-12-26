# Double Agent: consolidation playtest and visual review

**Date:** 2026-12-03
**Browser:** Chromium via Playwright, local static server, 390 × 844 portrait viewport
**Scope:** All playable mission routes and Deathmatch modes were opened. Five routes reached their win state using the existing in-page test hooks; the report distinguishes those state/transition checks from a complete manual playthrough.

## Mission results

| Route | Playtest result | Evidence |
| --- | --- | --- |
| Courtyard campaign | Started the live mission, checked movement/HUD and confirmed black and white revolver and shotgun models loaded and attached. Did not collect all three intel items or reach exfil. | [Gameplay](output/playwright/latest-index-play.png) · [Start](output/playwright/latest-index-start.png) |
| Ballroom | Advanced the moon, note, and rose photos, then let the 12-second Lambo escape cinematic finish; Mission Complete reached. | [Gameplay](output/playwright/ballroom-objectives-progress.png) · [Completion](output/playwright/final-ballroom-mission-complete.png) |
| Rochelle photo mission | Advanced the three-photo objective and north exit; Mission Complete reached. | [Gameplay](output/playwright/latest-ballroom-rochelle-play.png) · [Completion](output/playwright/rochelle-mission-complete.png) |
| Ballroom Handoff | Advanced the rendezvous and dialogue, handed control to Rochelle, completed the photos and north exit; Mission Complete reached. | [Gameplay](output/playwright/latest-ballroom-handoff-play.png) · [Completion](output/playwright/handoff-mission-complete.png) |
| Theater | Started the intro, advanced eight enemy-defeat states with the mission test hook, and waited for the bow; Mission Complete reached. | [Gameplay](output/playwright/latest-theater-play.png) · [Completion](output/playwright/theater-mission-complete.png) |
| Halloween | Started the mission, confirmed five terrorists and eleven civilians, stopped all five terrorists, and reached the win state. Retested the short cinematic and its Space skip. The expanded nest window now gives a clear view of the street. | [Gameplay](output/playwright/latest-halloween-play.png) · [Cinematic](output/playwright/latest-halloween-cinematic-nav.png) · [Completion](output/playwright/halloween-mission-complete.png) |
| Mall | Started the mission and advanced all four ground/upper-floor bomb defusals with the test hook; Mission Complete reached. Also launched Solo vs AI in the Mall with a white Shotgun and verified the correct BOT status and 5-round ammo HUD. | [Campaign gameplay](output/playwright/latest-mall-play.png) · [Solo AI Shotgun](output/playwright/fixed-mall-solo-ai-shotgun.png) · [Completion](output/playwright/mall-mission-complete.png) |
| Deathmatch | Checked black/white Revolver and Shotgun selections in the lobby; started Solo vs AI in Courtyard and Mall; started the Theater solo Katana Duel. Both Courtyard and Mall ammo/status readouts matched the selected weapon. Relay-backed human matches were unavailable because the Worker URL is not configured. | [Lobby](output/playwright/final-deathmatch-white-revolver-lobby.png) · [Courtyard](output/playwright/final-deathmatch-courtyard-solo-play.png) · [Mall](output/playwright/final-deathmatch-mall-solo-white-revolver-play.png) · [Katana Duel](output/playwright/final-deathmatch-katana-duel-play.png) |

The five hook-assisted wins verify completion-state transitions, not full manual navigation/combat. Courtyard exfil and real two-client networking remain unverified. The automated browser also cannot verify physical touch/controller feel or audible output.

## Visual and animation review

- Added camera-following procedural skyboxes to Courtyard, Mall, and Halloween. The Halloween preset includes a moon and stars; Courtyard uses a cloudy urban horizon; Mall uses a dusk gradient.
- Enabled soft PCF shadow maps and tuned directional key lights in Courtyard, Ballroom, Rochelle, Handoff, Theater, Halloween, and Mall. Character and prop meshes cast/receive shadows where supported; the existing point lights continue to supply local pools of light.
- Ballroom reads warm and legible; Theater retains a darker house with a focused stage key; Halloween preserves its night palette while the nest opening exposes more of the street; Mall retains its dusk setting. In the sampled Ballroom damask and Mall roof/building materials I saw no obvious seams or objectionable repetition, so no texture was regenerated.
- Main-menu Visual Lab offers CRT, Film Grain, Night Vision, Thermal, and clean shader views, plus a rotatable, lit 3D preview of the four black/white weapon GLBs. The revolver previews are centered despite the source model offsets.
- Mission shortcuts collapse into a corner-triggered drawer. Halloween’s camera intro hides the drawer controls until the cinematic ends; Space skips it.
- [Visual Lab weapon preview](output/playwright/final-menu-visual-lab.png) · [Shortcut drawer open](output/playwright/final-mission-shortcuts-drawer.png) · [Halloween intro](output/playwright/latest-halloween-cinematic-nav.png)
- Character models and motion appeared in the sampled play scenes. The console still reports non-blocking warnings: some Mixamo clips include thumb/middle/ring/pinky tracks absent from simpler rigs, and some FBX vertices exceed the four-weight limit. These can reduce hand motion or skin deformation quality; they need an asset-wide retarget/weight cleanup for a permanent fix. No capture showed a clearly broken pose, but a short browser pass cannot assess every clip/transition.

## Bugs found and fixed

- Deathmatch mode selection assumed the bot-count input had an enclosing label and crashed; it now reads the actual control structure.
- Switching to Solo Katana Duel could retain Kyle instead of the duel’s Rochelle default; fixed.
- Solo Katana Duel spawned behind/inside the Theater curtain; fixed spawn location and facing.
- Mall Deathmatch item preloading referenced an undefined `playerLoadout`; fixed to use the selected loadout.
- Mall Solo vs AI showed “Waiting for relay” and stale Pistol ammo despite an active bot and selected weapon; it now displays local BOT status and the selected magazine.
- Halloween’s elevated camera framing included a large portion of the nest ceiling; enlarged the window opening and rechecked the street view.
- The original black-and-white Revolver and Shotgun GLBs are integrated with the newer Deathmatch loadout/character code; Solo AI now correctly reports Shotgun 5/5 or Revolver 6/6.

No blocking app errors occurred in the final mission runs. Browser pointer-lock attempts can log Chromium’s `WrongDocumentError` in automation; pointer lock and mouse look should still be checked interactively. Older test runs had transient reference errors before the fixes above; the final targeted mode checks passed.

## Missed opportunities and next enhancements

- Manually clear Courtyard’s three intel items and exfil, and complete Ballroom’s final car escape without using test hooks.
- Normalize Mixamo animation tracks per destination skeleton and re-export rigs with no more than four skin weights per vertex; specifically inspect hands, feet, turns, weapon aiming, reloads, and transitions.
- Add weapon-specific in-match models, reload/pump feedback, and distinct muzzle/tracer effects to Mall Deathmatch so the selected revolver/shotgun also affects moment-to-moment presentation.
- Configure the Cloudflare Deathmatch relay and run a two-client match, reconnect, scoring, and mobile-device input checks.
- Validate touch targets, frame rate, shadow cost, and screen-reader/focus behavior on real phones and gamepads; the current browser pass used simulated portrait layout.

## Stealth interaction follow-up

**Date:** 2026-12-25

- Added a compact contextual cue for rear choke takedowns and body carry/drop, with accessible button labels that change when an action becomes available.
- Carrying a body slows movement, disables sprint and roll, and can attract patrols within close range. Dropping a body reports whether it is concealed or exposed; a patrol that finds an exposed body now gives a clear alert message.
- Locked mouse, keyboard, touch, and gamepad actions during takedown cinematics so movement and roll cannot break the choke or killshot camera. Cinematic durations now use elapsed real time while movement physics retain the frame cap.
- Playwright checks used `?test=stealth` with synthetic guard positions. The actual Mixamo choke pair loaded at 10.9 seconds each with 53 tracks; the choke completed, and the player and guard animation assets loaded. Other checks verified takedown eligibility/prompt, carry/drop, exposed-body discovery, and a concealed alcove drop.
- The bullet-time kill-cam check verified the shot fires, slow motion reaches 0.25× on a low frame cadence, the letterbox effect and “BULLET TIME” cue appear, the camera returns, and roll remains locked during the cinematic. No browser JavaScript errors occurred. Synthetic positioning checks state flow; real-device control feel and visual animation quality still need an interactive play session.

## Controls and mission sweep

**Date:** 2026-12-26

- Smoke-loaded the menu, Courtyard, Kai, Mall, Halloween, Theater, all three ballroom missions, Ballroom Thriller, Sandman Lab, the deathmatch lobby, and Controller Test. Started the playable pages and captured page errors. The sweep found an undefined `gpFireHeld` reference in Kai’s controller poll; it now uses the same render-clock fire cadence as Courtyard. Kai was rerun with synthetic controller start, fire, movement, and action presses with no page errors.
- Changed Theater’s 14-second curtain and stage entrance to advance on elapsed time while movement and combat keep their frame cap. A headless low-frame-rate run previously left the opening active past the expected time; after the change it ended and Space started a sword attack with no page errors.
- Exercised the shared gamepad adapter across Cross press/hold/release, stick deadzone and full range, R2 trigger hysteresis, and disconnect reset: 9 assertions passed.
- Checked portrait touch-control bounds at 390 × 844 for Courtyard, Kai, Mall, Halloween, Theater, Ballroom, Rochelle, and Handoff. Every rendered control stayed within the viewport; the controls remain available for each route’s intended interaction style.
- Ran mission state checks: Mall intro start/end and all 4 bombs defused to victory; Halloween stopped all 5 terrorists while leaving all 11 civilians untouched and avoided a fail state; Ballroom Thriller staged `thriller_part_1` with its camera transition; Sandman’s standalone mission started with the mission HUD and Call control visible.
- These are browser and synthetic-input checks. They do not replace an end-to-end human playthrough, a physical controller/phone pass, or a two-client deathmatch session.

## Mission completion follow-through

**Date:** 2026-12-26

- Courtyard: used the actual E interaction path to collect all three intel items and extract. The mission completion overlay showed 3/3 intel and health 100; no page errors occurred. Test-only player repositioning was used to reach each objective directly.
- Ballroom: ran the opening dialogue, all three photo windows, the treat-then-photo interaction for Moxie, Mabel, and Margo, and the white Lambo escape to the win screen. The car model loaded; test-only player repositioning put Rochelle beside each target. No page errors occurred.
- The first low-frame-rate escape check remained active after 45 seconds. Ballroom’s opening and escape timers now advance from elapsed time independently of the gameplay frame cap; the 12-second escape then completed and showed the expected win text.

## Gunshot reaction and impact follow-up

**Date:** 2026-12-26

- Courtyard and Kai now select gunshot death clips by shot direction, favor headshot reactions for high hits, and keep victim knockback active after lethal damage. Shotgun, sniper rifle, and RPG hits have stronger impulses than standard rounds.
- Mall and Halloween use directional death pools for terrorists and civilians, with the same bounded soft blood mist and attached hit decal. Civilian hits do not increment the terrorist objective count.
- Headless smoke checks loaded Courtyard, Kai, Mall, and Halloween without page errors or failed local asset requests. Direct effect checks confirmed mist creation and a model-attached character decal. All four module scripts pass syntax checks.
- Remaining visual check: inspect close-range hit placement on each character model and confirm the different Mixamo reactions blend cleanly on the specific Mall/Halloween civilian rigs. Character marks are surface decals attached to the hit mesh, not geometry damage.
