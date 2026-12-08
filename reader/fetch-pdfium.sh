#!/bin/sh
# PDFium (Chrome's PDF engine, BSD-3 / Apache-2.0; build by bblanchon/pdfium-binaries, MIT) for ARCH (x64 | arm64),
# with libpdfium.so and its licences put in DIR, checked against the sha256 recorded here. Used while building the image.
set -eu
arch=${1:?usage: fetch-pdfium.sh x64|arm64 DIR}; dir=${2:?usage: fetch-pdfium.sh x64|arm64 DIR}
TAG=chromium%2F8179 # matches pdfium-render 0.9.7's pdfium_8179 feature
case $arch in
  x64) sum=b4766a6bf2856efbcc6c3cc7d6ae9022bdc6bb36ddc1acdd92d1f1873f773f4b ;;
  arm64) sum=18bb6d568257b28d14f6c3b8bfb48caf73d4615b319ca4d43b424c2a03431d9f ;;
  *) echo "fetch-pdfium.sh: unknown arch $arch" >&2; exit 1 ;;
esac
tmp=$(mktemp -d); trap 'rm -rf "$tmp"' EXIT
curl -fsSL --retry 3 -o "$tmp/p.tgz" "https://github.com/bblanchon/pdfium-binaries/releases/download/$TAG/pdfium-linux-$arch.tgz"
echo "$sum  $tmp/p.tgz" | sha256sum -c --quiet - || { echo "fetch-pdfium.sh: pdfium-linux-$arch.tgz does not match its recorded sha256" >&2; exit 1; }
mkdir -p "$dir/pdfium-licenses" && tar -xzf "$tmp/p.tgz" -C "$tmp" && cp "$tmp/lib/libpdfium.so" "$dir/" \
  && cp "$tmp/LICENSE" "$dir/pdfium-licenses/pdfium-binaries.txt" && cp "$tmp"/licenses/* "$dir/pdfium-licenses/"
