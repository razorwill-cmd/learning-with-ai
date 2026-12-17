# Knowledge map: what do I know, and what is next?

2026-12-17. Approved by the owner in conversation, as described here.

## Why

The map leaves out every concept after a course's 16th, draws dots over the course names, links concepts that only share
one common word, and never says what to learn next. It should answer two questions: what do I know, and what should I do next?

## What the learner sees

- **All courses.** One card per course, filling the width: its name, progress, one dot per module in learning order, and
  what comes next. "Show links" draws lines between courses that share ideas.
- **Inside a course.** The modules in learning order, joined by arrows, each with all its concepts. The next lesson is
  marked. A module whose lessons are not written yet says so.
- **Links.** Two concepts are linked when they have the same name, one name contains the other, or they share two or more
  meaningful words. Best matches come first, and the words they share are shown.
- **Keyboard.** One Tab stop for the map; arrow keys, Home and End move, Enter opens, Escape goes back.
- **Phone.** Cards and modules become one column at full text size. Picking a concept brings its details into view.
- **Unchanged.** Colours, search, filters, side panel, flashcards, By course, Bridges, fullscreen, SVG export.

Zoom and pan go: the map now fits its width at a readable size, so the page scrolls instead.

## Approaches

| | Good | Bad |
|---|---|---|
| **A. Course cards, then a module path** (chosen) | Shows order and the next step; holds any number of concepts | A new layout to write |
| B. Keep the circles, fix the faults | Small change | All concepts make the circles more crowded; still no order |
| C. A force-directed graph | Looks like a network | Moves about, hard to read, poor on phones and with a keyboard |

## How

- The server sends each course's modules (progress, strength), its next step and every concept. No new tables.
- Course progress uses the course page's own rule (`planPercent`), since modules get lessons only when they open.
- Names in any alphabet count. Before, only a-z and 0-9 did, so other languages had an empty map.
- Link rules are pure functions in `conceptLinks.ts`; the layout is pure functions in `knowledgeMapLayout.ts`.
- Analytics reads the same concepts, so its retention, at-risk list and memory counts now cover whole courses too.

## Plan

1. **Server.** `conceptLinks.ts` with unit tests first, then `knowledgeGraph.ts`.
2. **Screen.** Layout functions with unit tests, the SVG map, then the page around it.
3. **Checks.** A browser test at three sizes: nothing overlaps or is cut off, the next step, search, keyboard, links, export.
   Types, lint, the existing suites. Manual and screenshot updated.
