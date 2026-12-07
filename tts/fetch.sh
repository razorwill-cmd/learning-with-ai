#!/bin/sh
# Run while the image is built: download Kokoro-82M v1.0 (ONNX export, Apache-2.0), its config (the phoneme vocab)
# and the 13 voices into $1, each checked against the sha256 recorded here. The service then runs offline.
set -eu
dir=${1:?usage: fetch.sh DIR}
ONNX=https://huggingface.co/onnx-community/Kokoro-82M-v1.0-ONNX/resolve/1939ad2a8e416c0acfeecc08a694d14ef25f2231
HEX=https://huggingface.co/hexgrad/Kokoro-82M/resolve/f3ff3571791e39611d31c381e3a41a3af07b4987
mkdir -p "$dir/voices"
get() { # url, file, sha256
  curl -fsSL --retry 3 -o "$dir/$2" "$1"
  echo "$3  $dir/$2" | sha256sum -c --quiet - || { echo "fetch.sh: $2 does not match its recorded sha256" >&2; exit 1; }
}
get "$ONNX/onnx/model.onnx" model.onnx 8fbea51ea711f2af382e88c833d9e288c6dc82ce5e98421ea61c058ce21a34cb
get "$HEX/config.json" config.json 5abb01e2403b072bf03d04fde160443e209d7a0dad49a423be15196b9b43c17f
get "$ONNX/voices/af_heart.bin" voices/af_heart.bin d583ccff3cdca2f7fae535cb998ac07e9fcb90f09737b9a41fa2734ec44a8f0b
get "$ONNX/voices/af_bella.bin" voices/af_bella.bin f69d836209b78eb8c66e75e3cda491e26ea838a3674257e9d4e5703cbaf55c8b
get "$ONNX/voices/af_nicole.bin" voices/af_nicole.bin cd2191ab31b914ed7b318416b0e4440fdf392ddad9106a060819aa600a64f59a
get "$ONNX/voices/af_aoede.bin" voices/af_aoede.bin 4a004c33430762e2461eedb2013fad808ef4ab3121f5300f554476caf58d8361
get "$ONNX/voices/af_kore.bin" voices/af_kore.bin 9be5221b6a941c04b561959b8ff0b06e809444dcc4ab7e75a7b23606f691819e
get "$ONNX/voices/af_sarah.bin" voices/af_sarah.bin 4409fbc125afabacc615d94db5398d847006a737b0247d6892b7a9a0007a2f0a
get "$ONNX/voices/am_michael.bin" voices/am_michael.bin 1d1f21dd8da39c30705cd4c75d039d265e9bc4a2a93ed09bc9e1b1225eb95ba1
get "$ONNX/voices/am_fenrir.bin" voices/am_fenrir.bin c27989f741f7ee34d273a39d8a595cc0837d35f5ced9a29b7cc162614616df43
get "$ONNX/voices/am_puck.bin" voices/am_puck.bin fcf73c989033e9233e0b98713eca600c8c74dcc1614b37009d5450ff4a2274a0
get "$ONNX/voices/bf_emma.bin" voices/bf_emma.bin 669fe0647f9dd04fcab92f1439a40eeb4c8b4ab1f82e4996fe3d918ce4a63b73
get "$ONNX/voices/bf_isabella.bin" voices/bf_isabella.bin 3754352c4aaa46d17f27654ab7518d65b62ad6163a0f55a5f4330c2da2c4e94f
get "$ONNX/voices/bm_george.bin" voices/bm_george.bin c4b235a4c1f2cd3b939fed08b899ce9385638b763f7b73a59616c4fc9bd6c9bc
get "$ONNX/voices/bm_fable.bin" voices/bm_fable.bin f889083196807b4adb15e9204252165f503b8d33d3982e681c52443c49d798f1
