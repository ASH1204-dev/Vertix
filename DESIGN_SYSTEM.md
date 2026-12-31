# Vertix V2 design system

## Atlas

A folded field report connects one source to two outcomes. The cover, editable depth values and four-slide example use fictional measurements from `frontend/src/fixtures/atlas.ts`. The original JPEG illustration is local. Use the static, three-part Vertix mark in `Brand.tsx` and the matching favicon.

## Interface colors

The interface tokens live in `frontend/src/styles/atlas.css`. Use the aliases defined in `base.css` for surfaces, text, actions and states. The appearance preference uses `vertix-light`. Dusk changes the surrounding interface. PDF, image, sample and slide colors stay independent.

| Token | Daylight | Dusk | Use |
| --- | --- | --- | --- |
| Paper | #F2F3EC | #172928 | Work area |
| Sheet | #FAFBF6 | #1F3431 | Forms, dialogs and raised surfaces |
| Ink | #172F2B | #E9EEE5 | Main text |
| Graphite | #50645E | #B5C8C1 | Supporting text |
| Signal | #145849 | #A0D8BF | Actions and selected controls |
| On signal | #FFFFFF | #12342B | Text on primary actions |
| Error ink | #A53227 | #FFAFA1 | Validation messages with a written explanation |

## Type and layout

Use Newsreader for page titles, Figtree for controls and reading, and IBM Plex Mono for file or numeric details. Figtree ships with its OFL in `frontend/public/figtree/`. Keep body text at 15–17 px where practical. Use tabular figures for editable values.

The shared masthead links both tools and the library. The library groups saved work, creation and review in a collapsible sidebar. During review, align the original and fields side by side on larger screens and stack them at tablet widths. On small screens the slide inspector moves below the canvas with an explicit return control.

## Interaction

- Present both entry points immediately. Keep the example user-controlled and label synthetic material at the point of use.
- Use a short transition for a change of view and a shared spring for selection. Keep edits, exports and navigation independent of animation completion.
- Support system and in-app reduced motion, keyboard focus and modal dismissal. Keep the active field associated with its evidence. Label changed values and offer recovery.
- Only interface preferences belong in browser storage. Studio content lasts until the user leaves the editor. Document persistence follows the selected service.
- Existing links to `/archive`, `/archive/entrance` and `/#example` retain the earlier walkthrough and its separate appearance preference.
