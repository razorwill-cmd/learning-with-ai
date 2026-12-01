# Progress you can see, on every screen

Approved 2026-12-01: "do all" (the four places after the lesson sidebar). Same process as the polish pass: failing click-through checks first, then the code, a fresh review, then merge, push and update the running app.

## H. The four places
- H1. **Lesson contents on phones and tablets (below 1024 px)**, where the sidebar is hidden. The pinned bottom bar gets a button "3 of 7" with a list icon (its name: "On this page, section 3 of 7"), shown only when the lesson has two or more main sections. It opens a bottom sheet "On this page" with the sidebar's header, bar and rail. Choosing an entry closes the sheet and jumps there. The sheet is modal like the lessons drawer: the page behind is inert, focus moves inside, Escape or a tap outside closes it, and focus returns to the button. "Lesson 1 of 5 · Next: …" stays beside it from 640 px up, and stays alone at 1024 px and wider.
- H2. **Quiz progress on phones and tablets.** Below 1024 px the progress panel sits under the question, out of sight. There, a compact row of segments sits between the title and the question: right, wrong, the current one, and the ones to come. Under it: "N right · need M to pass". The side panel shows from 1024 px only. (The Review page already has a progress bar; nothing changes there.)
- H3. **Course book contents.** Written lessons and "Practice questions and answers" become links that jump to that page of the book. Finished lessons get a tick, read out as "finished". The ticks aren't printed. Unwritten lessons stay plain text.
- H4. **The lessons drawer on the same rail** as the sidebar: dots on a line, finished ones filled with a tick, the open lesson ringed and tinted, the rest hollow. Locked lessons are dimmed and read out as "locked", finished ones as "finished". One shared `Rail` piece serves the sidebar, the sheet and the drawer.

## Rulings
- Review fixes (all graded by what a learner gets): picking an entry in the phone sheet moves focus to that section's heading (Escape, a tap outside and Close still return it to the button); book links scroll below the toolbar however many rows it wraps to; the phone bar shows "3/7" and lets the main button wrap below 640 px, so the two never collide; the sheet closes itself if the lesson changes under it or the window widens past 1024 px; the sidebar and the sheet follow the reading position themselves, so the lesson doesn't re-render as you scroll; the quiz row says "N right · N wrong" in words; a book entry's "finished" is part of its link, and the links are always underlined.
- Only explanation parts count as sections: they are the only parts that show their heading and can be jumped to (a heading on a code or diagram part was counted but unreachable, before this change too).
- The quiz's side panel tiles keep their visible numbers and icons; the phone row has no numbers, so its state is spoken text only.

