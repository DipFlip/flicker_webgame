"""Turns the renders in out/ into the game's pictures: glow, soft edges, cropping, WebP."""
import glob, os, sys
import numpy as np
from PIL import Image, ImageChops, ImageDraw, ImageEnhance, ImageFilter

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
def rich(im, gamma=1.35, gain=1.17, color=1.12): # more contrast and color, for small things
    a = im.getchannel('A'); im = ImageEnhance.Color(im.convert('RGB').point([min(255, round(255 * (v / 255) ** gamma * gain)) for v in range(256)] * 3)).enhance(color); im.putalpha(a); return im


for f in glob.glob(OUT + 'reward-*.png'): rich(Image.open(f)).save(IMG + os.path.basename(f)[:-3] + 'webp', quality=86, method=6)

# the game itself, seen from above: straightened up, with each thing's shadow under it
def play(name, shadow, cells=(1, 1), cut=None, quality=88):
    im = Image.open(f'{OUT}play-{name}.png'); tall = lambda i, w: i.resize((w, round(i.height * w / i.width / .9659258)), Image.LANCZOS); im = tall(im, im.width)
    if shadow:
        a = np.asarray(tall(Image.open(f'{OUT}playshadow-{name}.png').getchannel('A'), im.width).resize(im.size)).astype(float); base = np.percentile(a, 45)
        cw, ch = im.width // cells[0], im.height // cells[1]; edge = np.tile(np.asarray(fade((cw, ch), 14)), cells[::-1]); full = np.zeros(a.shape); full[:edge.shape[0], :edge.shape[1]] = edge
        a = np.clip((a - base - 9) / (246 - base) * 255, 0, 255) * full / 255
        s = Image.new('RGBA', im.size, (6, 20, 24, 0)); s.putalpha(Image.fromarray(a.astype('uint8')))
        if shadow == 'apart': s.save(f'{IMG}play-{name}-shadow.webp', quality=80, method=6)
        else: im = Image.alpha_composite(s, im)
    if cut: im = cut(im)
    if name[:4] in ('thin', 'bars', 'napk', 'coin'): im = rich(im)
    im.save(f'{IMG}play-{name}.webp', quality=quality, method=6)


def hollow(im): # the table's edge only; the game paints the top itself
    k = im.width / 860; m = Image.new('L', im.size, 255); ImageDraw.Draw(m).rounded_rectangle([round(v * k) for v in (30, 30, 830, 400)], 16 * k, fill=0)
    im.putalpha(ImageChops.multiply(im.getchannel('A'), m)); return im


def white(im): # the card is multiplied with the chosen design, so its middle has to be pure white
    a = np.asarray(im).astype(float); mid = a[a.shape[0] // 2 - 20:a.shape[0] // 2 + 20, a.shape[1] // 2 - 20:a.shape[1] // 2 + 20, :3].mean((0, 1)); a[..., :3] = np.clip(a[..., :3] / mid * 255, 0, 255); return Image.fromarray(a.astype('uint8'))


play('things', 'under', (5, 2)); play('bars', 'under'); play('napkin', 'under'); play('rail', None); play('floor', None, cut=lambda i: i.convert('RGB').resize((480, 480), Image.LANCZOS), quality=80)
play('table', None, cut=hollow); play('card', 'apart', cut=white)
for c in ('gold', 'copper', 'silver', 'cap', 'chip', 'cookie'): play('coin-' + c, None)


def make_icon(): # the coin shoots up from the bottom left, over a checkered floor
    floor, shadow, coin = (rich(Image.open(f'{OUT}icon-{p}.png').convert('RGBA'), 1.3, 1.16) for p in ('floor', 'shadow', 'coin')); n = floor.width
    im = Image.blend(floor, shadow, .5); way = np.array([-.74, .67]) # half the shadow
    # what the coin smears behind it, brightest right at the coin
    m = n // 4; small = np.asarray(coin.resize((m, m), Image.LANCZOS)).astype(float) / 255; small[..., :3] *= small[..., 3:]; blur = np.zeros_like(small); steps = 110
    for i in range(steps):
        t = i / steps; dx, dy = (way * t * m * .62).round().astype(int); size = max(2, round(m * (1 - .55 * t))); c = np.array([.58, .42]) * m
        layer = Image.fromarray((small * 255).astype('uint8')).resize((size, size), Image.BILINEAR); big = Image.new('RGBA', (m, m)); big.paste(layer, tuple((c + (dx, dy) - c * size / m).round().astype(int))); a = np.asarray(big).astype(float) / 255 * .05 * (1 - t) ** 1.2
        blur = a + blur * (1 - a[..., 3:])
    rgb = blur[..., :3] / np.maximum(blur[..., 3:], 1e-4); trail = Image.fromarray((np.clip(np.concatenate([rgb * 1.12, blur[..., 3:] * 1.1], 2), 0, 1) * 255).astype('uint8')).resize((n, n), Image.BICUBIC)
    im.alpha_composite(trail)
    # a few crisp streaks
    side = np.array([way[1], -way[0]]); z = 2; lines = Image.new('RGBA', (n * z, n * z), (255, 250, 236, 0)); d = ImageDraw.Draw(lines)
    for off, start, length, wide in ((-.2, .27, .36, .013), (-.07, .36, .42, .02), (.08, .35, .3, .013), (.19, .29, .42, .017)):
        for i in range(60): # thin and faint at the far end
            t = i / 60; a, b = (np.array([.58, .42]) + side * off + way * (start + length * u) for u in (t, t + 1 / 50)); w = wide * (1 - t) ** .7 / 2; q = [a - side * w, a + side * w, b + side * w, b - side * w]
            d.polygon([tuple(v * n * z) for v in q], fill=(255, 250, 236, round(235 * (1 - t) ** .8)))
        a = np.array([.58, .42]) + side * off + way * start; w = wide / 2; d.ellipse([*((a - w) * n * z), *((a + w) * n * z)], fill=(255, 250, 236, 235))
    im.alpha_composite(lines.resize((n, n), Image.LANCZOS)); im.alpha_composite(coin); return im.convert('RGB')


icon = make_icon()
for n in (180, 192, 512): icon.resize((n, n), Image.LANCZOS).save(f'{GAME}/icon-{n}.png', optimize=True)

# launch screens: the coin on dusk, one for each iPhone screen
coin = Image.open(OUT + 'coin-gold-big.png')
for w, h, r in ((375, 667, 2), (414, 736, 3), (375, 812, 3), (414, 896, 2), (414, 896, 3), (390, 844, 3), (428, 926, 3), (393, 852, 3), (430, 932, 3), (402, 874, 3), (440, 956, 3), (420, 912, 3)):
    for a, b in ((w * r, h * r), (h * r, w * r)):
        s = Image.new('RGB', (a, b), DUSK); n = 150 * r; c = coin.resize((n, n * coin.height // coin.width), Image.LANCZOS)
        s.paste(c, ((a - n) // 2, (b - c.height) // 2), c); s.quantize(128, dither=Image.FLOYDSTEINBERG).save(f'{GAME}/launch/{a}x{b}.png', optimize=True)
