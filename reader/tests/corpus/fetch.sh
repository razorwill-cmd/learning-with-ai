#!/bin/sh
# The text-quality corpus, into $1 (default ~/.cache/learning-with-ai-tests/reader-corpus). Not committed: some
# files can't be redistributed and Wikipedia regenerates its PDFs, so this is a local, rerunnable check.
# Sources and licences: SOURCES.md. Then: make-synthetic.sh, then make-expected.sh.
set -eu
dir=${1:-$HOME/.cache/learning-with-ai-tests/reader-corpus}; mkdir -p "$dir"
here=$(cd "$(dirname "$0")" && pwd)
grep -E '^\| [a-z0-9.-]+\.pdf \| https://' "$here/SOURCES.md" | while IFS='|' read -r _ name url _; do
  name=$(printf %s "$name" | tr -d " "); url=$(printf %s "$url" | tr -d " ")
  [ -s "$dir/$name" ] || curl -fsSL --retry 2 --max-time 120 -o "$dir/$name" "$url"
done
# PDFs some Linux systems ship (CUPS test forms, Apache-2.0; a freedesktop spec): used when present.
for f in /usr/share/cups/data/form_english.pdf /usr/share/cups/data/form_russian.pdf /usr/share/cups/data/default-testpage.pdf \
         /usr/share/doc/shared-mime-info/shared-mime-info-spec.pdf; do
  [ -f "$f" ] && cp "$f" "$dir/local-$(basename "$f")"
done
# The Arabic article's own text: pdf.js garbles Arabic, so both readers are scored against this instead.
[ -s "$dir/wiki-ar-photosynthesis.truth.txt" ] || curl -fsSL 'https://ar.wikipedia.org/w/api.php?action=query&prop=extracts&explaintext=1&format=json&titles=%D8%AA%D8%B1%D9%83%D9%8A%D8%A8_%D8%B6%D9%88%D8%A6%D9%8A' \
  | python3 -c 'import json,sys; d=json.load(sys.stdin); print(next(iter(d["query"]["pages"].values()))["extract"])' > "$dir/wiki-ar-photosynthesis.truth.txt"
echo "corpus in $dir"
