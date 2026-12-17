# Bigger imports: the go or no-go checks

| Check | Needed | Result (2026-12-16) |
|---|---|---|
| 1. YouTube captions with yt-dlp | 3 of 4 videos | **Passed:** 3 of 3, then 4 of 4 from the finished image |
| 2. 5,000 pages, 97.7 MB, within 640 MB of address space | under 640 MB, under 5 min | **Pass:** 273 MB, 3.5 s, all pages with text |
| 3. Scans: 10 clean English pages, 300 dpi, read at 200 dpi | 95% of words, 5 s a page | **Pass:** 98.9% of 5,664 words, slowest page 3.3 s |
| 4. Page references | 90% of wrong ones caught, 5% of right ones lost | **Partly:** right ones lost 0%; wrong ones caught 90-96% when 3 or more pages off, 64% when one page off |

- Check 2 used a generated PDF (text and one small picture on every page) and ran on this PC, outside the container.
- Check 3 used generated pages (one font, no skew or noise) and the PC's standard English data, not the smaller
  `tessdata_fast` the image will have. Real photographed pages will do worse.

## Check 4 in full

The first rule (remove a reference unless its sentence shares words with the page) passed on made-up sentences from
eight real documents: 93.7% of wrong ones caught, 2.5% of right ones lost on the half held back. It **failed on real
lessons**: in the six lessons of one real course it took out 42 of 336 references, most of them right ("On page 25 the
author says:", with the quotation on the next line). Real lessons reword more, and lean on the sentences around them.

So the rule was turned round: a page the lesson was written from is never removed, and only changed when another page
fits far better. Measured again:

| Set | Right ones lost | Wrong ones caught |
|---|---|---|
| Six real lessons, 336 references as written | 0; one changed, and the book shows the change is right | - |
| The same, every reference moved by 1 page | - | 64% |
| Moved by 3 / 10 / 60 / 120 pages | - | 90% / 96% / 97% / 99% |
| Made-up sentences, eight documents, 45-75% of words shared | 0-0.4% | 52-88% |

The real lessons come from one book, and the rule was settled after looking at them, so expect somewhat less elsewhere.
The spec's fallback (remove only impossible pages) would lose nothing but catch far less, so this rule was kept.

## Check 1 in full

Run last, with yt-dlp 2026.12.12: captions for 3 of 3 videos, and for 4 of 4 from the finished backend image, in 3 to 9
seconds each. Asking for several languages at once was refused ("too many requests"), so the app asks for one track.
