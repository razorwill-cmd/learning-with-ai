# Bigger imports: the go or no-go checks

| Check | Needed | Result (2026-12-16) |
|---|---|---|
| 1. YouTube captions with yt-dlp | 3 of 4 videos | Not run yet |
| 2. 5,000 pages, 97.7 MB, within 640 MB of address space | under 640 MB, under 5 min | **Pass:** 273 MB, 3.5 s, all pages with text |
| 3. Scans: 10 clean English pages, 300 dpi, read at 200 dpi | 95% of words, 5 s a page | **Pass:** 98.9% of 5,664 words, slowest page 3.3 s |
| 4. Page references | 90% of wrong ones caught, 5% of right ones lost | Not run yet |

- Check 2 used a generated PDF (text and one small picture on every page) and ran on this PC, outside the container.
- Check 3 used generated pages (one font, no skew or noise) and the PC's standard English data, not the smaller
  `tessdata_fast` the image will have. Real photographed pages will do worse.
