# Double Agent: consolidation playtest and visual review

**Date:** 2026-12-03
**Browser:** Chromium via Playwright, local static server, 390 × 844 portrait viewport
**Scope:** All playable mission routes and Deathmatch modes were opened. Five routes reached their win state using the existing in-page test hooks; the report distinguishes those state/transition checks from a complete manual playthrough.

## Mission results

| Route | Playtest result | Evidence |
| --- | --- | --- |
| Courtyard campaign | Started the live mission, checked movement/HUD and confirmed black and white revolver and shotgun models loaded and attached. Did not collect all three intel items or reach exfil. | [Gameplay](output/playwright/latest-index-play.png) · [Start](output/playwright/latest-index-start.png) |
| Ballroom | Advanced the moon, note, and rose photo states to the car escape cinematic. The final escape interaction was not completed. | [Gameplay](output/playwright/ballroom-objectives-progress.png) · [Start](output/playwright/latest-ballroom-start.png) |
| Rochelle photo mission | Advanced the three-photo objective and north exit; Mission Complete reached. | [Gameplay](output/playwright/latest-ballroom-rochelle-play.png) · [Completion](output/playwright/rochelle-mission-complete.png) |
| Ballroom Handoff | Advanced the rendezvous and dialogue, handed control to Rochelle, completed the photos and north exit; Mission Complete reached. | [Gameplay](output/playwright/latest-ballroom-handoff-play.png) · [Completion](output/playwright/handoff-mission-complete.png) |
| Theater | Started the intro, advanced eight enemy-defeat states with the mission test hook, and waited for the bow; Mission Complete reached. | [Gameplay](output/playwright/latest-theater-play.png) · [Completion](output/playwright/theater-mission-complete.png) |
| Halloween | Started the mission, confirmed five terrorists and eleven civilians, stopped all five terrorists, and reached the win state. Retested the short cinematic and its Space skip. The expanded nest window now gives a clear view of the street. | [Gameplay](output/playwright/latest-halloween-play.png) · [Cinematic](output/playwright/latest-halloween-cinematic-nav.png) · [Completion](output/playwright/halloween-mission-complete.png) |
| Mall | Started the mission and advanced all four ground/upper-floor bomb defusals with the test hook; Mission Complete reached. Also launched Solo vs AI in the Mall with a white Shotgun and verified the correct BOT status and 5-round ammo HUD. | [Campaign gameplay](output/playwright/latest-mall-play.png) · [Solo AI Shotgun](output/playwright/fixed-mall-solo-ai-shotgun.png) · [Completion](output/playwright/mall-mission-complete.png) |
| Deathmatch | Checked black/white Revolver and Shotgun selections in the lobby; started Solo vs AI in Courtyard and Mall; started the Theater solo Katana Duel. Both Courtyard and Mall ammo/status readouts matched the selected weapon. Relay-backed human matches were unavailable because the Worker URL is not configured. | [Lobby](output/playwright/final-deathmatch-white-revolver-lobby.png) · [Courtyard](output/playwright/final-deathmatch-courtyard-solo-play.png) · [Mall](output/playwright/final-deathmatch-mall-solo-white-revolver-play.png) · [Katana Duel](output/playwright/final-deathmatch-katana-duel-play.png) |

The five hook-assisted wins verify completion-state transitions, not full manual navigation/combat. Courtyard exfil, Ballroom escape, and real two-client networking remain unverified. The automated browser also cannot verify physical touch/controller feel or audible output.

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
