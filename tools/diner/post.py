"""Turns the renders in out/ into the game's pictures: glow, soft edges, cropping, WebP."""
import glob, os, sys
import numpy as np
from PIL import Image, ImageChops, ImageFilter

HERE = os.path.dirname(os.path.abspath(__file__)); GAME = sys.argv[1]
OUT, IMG = HERE + '/out/', GAME + '/img/'
os.makedirs(IMG, exist_ok=True); os.makedirs(GAME + '/launch', exist_ok=True)
DUSK = (12, 7, 9)


def bloom(im, amount):
    small = im.resize((im.width // 4, im.height // 4), Image.BOX).point(lambda v: max(0, v - 165) * 2)
    glow = small.filter(ImageFilter.GaussianBlur(5)); wide = small.filter(ImageFilter.GaussianBlur(22))
    glow = ImageChops.add(glow, wide).point(lambda v: int(v * amount)).resize(im.size, Image.BICUBIC)
    return ImageChops.screen(im, glow)


def fade(size, reach):
    w, h = size; x = np.minimum(np.arange(w), np.arange(w)[::-1]) / reach; y = np.minimum(np.arange(h), np.arange(h)[::-1]) / reach
    e = np.clip(np.minimum(x[None], y[:, None]), 0, 1); return Image.fromarray((255 * e * e * (3 - 2 * e)).astype('uint8'))


room = Image.open(OUT + 'room.png').convert('RGB')
room = bloom(room, .3)
Image.composite(room, Image.new('RGB', room.size, DUSK), fade(room.size, 330)).save(IMG + 'room.webp', quality=84, method=6)
things = Image.open(OUT + 'things.png'); box = things.getchannel('A').point(lambda v: 255 * (v > 6)).getbbox()
things.crop(box).save(IMG + 'things.webp', quality=88, method=6)
print('things: x %.3f, y %.3f' % (640 - box[0] / 1.5, 640 - box[1] / 1.5))
for f in glob.glob(OUT + 'hand-*.png') + glob.glob(OUT + 'coin-*.png'):
    if 'big' in f: continue
    im = Image.open(f)
    if 'coin' in f: im = im.point([min(255, round(255 * (v / 255) ** .72 * 1.06)) for v in range(256)] * 3 + list(range(256))) # they are small, so let them shine
    im.save(IMG + os.path.basename(f)[:-3] + 'webp', quality=86, method=6)
for f in glob.glob(OUT + 'shadow-*.png'): # the catcher darkens everything a little; keep only the real shadow
    a = np.asarray(Image.open(f).getchannel('A')).astype(float); base = np.percentile(a, 30)
    a = np.clip((a - base - 4) / (255 - base) * 255, 0, 255) * np.asarray(fade(a.shape[::-1], 14)) / 255
    s = Image.new('RGBA', a.shape[::-1], (8, 9, 18, 0)); s.putalpha(Image.fromarray(a.astype('uint8'))); s.save(IMG + os.path.basename(f)[:-3] + 'webp', quality=80, method=6)
# the purse: every picture keeps its place in the 1600 by 900 stage, cropped to the same box
stage = Image.open(OUT + 'purse-stage.png').convert('RGB'); bloom(stage, .2).save(IMG + 'purse-stage.webp', quality=80, method=6)
BOX = (448, 340, 1152, 882)
for n in '012': Image.open(f'{OUT}purse-{n}.png').crop(BOX).save(f'{IMG}purse-{n}.webp', quality=88, method=6)
a = np.asarray(Image.open(OUT + 'purse-shadow.png').getchannel('A').crop([v // 2 for v in BOX])).astype(float); base = np.percentile(a, 40)
a = np.clip((a - base - 6) / (255 - base) * 255, 0, 255) * np.asarray(fade(a.shape[::-1], 20)) / 255
s = Image.new('RGBA', a.shape[::-1], (6, 14, 14, 0)); s.putalpha(Image.fromarray(a.astype('uint8'))); s.save(IMG + 'purse-shadow.webp', quality=80, method=6)
icon = bloom(Image.open(OUT + 'icon.png').convert('RGB'), .12)
for n in (180, 192, 512): icon.resize((n, n), Image.LANCZOS).save(f'{GAME}/icon-{n}.png', optimize=True)

# launch screens: the coin on dusk, one for each iPhone screen
coin = Image.open(OUT + 'coin-gold-big.png')
for w, h, r in ((375, 667, 2), (414, 736, 3), (375, 812, 3), (414, 896, 2), (414, 896, 3), (390, 844, 3), (428, 926, 3), (393, 852, 3), (430, 932, 3), (402, 874, 3), (440, 956, 3), (420, 912, 3)):
    for a, b in ((w * r, h * r), (h * r, w * r)):
        s = Image.new('RGB', (a, b), DUSK); n = 150 * r; c = coin.resize((n, n * coin.height // coin.width), Image.LANCZOS)
        s.paste(c, ((a - n) // 2, (b - c.height) // 2), c); s.quantize(128, dither=Image.FLOYDSTEINBERG).save(f'{GAME}/launch/{a}x{b}.png', optimize=True)
