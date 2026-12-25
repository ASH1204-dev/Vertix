# Vertix entrance studies

Open [the offline viewer](index.html) in a modern browser. Choose an entrance and a destination, scrub to a point and change the destination to compare the same moment. **Try scrolling** opens a separate, reversible scroll study. Use Back to return. Under reduced motion the scroll study goes directly to the final image. The gallery still lets you inspect frames manually.

Each stage ends on an image. Upload, sign-in, workspace and navigation are intentionally outside the prototype. The viewer is independent of the Vertix dev server, account, preferences, local documents and Presentation Studio.

| Study | Desktop board | Phone board | 6.5 s clip | Scroll to Bauhaus | Scroll to Sakura Horizon |
| --- | --- | --- | --- | --- | --- |
| Undercurrent | [Board](boards/current.jpg) | [Phone](boards/current-phone.jpg) | [MP4](previews/current.mp4) | [Bauhaus](stage.html?study=current&theme=bauhaus) | [Sakura](stage.html?study=current&theme=sakura) |
| Paper Swift | [Board](boards/swift.jpg) | [Phone](boards/swift-phone.jpg) | [MP4](previews/swift.mp4) | [Bauhaus](stage.html?study=swift&theme=bauhaus) | [Sakura](stage.html?study=swift&theme=sakura) |
| Iris | [Board](boards/iris.jpg) | [Phone](boards/iris-phone.jpg) | [MP4](previews/iris.mp4) | [Bauhaus](stage.html?study=iris&theme=bauhaus) | [Sakura](stage.html?study=iris&theme=sakura) |

## What you are seeing

The plates in art/current.png, art/swift.png, art/swift-phone.png and art/iris.png are generated concept artwork. Vertix lettering, fish, flight paths, masks, folds, motion and controls are browser compositions. The first three columns or positions in each sequence are captures of that isolated prototype. The last is the actual, settled local Vertix homepage. Desktop uses a 1440 × 810 CSS viewport captured at 1920 × 1080. Phone uses 390 × 844 captured at 780 × 1688. Original full-size PNGs are in [frames](frames/). Portrait and desktop boards read left to right, then top to bottom.

The films use the same rendering code, driven by a sample scroll at 30 fps. In the live scroll demos the skip and pause controls remain reachable during the scrub. In the films and boards they recede so the edge is visible. At other screen ratios a screenshot can leave unused space. Only a future live integration would reflow the real homepage. The stills preserve a single moment in Sakura’s moving landscape.

## Creative choice

**Paper Swift** is the clearest fit for a tool that transforms documents. A single ruled page takes three forms, as a bird, a turned corner and the page beneath it. The asymmetric script and physical fold are readable in reverse. I would soften the red slightly if the handoff to Sakura feels loud. **Undercurrent** is the calmer choice if that matters most. **Iris** makes the most of the lettering itself, with a brief readability tradeoff inside the opening.

The viewer contains the precise type settings, working hex colours, sequence, costs and phone treatment for each study. The swatches specify compositing colours and representative art tones. The photographs and painted surfaces contain more shades.

## Implementation plan after selection

- Mount only on a first, unanchored landing visit. Bypass for restored history, account callbacks, anchor links, deep links and returning users. The existing App.tsx routes for /workspace/*, /login, /signup and /reset-password must stay independent. Respect reduced motion at first paint and on change. For subtle motion, show the settled landing immediately.
- Read the existing experience from useExperience. Keep vertix-experience untouched. A separate seen preference could record completion or skip. No personal data is needed. If preferences are unavailable, use memory for that visit.
- Keep the live Landing tree mounted. Reuse its existing brand, Archivo, Plus Jakarta Sans, Newsreader, IBM Plex Mono, colour tokens, actions and focus order. No screenshot in production. Assemble the existing hero behind the opening at its resting pose to avoid two competing entrances. Let Sakura’s scene start only as it becomes visible.
- Use one route-local sticky wrapper around the reveal, about 112svh of extra travel on desktop or 84svh on phones. Progress comes directly from one GSAP ScrollTrigger with scrub enabled and no timed catch-up. Use smoothstep, 3p² − 2p³, for the moving boundaries. Ambient movement has its own phase and can pause without blocking scroll. Use the existing Lenis tick, native touch and browser keys. No second scroller or Framer Motion dependency.
- The current useStudioMotion.ts trigger starts at the studio top and measures to the paper edge. Keep the extra travel outside its measured range or offset that trigger to the end of the intro. Recalculate on resize and font readiness. Preserve the existing theme wash and hero assembly for visits that do not use the intro.
- Skip must cancel any pending smooth scroll, land immediately at the hero and focus the existing main region. Route focus into the page if a visible action is targeted, keep the overlay out of hit testing and never swallow wheel or touch events. A file drop, intake dialog, account event or navigation must bypass the intro. A keyboard user must be able to leave in either direction.
- Isolate render work from React state updates. Cache geometry on resize. Pause idle drawing offscreen or on document hide. In cleanup, revert the scoped GSAP context, remove tick callbacks, cancel pending frames, disconnect observers, abort listeners and release canvases and decoded assets. Never destroy another part of the page’s animation.
- Ship one approved direction only. Compress its art for responsive delivery and defer optional work. If a plate, font or mask fails, reveal the usable homepage immediately. A provisional target is under 500 KB for the chosen compressed plate. Test the combined hero and reveal on real phones before choosing a frame rate or committing to that target.

## Provenance and checks

Taste and Emil Kowalski’s skills were installed for Codex in this review folder, in addition to the user-level installation. Their CLI listings contained two and 23 top-level skills respectively. The work applies the type, print and colour studies, reversible movement, focus handling, responsive crops and reduced-motion checks. No external script is needed to view the result.

The camera reference was [Higgsfield Camera Controls](https://higgsfield.ai/camera-controls). The interaction references were [Paper Planes](https://www.awwwards.com/sites/paper-planes) and [The Museum of the World](https://www.awwwards.com/sites/the-museum-of-the-world). The design borrows the principles of following a subject and making progress spatial. No third-party artwork or site code was copied. [Fraunces](https://fontsource.org/fonts/fraunces) and Plus Jakarta Sans are included with their OFL notices in art/. The other two titles are original SVG paths for this exploration.

The offline smoke test is node tools/check.cjs from this directory in the workspace, using the installed Playwright browsers. It checks gallery controls, both destinations, reverse scrubbing, pause, keyboard skip and focus, replay, reduced motion, external requests and byte equality of all six endpoint screenshots. Chromium and WebKit run on desktop with simulated phone viewports. This is neither physical-device profiling nor a production app test. No implementation decision has been applied to Vertix.

