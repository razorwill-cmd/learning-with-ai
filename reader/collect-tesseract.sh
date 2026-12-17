#!/bin/sh
# Tesseract (Apache-2.0) with its languages and the libraries it needs, for ARCH (amd64 | arm64), put in DIR from
# Debian's own packages. Nothing of the other architecture is run: packages are only unpacked. Used while building the
# image, on the Debian release the image is based on.
set -eu
arch=${1:?usage: collect-tesseract.sh amd64|arm64 DIR}; dir=${2:?usage: collect-tesseract.sh amd64|arm64 DIR}
langs='eng spa fra deu ita por' # in step with ocr.rs's LANGUAGES
work=$(mktemp -d); trap 'rm -rf "$work"' EXIT
dpkg --add-architecture "$arch"
apt-get update -q
apt-get install -qy --no-install-recommends binutils
mkdir -p "$work/debs/partial" "$work/root" "$dir/lib" "$dir/tessdata" "$dir/licenses"
# shellcheck disable=SC2046 # one word per language
apt-get install -qy --no-install-recommends --download-only -o Dir::Cache::archives="$work/debs" "tesseract-ocr:$arch" $(printf 'tesseract-ocr-%s ' $langs)
for deb in "$work"/debs/*.deb; do dpkg -x "$deb" "$work/root"; done
cp "$work/root/usr/bin/tesseract" "$dir/tesseract"
for l in $langs; do cp "$(find "$work/root" -name "$l.traineddata")" "$dir/tessdata/"; done
# Every library it needs, and those need, that was downloaded (the rest are in the base image). Never glibc itself.
todo=$dir/tesseract
while [ -n "$todo" ]; do
  next=
  for name in $(for f in $todo; do readelf -d "$f"; done | sed -n 's/.*(NEEDED).*\[\(.*\)\]/\1/p' | sort -u); do
    case $name in libc.so.*|libm.so.*|libpthread.so.*|libdl.so.*|librt.so.*|libresolv.so.*|ld-linux*) continue ;; esac
    [ -e "$dir/lib/$name" ] && continue
    from=$(find "$work/root" -name "$name" | head -1)
    [ -n "$from" ] || { echo "$name: from the base image"; continue; }
    cp -L "$from" "$dir/lib/$name"; next="$next $dir/lib/$name"
  done
  todo=$next
done
for c in "$work"/root/usr/share/doc/*/copyright; do p=${c%/copyright}; cp "$c" "$dir/licenses/${p##*/}.txt"; done
