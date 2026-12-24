#!/bin/sh
# Renders every picture of the start screen into img/. Takes about 20 minutes on 4 cores.
# Needs Python with: bpy numpy scikit-image pillow fonttools brotli, and Node with Playwright.
set -e
cd "$(dirname "$0")"
mkdir -p out
python textures.py
node coins.cjs
r() { python scene.py "$1" "out/$2.png" "$3" "$4"; }
r icon icon 10.24 128
for c in gold copper silver cap chip cookie; do r "coin:$c" "coin-$c" 3 96; done
r coin:gold coin-gold-big 9 128
for s in L R; do for p in press hover; do r "hand:$s-$p" "hand-$s-$p" 1.6 96; r "shadow:$s-$p" "shadow-$s-$p" .7 64; done; done
r room room 1.5 96
r things things 1.5 96
python post.py ../..  # prints where things.webp goes, for PICTURES in js/room.js
