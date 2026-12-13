# Library — Recents tab

Design spec for the **Recents** tab of the Library screen in a dark-mode note-taking app. It covers only what shows while Recents is the active tab. The other tabs appear only as inactive labels in the tab bar.

## Overview

- Recents is a table of every page the user has opened recently, newest visit first.
- From it, the user can find, open, select and manage pages without leaving the Library.
- Font: Inter, falling back to `system-ui`.
- Body text 15px. Column headers 14–15px, muted.

## Layout

- A full-width page on a dark background, `#191919`, with about 70px side padding.
- From the top down:
  1. Page header.
  2. Tab bar. When rows are selected, the selection toolbar sits at its left end.
  3. The table, filling the rest of the height and scrolling vertically.
- The table spans the full content width.

## Page header

- Left: the title "Library", 32px, bold, `#EDEDEC`.
- Right: a **New page** button.
  - Solid blue `#2383E2`, with white 14px semibold text.
  - 6px radius, about 32px tall, 12px horizontal padding.
- Clicking New page creates an untitled page and opens it.

## Tab bar

- A horizontal row of tabs. Each has a 16px line icon and a 15px label:

  | Tab | Icon |
  |---|---|
  | **Recents** (active) | clock |
  | Favorites | star |
  | Shared | two people |
  | Private | lock |
  | AI Meeting Notes | notes |
  | Skills | pencil-document |
  | Routines | none |

- Active tab (Recents):
  - A rounded pill background, `#2C2C2C`, 8px radius.
  - Bold white text, with the icon in full colour.
- Inactive tabs: muted text, `#9B9A97`, with a hover background.

## Selection toolbar

- Shown only while 1 or more rows are selected. It disappears when the selection is cleared.
- It sits at the left end of the tab bar.
- A bordered box: 1px `#373737` border, 6px radius, about 36px tall.
- Three parts, split by 1px dividers:
  1. "N selected" in blue `#2383E2`, for example "1 selected".
  2. A trash icon button that moves every selected page to Trash.
  3. A "…" (more) button that opens the same menu as right-click, applied to every selected page.

## Table toolbar (right side)

Three 28×28px icon-only buttons in the muted colour, at the right end of the tab bar:

- **Filter** (three stacked lines): filters the rows by a property, such as created by, source, or a date range.
- **Search** (magnifier): expands into an inline search field that filters the rows by page name as you type.
- **View settings** (sliders): choose which columns show, and the sort order.

## Table columns

- Header row: about 40px tall, 14px muted text, with a 16px icon on each header.
- Columns, left to right:

  | # | Column | Header icon | Width |
  |---|---|---|---|
  | 1 | Checkbox | none | about 32px |
  | 2 | Page name | document | about 30% |
  | 3 | Created by | person in a circle | auto |
  | 4 | Source | arrow/compass | auto |
  | 5 | Last edited time | clock | auto |
  | 6 | Last visited time | clock | auto |

- **Checkbox header:** selects or clears every row. When only some rows are selected, it shows the indeterminate state: a blue square with a white minus.
- **Source:** the parent page, the teamspace, or "Private", wherever the page lives.
- Headers are clickable to sort. The sorted column shows an arrow.

## Rows

- About 39px tall, separated by 1px `#2A2A2A` lines.
- **Page name:** the page's icon, then its name in 15px semibold `#EDEDEC`.
  - The icon is an emoji or custom icon, or a default document outline when there is none.
  - Long names are truncated with an ellipsis.
- **Sub-pages:** a row for a page with sub-pages shows a ▶ disclosure triangle at the far left, outside the columns. Clicking it expands the child pages beneath, indented.
- **Created by:** a 20px round avatar showing the initial (for example "J") on `#2F2F2F`, then the full name, for example "James Daniel".
- **Source:** an icon plus the parent's name. Blank for top-level pages. For example:
  - a lock icon + "Private"
  - a checklist icon + "Project Planner"
  - a page emoji + "GREATWALL"
  - a home icon + "[Workspace] HQ"
- Clicking the page name opens the page. Clicking a Source opens the parent.

Sample rows:

| Page name | Created by | Source | Last edited | Last visited |
|---|---|---|---|---|
| TOKEA | James Daniel | — | Jun 17 | 2h ago |
| GREATWALL | James Daniel | — | Nov 28, 2025 | 2h ago |
| SOLEASE | James Daniel | — | Jan 21 | 2h ago |
| PORTFOLIO | James Daniel | — | Sep 15, 2025 | Nov 3 |
| Project Planner | James Daniel | — | Dec 30, 2025 | Jun 13 |
| EASY SOURCE | James Daniel | Project Planner | Nov 24, 2025 | Dec 28, 2025 |
| ▶ OKR Goal Tracker (has sub-pages) | James Daniel | Private | Nov 28, 2025 | Dec 1, 2025 |
| DOCUMENTATION PHASE | James Daniel | GREATWALL | Nov 28, 2025 | Nov 28, 2025 |
| CHECKLIST GOALS | James Daniel | Private | Sep 25, 2025 | Nov 28, 2025 |

## Row states

- **Default:** transparent background.
- **Hover:**
  - Background `#252525`.
  - The row's checkbox appears in the left column.
  - A "…" button may appear at the end of the name cell.
- **Selected:**
  - Background `rgba(35,131,226,0.15)`, a dark blue tint.
  - A checked blue `#2383E2` checkbox with a white tick. The checkbox stays visible.
- **Context menu open:** the row keeps its selected or hover highlight for as long as the menu is open.

## Sorting and date formats

- Default sort: Last visited time, newest first.
- Visits within the last 24 hours show as relative time: "Just now", "5m ago", "2h ago".
- Dates in the current year: "Mon D", for example "Jun 17".
- Older dates: "Mon D, YYYY", for example "Nov 28, 2025".

## Right-click / "…" context menu

- **Opening:** at the cursor on right-click, or below the "…" button.
- **Position:** it stays inside the viewport, flipping up or left near the edges.
- **Panel:**
  - About 265px wide, with 6px padding.
  - Background `#252525`, 1px `#373737` border, 8px radius.
  - Shadow `0 12px 32px rgba(0,0,0,.45)`.
- **Search input** at the top:
  - Auto-focused, with the placeholder "Search actions…".
  - 6px radius, with a 2px blue `#2383E2` focus ring.
  - Typing filters the actions below by name.
- **Section label:** "Page", in muted 12px text.
- **Action rows:**
  - About 30px tall.
  - An 18px line icon, then a 14px label.
  - An optional shortcut hint, right-aligned, in muted 12px text.
  - Hover background `#2F2F2F`.
- **Groups**, split by 1px dividers:

  | Group | Action | Icon | Shortcut |
  |---|---|---|---|
  | 1 | Add to Favorites | star | |
  | 1 | Remove from Recents | eye with a slash | |
  | 1 | Edit icon | smiley | |
  | 1 | Rename | pencil in a square | Ctrl+Shift+R |
  | 2 | Open in new tab | arrow up-right | Ctrl+Shift+Enter |
  | 2 | Open in side peek | split panel | Alt+Click |
  | 3 | Copy link | chain link | |
  | 3 | Move to | curved arrow | Ctrl+Shift+P |
  | 3 | Move to Trash | trash can | Del |

- **Footer**, after a divider, in muted 12px text:
  - "Last edited"
  - a 16px avatar + "James Daniel"
  - "Jun 17, 2026, 2:42 PM"
  - "1 word, 5 characters", the page's word and character count

## Context menu actions

- **Add to Favorites:** adds the page to the Favorites tab and to the favorites in the sidebar. If the page is already a favorite, the label reads "Remove from Favorites" and does that instead.
- **Remove from Recents:** removes the row from this list only. The page itself is untouched. Shows an "Undo" toast.
- **Edit icon:** opens an icon picker (emoji, icons, upload, remove) anchored to the row's icon.
- **Rename:** turns the page name cell into an inline text field with the name selected. Enter saves, Esc cancels.
- **Open in new tab:** opens the page in a new browser or app tab.
- **Open in side peek:** opens the page in a panel that slides in from the right, while the Library stays visible.
- **Copy link:** copies the page's URL and shows a "Link copied" toast.
- **Move to:** opens a searchable picker of pages and teamspaces. Moving the page updates its Source column.
- **Move to Trash:** moves the page to Trash, removes its row, and shows a "Moved to Trash — Undo" toast.
- **With several rows selected:**
  - Every action applies to all of them.
  - Rename and Edit icon are hidden or disabled.
  - The footer shows "N pages".

## Multi-select behaviour

- Click a row's checkbox to toggle that row.
- Shift+click selects a range.
- Ctrl+click (Cmd+click on a Mac) toggles a single row.
- The header checkbox selects every row, or clears them all.
- Esc clears the selection.

## Keyboard shortcuts

- **In the table:**
  - ↑ and ↓ move the row focus.
  - Enter opens the focused page.
  - Space toggles the focused row's selection.
  - Del moves the selected pages to Trash.
  - Shift+F10, or the context-menu key, opens the menu for the focused row.
- **In the menu:**
  - Typing filters the actions.
  - ↑ and ↓ move the highlight.
  - Enter runs the highlighted action.
  - Esc closes the menu.

## Theme tokens

| Token | Value |
|---|---|
| bg | `#191919` |
| surface / menu | `#252525` |
| text | `#EDEDEC` |
| muted | `#9B9A97` |
| divider | `#2A2A2A` |
| border | `#373737` |
| hover | `#2C2C2C` |
| accent (blue) | `#2383E2` |
| selected row | `rgba(35,131,226,0.15)` |

## Accessibility

- **Table:** real table semantics (`role="grid"`). Each checkbox has a label, for example "Select TOKEA".
- **Menu:** `role="menu"`, with `role="menuitem"` items. Shortcut hints are exposed with `aria-keyshortcuts`.
- **Icon-only buttons** have `aria-label`s: "Filter", "Search", "View settings", "Delete selected", "More actions".
- **Contrast and focus:** text contrast is at least 4.5:1, and every control has a visible focus ring.

## States

1. **Default list**
   - The table shows every recent page, newest visit first.
   - No row is selected, and no checkboxes show.
   - The tab bar shows the tabs and, on the right, the table toolbar.
2. **Row hover**
   - The hovered row turns `#252525`.
   - Its checkbox appears, and a "…" shows at the end of its name cell.
3. **One row selected**
   - The row has the blue tint, with a checked blue checkbox.
   - The selection toolbar shows at the left of the tab bar: "1 selected", trash, "…".
   - The header checkbox shows the indeterminate state.
4. **Context menu open on a selected row**
   - The row keeps its tint.
   - The menu panel opens at the cursor, with the search input focused.
   - Below the search: the "Page" label, the three action groups, and the "Last edited" footer.
5. **Search active**
   - The Search button has expanded into a text field.
   - The table shows only the rows whose names match what's typed.
   - If nothing matches, the table says so.
6. **Empty Recents**
   - The table area shows: "No recent pages yet — pages you open will show up here."

## ASCII wireframe: one row selected, context menu open

```
Library                                                               [ New page ]

+-----------------------------+
| 1 selected |  🗑  |  …      |  (◷ Recents)  ☆ Favorites  ⚇ Shared  🔒 Private  ...   ≡  ⌕  ⚙
+-----------------------------+
 ----------------------------------------------------------------------------------------
 [−] | 🗎 Page name          | ◉ Created by    | ➚ Source  | ◷ Last edited | ◷ Last visited ↓
 ----------------------------------------------------------------------------------------
 [ ] | 🗎 TOKEA              | (J) James Daniel |           | Jun 17        | 2h ago
 [✓] | 🗎 GREATWALL       …  | (J) James Daniel |           | Nov 28, 2025  | 2h ago     <- blue tint
 [ ] | 🗎 SOLEASE         +---------------------------------------+     | 2h ago
 [ ] | 🗎 PORTFOLIO       | [ Search actions…                    ] |     | Nov 3
 [ ] | 🗎 Project Planner | Page                                  |     | Jun 13
 [ ] | 🗎 EASY SOURCE     | ☆  Add to Favorites                   | 2025| Dec 28, 2025
 [ ] |▶🗎 OKR Goal Tracker| ⊘  Remove from Recents                | 2025| Dec 1, 2025
 [ ] | 🗎 DOCUMENTATION...| ☺  Edit icon                          | 2025| Nov 28, 2025
 [ ] | 🗎 CHECKLIST GOALS | ✎  Rename                 Ctrl+Shift+R | 2025| Nov 28, 2025
                         |---------------------------------------|
                         | ↗  Open in new tab    Ctrl+Shift+Enter |
                         | ◫  Open in side peek         Alt+Click |
                         |---------------------------------------|
                         | ⛓  Copy link                           |
                         | ↪  Move to                Ctrl+Shift+P |
                         | 🗑  Move to Trash                   Del |
                         |---------------------------------------|
                         | Last edited                            |
                         | (J) James Daniel                       |
                         | Jun 17, 2026, 2:42 PM                  |
                         | 1 word, 5 characters                   |
                         +---------------------------------------+
```
