# Vertix design system

## Bauhaus archival studio

The shared static wordmark combines a disc, triangle and square with Vertix. The landing page uses a centred headline framed by three matte shapes on a rail and an arc. The five index tabs introduce the sample reading desk. Only Invoice has a working sample.

## Palette and type

The canonical tokens live in `frontend/src/styles/base.css`.

| Role | Colors | Use |
| --- | --- | --- |
| Paper, stone, sheet | `#F6F2E9`, `#EAE3D2`, `#FAF8F3` | Hero, desk and raised panels |
| Ink and graphite | `#141413`, `#575550` | Headings and secondary text |
| Vermilion | `#D93829` | Primary action, large italic accent, active underline |
| Cobalt | `#1F4E8C` | Counterweight, links and focus |
| Ochre | `#E6A82E` | Wedge and registration marks |
| Error ink and control edge | `#A62B20`, `#857F73` | Warning text and boundaries |

Use Plus Jakarta Sans for headings and UI, Newsreader Italic for the focal words and IBM Plex Mono for index tabs, amounts and identifiers. Use white lettering on the solid vermilion primary action for contrast.

## Motion

Anime.js controls the one-time assembly. GSAP coordinates the pointer offsets and reversible ScrollTrigger timeline. Flip connects category marks and animates the existing document reader frame. Only the decorative edge changes shape with scroll velocity. Lenis runs on the landing route with a single GSAP tick. Form controls and viewers use native scrolling.

Reduced motion renders the composed scene at rest. Subtle motion shortens the entrance and limits travel. The static brand and real document content remain stable.

## Workspace interactions

Use spring easing on interactive rows, navigation options, and selections. Reserve enough space for the lifted item within the group and keep nearby rows stationary. Keyboard focus remains visible independently of pointer hover.

The preview takes 60% of the split view and stacks at 1060 pixels and below or when the available workspace width falls below 920 pixels. Fit to page is the default. Fit to width permits vertical document scrolling. The percentage shows zoom relative to the selected fit mode. Only a deliberate zoom past 100% enables horizontal panning in the viewer. Expand keeps the current page, and Escape returns focus to the expand button.
