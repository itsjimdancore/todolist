# New page — main content area

Design spec for the main content area of the "new page" screen. The main area sits to the right of a sidebar and fills the rest of the window. Nothing else about the sidebar or navigation is covered here.

## Overview

- Creating a new page shows a blank page in the main area.
- The page fades in and slides up 10px over 0.3s, ease-out.
- The cursor goes straight into the title field.
- Font: Inter, falling back to `system-ui`.
- Body text: 15px, line-height 1.5.

## Layout

- The page column is centred, with `max-width: 760px`.
- Side padding: `clamp(20px, 6vw, 56px)`.
- Bottom padding: 160px.
- No cover: the content starts 72px from the top of the main area, below the top bar.
- With a cover: the content starts directly under the cover.
- Responsive: on phones the column is full width, keeping only the side padding.
- Breakpoints, as built in the app:
  - **Computers (861px and wider):** the page fills the main area. From 861px to 1099px the content starts 56px from the top instead of 72px.
  - **Tablets (561–860px):** the page opens in a modal card, `min(720px, 100%)` wide and up to 960px tall, with a 140px cover.
  - **Phones (560px and narrower):** the modal card is up to 760px tall, with 10px around it and an 18px radius. Column padding is `24px 18px 96px`, the cover is 120px, the icon 64px (overlapping the cover by half), the title 30px, body text 16px (so iOS doesn't zoom in), and the "Get started with" cards sit 2 per row, each 44px tall. Popovers hang from the top bar so they stay on screen.
  - **Small phones (400px and narrower):** the "Edited" label hides, side padding is 14px, and the title is 27px. At 340px and narrower, the cards stack in 1 column.
  - **Short screens (560px tall or less, such as phones in landscape):** the cover is 110px and the content starts 24px from the top. Below 520px tall, the modal card fills the screen.
  - Touch screens (no hover) always show the page actions and the cover buttons.

## Top bar

- Height 44px, padding `8px 14px`.
- Left: a breadcrumb.
  - An 18×18px icon tile, shown only if the page has an icon.
  - The page title, or "Untitled" when the title is empty.
  - A long title is truncated on one line with an ellipsis (`overflow: hidden; text-overflow: ellipsis; white-space: nowrap`).
- Right, in this order:
  - "Edited Jun 17" or "Created just now", in 13px muted text.
  - A "Share" text button.
  - An icon-only light/dark toggle: a moon icon on a 32×32px button.

## Cover

- Optional.
- A full-width solid colour band, 200px tall.
- Colours, from the app's notebook covers: `#1E4A44` (teal), `#2D6A4F` (mint), `#2F5F8A` (sky), `#5B4A8F` (violet), `#8E3B55` (rose).
- On hover, two buttons appear at the bottom right:
  - "Change cover" switches to the next colour in the list, wrapping round at the end.
  - "Remove" takes the cover away.
- Both buttons are 32px tall, with white text on `rgba(0,0,0,.45)` and a 6px radius.

## Page icon

- Optional.
- A 76×76px tile with a 16px radius.
- It shows the first letter of the title in upper case, or "U" when the page is untitled.
- The letter is 36px, bold, in the app's accent ink `#06211D`.
- Tile colours: `#4FC2B0` (the app's teal accent), `#95D4B3` (mint), `#8FB8E8` (sky), `#B9A7F0` (violet), `#E89BB3` (rose).
- Clicking the tile switches to the next colour, wrapping round at the end.
- With a cover, the tile overlaps the cover by 38px (`margin-top: -38px`) and has a 4px ring in the page background colour.

## Page actions row

- Up to three buttons. Each is 32px tall, with a small line icon and 14px muted text:
  - "Add icon", shown only when the page has no icon.
  - "Add cover", shown only when the page has no cover.
  - "Add comment".
- On a brand-new, empty page, the row is always visible.
- Otherwise the row is hidden. It fades in over 0.15s when the page is hovered or the row has keyboard focus (`:focus-within`).

## Title

- A single-line input with the placeholder "Untitled".
- 40px, bold, line-height 1.2, letter-spacing `-0.01em`, no border.
- Typing updates the breadcrumb title live.
- Enter moves the cursor to the first line of the body.

## Empty state ("Get started with")

- Shown only while the page has no blocks.
- A "Get started with" label in 13px muted text.
- Below it, a wrapping row of card buttons. Each card is 40px tall, with an 8px radius, the card background, 14px text and a line icon.
  - **Empty page** puts the cursor in the body.
  - **Project plan** inserts: Overview (H2), a text block, Core functionalities (H2), a bullet, Next steps (H2), a to-do.
  - **Event brief** inserts: a callout reading "Event brief: fill in the details below.", Details (H2), bullets "What:", "Where:", "When:" and "Tickets:", Organizer (H2), a text block.
  - **Meeting notes** inserts: Attendees (H2), a bullet, Notes (H2), a text block, Action items (H2), a to-do.

## Content blocks

- Blocks have no border, wrap automatically, and are edited in place.
- **Text**: 15px. Placeholder "Type something…".
- **Heading 1**: 30px, bold, 24px top margin.
- **Heading 2**: 23px, weight 650, 20px top margin.
- **Heading 3**: 18px, weight 600, 12px top margin.
- **Bulleted list**: a 6px round dot, with a 10px gap before the text.
- **To-do**: a 16px checkbox in the accent colour. A checked item gets a strikethrough and turns muted.
- **Callout**: card background, 8px radius, `14px 16px` padding. It starts with a 22px accent-coloured circle showing "!".
- **Divider**: a 1px line with 14px margin above and below.

## Slash command menu

- An input sits below the last line of the page.
  - Placeholder on an empty page: "Type '/' for commands, or just start writing…".
  - Once the page has content: "Type '/' for commands".
- Typing "/" opens a floating menu:
  - 320px wide, at most 340px tall. Longer content scrolls.
  - Sidebar-colour background, a 1px border, a 10px radius.
  - Shadow: `0 12px 32px rgba(0,0,0,.35)`.
- The menu is headed "Basic blocks". Each row has a 40×40px glyph tile, a name, and a muted description:

  | Glyph | Name | Description |
  |---|---|---|
  | Aa | Text | Just start writing with plain text. |
  | H1 | Heading 1 | Big section heading. |
  | H2 | Heading 2 | Medium section heading. |
  | H3 | Heading 3 | Small section heading. |
  | • | Bulleted list | Create a simple bulleted list. |
  | [ ] | To-do list | Track tasks with a checklist. |
  | ! | Callout | Make writing stand out. |
  | — | Divider | Visually divide blocks. |

- Typing after "/" filters the rows. "No results" shows when nothing matches.
- The highlighted row has the hover background.

## Markdown shortcuts

These work when typed at the start of the body input.

- `# ` makes a Heading 1.
- `## ` makes a Heading 2.
- `### ` makes a Heading 3.
- `- ` or `* ` makes a bullet.
- `[] ` makes a to-do.
- `> ` makes a callout.
- `---` makes a divider.

## Keyboard behaviour

- **While the slash menu is open**
  - ↑ and ↓ move the highlight.
  - Enter inserts the highlighted block.
  - Esc closes the menu.
- **Enter in a block**
  - In a bullet or to-do, Enter continues the list. On an empty item, it turns the item back into plain text instead.
  - In any other block, Enter adds a text block below.
- **Backspace in an empty block** deletes the block and moves the cursor to the previous block, or to the title if there is none.
- **Enter in the body input** adds the typed text as a paragraph.

## Animation

- Page entry: opacity 0 → 1 and `translateY(10px)` → 0, over 0.3s, ease-out.
- Page actions row: fades in over 0.15s.
- With `prefers-reduced-motion: reduce`, both animations are turned off.

## Theme tokens

| Token | Dark | Light |
|---|---|---|
| bg | `#191919` | `#FFFFFF` |
| surface | `#202020` | `#F7F7F5` |
| text | `#EDEDEC` | `#37352F` |
| muted | `#9B9A97` | `#6B6A65` |
| line | `#2F2F2F` | `#E9E9E7` |
| hover | `#2C2C2C` | `#EDEDEB` |
| card | `#252525` | `#F4F4F2` |

- Accent: `#4FC2B0` (the app's teal), with `#06211D` for text on it.
- In the app, the page uses the app's own tokens rather than this table: bg `--bg` `#0F1514`, surface `--surface` `#172120`, text `--fg` `#E5ECEA`, muted `--muted` `#94A5A0`, line `--line` `#2C3A37`, hover and card `--sunk` `#1E2A28`, accent `--accent` `#4FC2B0`. There is no light/dark toggle.

## Accessibility

- Use real `<button>` and `<input>` elements.
- The title and the body input have labels.
- Every icon-only button has an `aria-label`.
- Touch targets are at least 32–44px.
- Text contrast is at least 4.5:1 in both themes.
- Decorative icons are hidden from screen readers (`aria-hidden="true"`).

## States

1. **Brand-new empty page**
   - No cover and no icon. The content starts 72px from the top.
   - The page actions row is always visible: Add icon, Add cover, Add comment.
   - The title shows the placeholder "Untitled" and has the cursor.
   - The breadcrumb reads "Untitled", and the top bar shows "Created just now".
   - "Get started with" and its 4 cards show.
   - The body input reads "Type '/' for commands, or just start writing…".
2. **Page with a cover and icon**
   - A 200px cover band at the top.
   - The 76px icon tile overlaps the cover by 38px, with a 4px ring in the page background colour.
   - The breadcrumb shows the 18px icon tile before the title.
   - Hovering the cover shows "Change cover" and "Remove".
   - "Add icon" and "Add cover" are hidden. "Add comment" fades in on hover.
3. **Page with content**
   - The blocks show under the title, and "Get started with" is gone.
   - The page actions row is hidden until the page is hovered or focused.
   - The body input reads "Type '/' for commands".
   - The top bar shows "Edited {date}".
4. **Slash menu open**
   - The 320px "Basic blocks" menu floats under the body input, and the first matching row is highlighted.
   - Typing filters the rows, or "No results" shows.
   - ↑, ↓, Enter and Esc work as described under Keyboard behaviour.

## Wireframe: brand-new empty page

```
┌───────────────────────────────────────────────────────────────────┐
│ Untitled                       Created just now   Share   (☾)     │  44px top bar
├───────────────────────────────────────────────────────────────────┤
│                                                                   │
│                          (72px from the top)                      │
│        ☺ Add icon   ▭ Add cover   ✎ Add comment                   │
│                                                                   │
│        Untitled▌                                    40px bold     │
│                                                                   │
│        Get started with                                           │
│        +--------------+ +----------------+ +---------------+      │
│        | ▢ Empty page | | ☰ Project plan | | ✦ Event brief |      │
│        +--------------+ +----------------+ +---------------+      │
│        +-----------------+                                        │
│        | ✎ Meeting notes |                                        │
│        +-----------------+                                        │
│                                                                   │
│        Type '/' for commands, or just start writing…              │
│                                                                   │
│        |←──────────── max-width 760px ────────────→|              │
└───────────────────────────────────────────────────────────────────┘
```
