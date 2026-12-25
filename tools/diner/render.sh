#!/bin/sh
# Renders every picture of the start screen, the purse and the game into img/. Takes about 30 minutes on 4 cores.
# Needs Python with: bpy numpy scikit-image pillow fonttools brotli, and Node with Playwright.
set -e
cd "$(dirname "$0")"
mkdir -p out
python textures.py
node coins.cjs
r() { python scene.py "$1" "out/$2.png" "$3" "$4"; }
for p in floor shadow coin; do r icon:$p icon-$p 10.24 96; done
for c in gold copper silver cap chip cookie; do r "coin:$c" "coin-$c" 3 96; done
r coin:gold coin-gold-big 9 128
for s in L R; do for p in press hover; do r "hand:$s-$p" "hand-$s-$p" 1.6 96; r "shadow:$s-$p" "shadow-$s-$p" .7 64; done; done
r room room 1.5 96
r things things 1.5 96
r stage purse-stage 1 80
r purse:0 purse-0 1 96
r purse:.5 purse-1 1 96
r purse:1 purse-2 1 96
r purseshadow:0 purse-shadow .5 64
# one small picture of every skin, for the purse and the skins page
for x in coin-gold coin-copper coin-silver coin-cap coin-chip coin-cookie table-mint table-gingham table-walnut table-terrazzo table-night board-paper board-ticking board-kraft board-card board-slate; do r "reward:$x" "reward-$x" 2.4 96; done
# the game itself, from above
r play:things play-things 1.8 96
r playshadow:things playshadow-things .9 64
r play:bars play-bars 2.4 96
r playshadow:bars playshadow-bars 1.2 64
r play:rail play-rail 2 96
r play:napkin play-napkin 2.4 64
r playshadow:napkin playshadow-napkin 1 64
r play:card play-card 2 96
r playshadow:card playshadow-card 1.5 64
r play:floor play-floor 1.2 96
r play:table play-table 2 64
for c in gold copper silver cap chip cookie; do r "play:coin-$c" "play-coin-$c" 1.5 96; done
python wear.py ../..
python post.py ../..  # prints where things.webp goes, for PICTURES in js/room.js
