Original prompt: Inspect the new untracked black and white revolver and shotgun models in assets/weapons and the latest merged Deathmatch loadout and character code; integrate them, playtest every mission, capture screenshots, and report the experience, bugs, missed opportunities, and possible enhancements.

This file began as a running log from the older checkout. The final consolidated result is now based on current `origin/main` (`fd19fbbaa22dfbc28cbe248fff6d2b4de78aaac1`) in branch `codex/project-consolidation`; the older checkout/branch names below describe the investigation history, not the final publication target. Full current report: `playtest-report.md`.

## Implementation

- In the current checkout, added Revolver and Shotgun to the Courtyard loadout cycle, with 6- and 5-round magazine sizes, white/black model mappings, keyboard selection (3/4), Tab cycling, touch weapon cycling, per-weapon reload, ammo HUD, and README controls.
- The current checkout is main at 964839a, 62 commits behind origin/main. To inspect and patch the latest merged game code without overwriting the current checkout, created branch codex/deathmatch-weapons-playtest in a separate worktree at /tmp/double-agent-mobile-latest-review and copied the four untracked user models there.
- Latest merged code already included Deathmatch weapon/character options and mappings for both weapon finishes. Fixed these playtest blockers in the separate worktree:
  - Deathmatch lobby mode selection crashed because botCount has no closest label; now toggles its preceding label.
  - Solo duel selected Kyle_combat instead of the intended Rochelle default when changing modes; corrected the default check.
  - Solo duel spawned the player inside the stage curtain; now places the player at the duel spawn and faces the bot.
  - Mall Deathmatch preloading referenced an undefined playerLoadout; now uses the loadout query parameter.
  - Mall Deathmatch Solo vs AI showed a stale Pistol magazine and “Waiting for relay”; now initializes the selected weapon's ammo and reports BOTs active.
- Verified latest Mall Solo vs AI starts with the white Shotgun, displays Shotgun · 5 / 5 and BOTs active, with the player and bot present. Latest Theater solo duel starts onstage with a clear view.

## Playtest scope and results

I launched all seven non-Deathmatch mission routes plus the Deathmatch lobby/solo modes. I manually opened each mission and started it; objective sequences below were advanced with existing in-page test hooks where noted, so these results validate mission logic/state transitions but are not a claim of full manual navigation or combat playthrough. Courtyard was observed in gameplay but not completed.

| Route | Result | Screenshot |
| --- | --- | --- |
| Courtyard | Entered live mission and inspected weapon HUD/models. Did not reach exfil; no objective test hook exposed. | output/playwright/latest-index-play.png |
| Ballroom | Advanced moon → note → rose photos to the car escape cinematic. Did not complete the car escape sequence. | output/playwright/ballroom-objectives-progress.png |
| Rochelle | Advanced the three photos and north exit; Mission Complete reached. | output/playwright/rochelle-mission-complete.png |
| Handoff | Advanced the rendezvous/dialogue, switched control to Rochelle, completed three photos, exited north; Mission Complete reached. | output/playwright/handoff-mission-complete.png |
| Theater | Started the intro; forced eight enemy-defeat states through the test hook and waited for the bow; Mission Complete reached. | output/playwright/theater-mission-complete.png |
| Halloween | Started mission; test hook identified 5 terrorists and 11 civilians. Stopped all five terrorists; mission won and civilians were excluded. | output/playwright/halloween-mission-complete.png |
| Mall | Started mission; test hook defused all four bombs across ground and upper floor; Mission Complete reached. | output/playwright/mall-mission-complete.png |
| Deathmatch | Lobby previews checked white/black Shotgun and Revolver choices; played Courtyard Revolver/Shotgun, Mall Solo vs AI Shotgun, and Theater solo duel. Also exercised Solo vs AI lobby mode selection. No relay-backed human match was possible. | output/playwright/deathmatch-white-shotgun-lobby.png; output/playwright/deathmatch-black-shotgun-lobby.png; output/playwright/deathmatch-black-revolver-lobby.png; output/playwright/deathmatch-white-revolver-courtyard-game.png; output/playwright/fixed-mall-solo-ai-shotgun.png; output/playwright/fixed-solo-duel-spawn.png |

## Experience report

### Bugs found and handled

- Selecting a Deathmatch mode crashed in the lobby because the code assumed botCount was nested in a label.
- Solo duel's player spawned behind/inside the theater curtain and the bot could attack before the player had a view. The spawn fix shows the player and opponent across the stage.
- Solo duel mode switching retained Kyle_combat although duel rules require a two-handed character; default is now Rochelle_combat.
- Mall Solo vs AI threw ReferenceError: playerLoadout is not defined when preloading a thrown item.
- Mall Solo vs AI's HUD initially said “Waiting for relay” and advertised Pistol 12/12 despite an active local bot and chosen Shotgun. Both HUD issues are corrected.

### Issues still visible or unresolved

- The Mall code explicitly has no in-match weapon model or weapon switching; every Deathmatch weapon fires the same simple pistol tracer. The loadout's name, rate, range and magazine vary, but the selected shotgun/revolver is not visible during play. This makes the preview more representative than the actual match.
- Halloween gameplay screenshot has a large dark obstruction across the upper part of the view. It may be intentional nest geometry, but it blocks a substantial portion of the street and should be checked in a manual playthrough.
- Several character loads emit Three.js warnings: FBX vertices with more than four skin weights are truncated and animation tracks for missing Mixamo finger bones are ignored. They did not stop these runs, but can affect deformation or animation fidelity.
- The Deathmatch relay URL is unconfigured, so private-room create/join, real two-agent synchronization, reconnect, and relay scoring were not tested.
- Browser automation emitted a pointer-lock WrongDocumentError when trying to enter pointer lock. I used ordinary page clicks and state hooks instead. It is a browser automation limitation but means free-look/aim and physical-device input were not fully validated.
- Main Ballroom reached its escape cinematic but the remaining escape interaction was not completed; Courtyard was not won. These are playtest gaps, not assertions that those routes are broken.

### Enhancement opportunities

- Add a short mission objective/controls card and a compact optional Deathmatch rules disclosure; the lobby's long rules block makes the Start action easy to miss on smaller screens.
- Add weapon-specific Mall models, reload/pump feedback, muzzle effects, and at least per-weapon tracers so model selection carries into the match.
- Recheck Halloween sightline geometry and expose the full street from the player camera.
- Normalize character FBX skin weights and animation tracks during asset import to remove recurring warnings.
- Add a manual or automated completion checklist for Courtyard and the Main Ballroom escape path, plus a relay-backed two-client Deathmatch check once configured.

## Screenshot folder

All captures from this pass are in /Users/kyleberry/Documents/GitHub/double-agent-mobile/output/playwright/. Screenshots are raw viewport images; captures before/after mission completion and weapon previews are retained there.

## Latest visual, cinematic, and lighting pass

- Added procedural skyboxes to Courtyard, Mall, and Halloween; the cube follows the active camera so the horizon remains stable while looking around.
- Enabled PCF soft shadows and tuned the key light / shadow camera in Courtyard, all three Ballroom routes, Theater, Halloween, and Mall. Character/prop models and scene geometry now participate in shadows where their meshes support it.
- Added an opening, skippable Halloween camera move and temporary letterboxing. Mission shortcuts and the corner toggle fade away during the camera intro and return for play.
- Moved the persistent mission navigation into an offscreen slide-out drawer with an accessible corner toggle, Escape close, backdrop close, and 44px links.
- Added the main-menu Visual Lab: live CRT, grain, night-vision and thermal shader previews plus shadowed, rotatable 3D previews of all four new black/white weapon models.
- Enlarged the Halloween nest window opening after the original player camera was found to frame a large ceiling obstruction. The latest gameplay capture shows a clear street sightline; no texture regeneration was indicated by the visual checks (the sampled Ballroom damask and Mall roof/building materials showed no obvious seams or distracting repetition).
- Animation review found recurring non-blocking Mixamo warnings for absent finger-bone tracks on some rigs and FBX vertices with more than four skin weights. They did not prevent character motion in the captured scenes. A full asset-wide animation normalization pass remains recommended.
- Visual references: `output/playwright/latest-halloween-cinematic-nav.png`, `output/playwright/latest-menu.png`, `output/playwright/menu-visual-lab-crt.png`, plus the mission gameplay captures above.

See `playtest-report.md` for the consolidated per-route results, bug list, enhancements, and verification limits.
