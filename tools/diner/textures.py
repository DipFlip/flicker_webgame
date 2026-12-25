"""Paints the small textures the scene needs: cards, the bill, the street outside."""
import os, random
from PIL import Image, ImageChops, ImageDraw, ImageFont, ImageFilter
from fontTools.ttLib import TTFont

HERE = os.path.dirname(os.path.abspath(__file__))
T = HERE + '/tex/'
os.makedirs(T, exist_ok=True)
for a, b in (('shrikhand', 'shrikhand'), ('barlow-condensed-600', 'barlow')):
    f = TTFont(f'{HERE}/../../fonts/{a}.woff2'); f.flavor = None; f.save(T + b + '.ttf')
font = lambda n, s: ImageFont.truetype(T + n + '.ttf', s)
RED, INK = '#b8201f', '#1d1d22'


def pip(d, kind, x, y, s, color, flip=False):
    f = -1 if flip else 1
    P = lambda *pts: d.polygon([(x + a * s, y + b * s * f) for a, b in pts], fill=color)
    C = lambda a, b, r: d.ellipse((x + (a - r) * s, y + (b * f - r) * s, x + (a + r) * s, y + (b * f + r) * s), fill=color)
    if kind == 'heart':
        C(-.42, -.3, .46); C(.42, -.3, .46); P((-.84, -.1), (.84, -.1), (0, 1)); P((-.5, -.3), (.5, -.3), (0, .4))
    elif kind == 'spade':
        C(-.42, .25, .44); C(.42, .25, .44); P((-.82, .08), (.82, .08), (0, -1)); P((-.1, .2), (.1, .2), (.36, 1), (-.36, 1))
    elif kind == 'club':
        C(-.44, .2, .4); C(.44, .2, .4); C(0, -.5, .42); P((-.12, 0), (.12, 0), (.36, 1), (-.36, 1)); C(0, 0, .25)
    else:
        P((0, -1), (.72, 0), (0, 1), (-.72, 0))


LAYOUT = {'A': [(0, 0)], '2': [(0, -1), (0, 1)], '4': [(-1, -1), (1, -1), (-1, 1), (1, 1)],
          '7': [(-1, -1), (1, -1), (-1, 0), (1, 0), (-1, 1), (1, 1), (0, -.5)],
          '9': [(-1, -1), (1, -1), (-1, -.34), (1, -.34), (-1, .34), (1, .34), (-1, 1), (1, 1), (0, 0)]}


def card(name, rank, suit):
    w, h = 500, 700
    im = Image.new('RGB', (w, h), '#fbf8f0'); d = ImageDraw.Draw(im)
    c = RED if suit in ('heart', 'diamond') else INK
    big = rank == 'A'
    for a, b in LAYOUT[rank]:
        pip(d, suit, w / 2 + a * 105, h / 2 + b * 215, 135 if big else 50, c, b > 0)
    corner = Image.new('RGBA', (100, 190), (0, 0, 0, 0)); e = ImageDraw.Draw(corner)
    e.text((50, 8), rank, font=font('barlow', 98), fill=c, anchor='ma'); pip(e, suit, 50, 142, 30, c)
    im.paste(corner, (12, 14), corner); r = corner.rotate(180); im.paste(r, (w - 112, h - 204), r)
    im.save(T + name + '.png')


for n, r, s in (('c1', '9', 'spade'), ('c2', '7', 'heart'), ('c3', 'A', 'spade'), ('c4', '4', 'diamond'), ('c5', 'A', 'heart')):
    card(n, r, s)

# card back
im = Image.new('RGB', (500, 700), '#fbf8f0'); d = ImageDraw.Draw(im)
d.rounded_rectangle((34, 34, 466, 666), 22, fill='#1f3f7c')
for i in range(-20, 40):
    for q in (1, -1):
        d.line([(34, 34 + i * 36), (466, 34 + i * 36 + q * 432)], fill='#dfe6f4', width=4)
d.rectangle((0, 0, 500, 33), fill='#fbf8f0'); d.rectangle((0, 667, 500, 700), fill='#fbf8f0')
d.ellipse((160, 260, 340, 440), fill='#1f3f7c', outline='#dfe6f4', width=8); pip(d, 'diamond', 250, 350, 52, '#dfe6f4')
im.save(T + 'back.png')

# the bill
im = Image.new('RGB', (420, 640), '#eef3e2'); d = ImageDraw.Draw(im)
d.rectangle((0, 0, 420, 96), fill='#b8322b'); d.text((210, 48), 'Guest check', font=font('shrikhand', 50), fill='#fff6e6', anchor='mm')
rnd = random.Random(3)
for i in range(9):
    y = 150 + i * 44
    d.line((24, y + 14, 396, y + 14), fill='#a9c9b0', width=2)
for i, (a, b) in enumerate((('2 coffee', '3.00'), ('1 cherry shake', '4.50'), ('1 pie', '3.75'))):
    d.text((34, 122 + i * 44), a, font=font('barlow', 36), fill='#2b3a78'); d.text((388, 122 + i * 44), b, font=font('barlow', 36), fill='#2b3a78', anchor='ra')
d.line((302, 110, 302, 540), fill='#d98a80', width=3)
d.text((388, 556), '11.25', font=font('barlow', 50), fill='#2b3a78', anchor='ra')
im.save(T + 'bill.png')

# street at night, out of focus
W, H = 1400, 1000
im = Image.new('RGB', (W, H)); d = ImageDraw.Draw(im)
for y in range(H):
    k = y / H; d.line((0, y, W, y), fill=(int(10 + 58 * k), int(16 + 26 * k), int(48 + 42 * k)))
for i in range(16):
    x = i * 95 - 30; h = rnd.randint(300, 700); d.rectangle((x, H - h, x + rnd.randint(70, 130), H), fill=(9, 12, 32))
    for wy in range(H - h + 20, H, 34):
        for wx in range(x + 10, x + 90, 24):
            if rnd.random() < .4: d.rectangle((wx, wy, wx + 11, wy + 17), fill=rnd.choice([(255, 190, 96), (255, 216, 150), (140, 170, 230)]))
im = im.filter(ImageFilter.GaussianBlur(9))
glow = Image.new('RGB', (W, H));
for i in range(75):
    lay = Image.new('RGB', (W, H)); e = ImageDraw.Draw(lay)
    x, y = rnd.randint(0, W), int(H * (.5 + .5 * rnd.random() ** .7)); r = rnd.randint(16, 44)
    c = rnd.choice([(255, 150, 60), (255, 90, 70), (255, 205, 120), (90, 170, 255), (255, 120, 170), (120, 230, 190)])
    f = rnd.uniform(.25, .8); c = tuple(int(v * f) for v in c)
    e.ellipse((x - r, y - r, x + r, y + r), fill=tuple(int(v * .7) for v in c), outline=c, width=4)
    glow = ImageChops.add(glow, lay)
im = ImageChops.add(im, glow.filter(ImageFilter.GaussianBlur(2)))
im.save(T + 'street.png')

# paper straw: slanted stripes that meet up round the back
W, H = 2400, 150
im = Image.new('RGB', (W, H), '#fbf5e8'); d = ImageDraw.Draw(im)
for x in range(-H, W + H, 75): d.polygon([(x, 0), (x + 37, 0), (x + 37 + 75, H), (x + 75, H)], fill='#c4261f')
im.save(T + 'straw.png')

# linen napkin with a woven red border
W, H = 1120, 1400
im = Image.new('RGB', (W, H), '#f6f0e2'); d = ImageDraw.Draw(im)
for q, c, k in ((52, '#c23a30', 14), (82, '#c23a30', 5)): d.rectangle((q, q, W - q, H - q), outline=c, width=k)
im.save(T + 'napkin.png')
