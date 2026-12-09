#!/bin/sh
# Run while the image is built: download Kokoro-82M v1.0 (ONNX export, Apache-2.0), its config (the phoneme vocab)
# and all 28 native English voices into $1, each checked against the sha256 recorded here. The service then runs
# offline (and derives 4 additional curated studio blends in memory for 32 voices total).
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

# American English — Female (11)
get "$ONNX/voices/af_heart.bin" voices/af_heart.bin d583ccff3cdca2f7fae535cb998ac07e9fcb90f09737b9a41fa2734ec44a8f0b
get "$ONNX/voices/af_bella.bin" voices/af_bella.bin f69d836209b78eb8c66e75e3cda491e26ea838a3674257e9d4e5703cbaf55c8b
get "$ONNX/voices/af_nicole.bin" voices/af_nicole.bin cd2191ab31b914ed7b318416b0e4440fdf392ddad9106a060819aa600a64f59a
get "$ONNX/voices/af_aoede.bin" voices/af_aoede.bin 4a004c33430762e2461eedb2013fad808ef4ab3121f5300f554476caf58d8361
get "$ONNX/voices/af_kore.bin" voices/af_kore.bin 9be5221b6a941c04b561959b8ff0b06e809444dcc4ab7e75a7b23606f691819e
get "$ONNX/voices/af_sarah.bin" voices/af_sarah.bin 4409fbc125afabacc615d94db5398d847006a737b0247d6892b7a9a0007a2f0a
get "$ONNX/voices/af_nova.bin" voices/af_nova.bin 18778272caa0d0eebaea251c35fd635f038434f9eee5e691d02a174bd328414f
get "$ONNX/voices/af_alloy.bin" voices/af_alloy.bin c4a6b876047fd7fb472edf4ebd63cfac7c3b958a7cae7c106e8f038ca6308c45
get "$ONNX/voices/af_sky.bin" voices/af_sky.bin 4435255c9744f3f31659e0d714ab7689bf65d9e77ec1cce060f083912614f0b9
get "$ONNX/voices/af_jessica.bin" voices/af_jessica.bin a240a5e3c15b43563d6e923bdca8ef5613a23471d9b77653694012435df23bd8
get "$ONNX/voices/af_river.bin" voices/af_river.bin 00a2bcf82b1d86e8f19902ede58c65ccf6c0e43b44b7d74fad54e5d8933c9c30

# American English — Male (9)
get "$ONNX/voices/am_michael.bin" voices/am_michael.bin 1d1f21dd8da39c30705cd4c75d039d265e9bc4a2a93ed09bc9e1b1225eb95ba1
get "$ONNX/voices/am_fenrir.bin" voices/am_fenrir.bin c27989f741f7ee34d273a39d8a595cc0837d35f5ced9a29b7cc162614616df43
get "$ONNX/voices/am_puck.bin" voices/am_puck.bin fcf73c989033e9233e0b98713eca600c8c74dcc1614b37009d5450ff4a2274a0
get "$ONNX/voices/am_onyx.bin" voices/am_onyx.bin da5d135b424164916d75a68ffb4c2abce3d7d5ccc82dd1ee6cf447ce286145e6
get "$ONNX/voices/am_liam.bin" voices/am_liam.bin 52403be32fd047c6a44517cb0bcd6b134f2a18baa73e70ef41651e0eab921ade
get "$ONNX/voices/am_echo.bin" voices/am_echo.bin 3968b92c3c4cd1c4416dbded36c13eaa388a90d5788d02a13e4d781f5f8cf3c3
get "$ONNX/voices/am_eric.bin" voices/am_eric.bin e8b5be17edd1e3636901ce7598baafe2dc8dd8ff707a0c23bf9e461add7e2832
get "$ONNX/voices/am_adam.bin" voices/am_adam.bin 162b035ed91cfc48b6046982184c645f72edcdd1b82843347f605d7bf7b15716
get "$ONNX/voices/am_santa.bin" voices/am_santa.bin 61150cf726ab6c5ed7a99f90a304f91f5a72c00c592e89ec94e5df11c319227a

# British English — Female (4)
get "$ONNX/voices/bf_emma.bin" voices/bf_emma.bin 669fe0647f9dd04fcab92f1439a40eeb4c8b4ab1f82e4996fe3d918ce4a63b73
get "$ONNX/voices/bf_isabella.bin" voices/bf_isabella.bin 3754352c4aaa46d17f27654ab7518d65b62ad6163a0f55a5f4330c2da2c4e94f
get "$ONNX/voices/bf_alice.bin" voices/bf_alice.bin 08afa6ba24da61ea5e8efa139e5aadc938d83f0a6da5a900adaf763ac1da5573
get "$ONNX/voices/bf_lily.bin" voices/bf_lily.bin 5e0ee32ebe64a467124976b14e69590746f1c4ce41a12b587a50c862edfea335

# British English — Male (4)
get "$ONNX/voices/bm_george.bin" voices/bm_george.bin c4b235a4c1f2cd3b939fed08b899ce9385638b763f7b73a59616c4fc9bd6c9bc
get "$ONNX/voices/bm_fable.bin" voices/bm_fable.bin f889083196807b4adb15e9204252165f503b8d33d3982e681c52443c49d798f1
get "$ONNX/voices/bm_lewis.bin" voices/bm_lewis.bin b8f671cef828c30e66fdf0b0756a76bba58f6bb3398cbbf27058642acbcedb97
get "$ONNX/voices/bm_daniel.bin" voices/bm_daniel.bin 6b3194bbceffb746733cbc22c8f593dd44e401a71d53895a2dca891bc595a1e8
