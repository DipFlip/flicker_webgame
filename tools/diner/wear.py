"""Makes the wear and texture laid over the tables and cards in play: img/play-wear-*.webp.
Middle grey changes nothing, darker is shade and lighter is shine or worn off print (drawn with 'hard-light')."""
import math, os, sys
import numpy as np
from PIL import Image, ImageDraw, ImageFilter

IMG = sys.argv[1] + '/img/'
rs = np.random.default_rng(5)


def noise(h, w, size, stretch=(1, 1), sharp=1):
    """Tiling noise with features about `size` pixels big, between about -1 and 1."""
    f = np.fft.fft2(rs.standard_normal((h, w))); f[0, 0] = 0; y = np.fft.fftfreq(h)[:, None] * size * stretch[1]; x = np.fft.fftfreq(w)[None] * size * stretch[0]
    n = np.fft.ifft2(f * np.exp(-((x * x + y * y) * 9) ** sharp)).real; return n / n.std() / 2.2


def lit(z, k): # shading of a height map, from the upper left like everything else on the table
    gy, gx = np.roll(z, -1, 0) - np.roll(z, 1, 0), np.roll(z, -1, 1) - np.roll(z, 1, 1); return -k * (-gx * .62 - gy * .78)


def save(name, a, quality=93):
    im = Image.fromarray(np.clip(128 + a, 0, 255).astype('uint8'))
    im.convert('RGB').save(f'{IMG}play-wear-{name}.webp', quality=quality, method=6)


def lines(w, h, draw, blur=0): # twice the size, then halved, so thin lines stay smooth
    im = Image.new('L', (w * 2, h * 2), 0); draw(ImageDraw.Draw(im)); im = im.resize((w, h), Image.LANCZOS)
    return np.asarray(im.filter(ImageFilter.GaussianBlur(blur)) if blur else im).astype(float) / 255


# ---- fine grain, 384 pixels to a tile, drawn small
N = 384; y, x = np.mgrid[:N, :N]
slub = noise(N, N, 9, (.12, 1)), noise(N, N, 9, (1, .12)) # threads are never equally thick
over = np.sin(x * math.pi / 4) * np.sin(y * math.pi / 4) > 0
weave = np.where(over, np.abs(np.sin(x * math.pi / 4)) * (1 + .5 * slub[0]), np.abs(np.sin(y * math.pi / 4)) * (1 + .5 * slub[1]))
save('cloth', (weave - weave.mean()) * 30 + slub[0] * 5 + slub[1] * 5 + noise(N, N, 60) * 3)
fibre = noise(N, N, 14, (1, .16)) + noise(N, N, 14, (.16, 1))
save('paper', lit(noise(N, N, 6) + noise(N, N, 14) * .5, 9) + np.maximum(0, fibre - .9) * -13 + noise(N, N, 90) * 3)
pores = np.maximum(0, noise(N, N, 10, (6, .35)) - .55)
save('wood', pores * -46 + noise(N, N, 16, (9, .4)) * 9 + 3)
save('grit', noise(N, N, 3) * 8 + np.maximum(0, noise(N, N, 5) - .95) * -26 + noise(N, N, 120) * 3)

# ---- big, stretched over the whole table
W, H = 1200, 560; y, x = np.mgrid[:H, :W]
z = noise(H, W, 420) * 26 + noise(H, W, 210, (1, 2.2)) * 7; z += -np.abs(noise(H, W, 330, (1.6, .8))) * 16
fold = lambda t, at, up: up * np.exp(-np.abs(t - at) / 5) # it was folded up in a drawer
z += fold(x + noise(H, W, 200) * 3, W * .25, 3) + fold(x + noise(H, W, 200) * 3, W * .5, -3) + fold(x + noise(H, W, 200) * 3, W * .75, 3) + fold(y + noise(H, W, 200) * 3, H * .5, 3)
save('folds', np.clip(lit(z, 30), -34, 30) + noise(H, W, 260, (1, 2.4)) * 7 + noise(H, W, 120, (2, .8)) * 4)


def scratches(d):
    for _ in range(150):
        px, py, a, n, bend = rs.uniform(0, W * 2), rs.uniform(0, H * 2), rs.normal(0, .8), rs.uniform(30, 330), rs.normal(0, .0016); p = [(px, py)]
        for _ in range(int(n / 8)): px += 8 * math.cos(a); py += 8 * math.sin(a); a += bend * 8; p.append((px, py))
        if len(p) > 1: d.line(p, fill=int(rs.uniform(40, 200)), width=int(rs.choice([1, 2, 2, 3])))


def rings(d): # where wet cups stood
    for cx, cy, r in ((.36, .72, 78), (.63, .27, 70), (.585, .36, 72)): cx, cy = cx * W * 2, cy * H * 2; d.ellipse((cx - r * 2, cy - r * 2, cx + r * 2, cy + r * 2), outline=255, width=9)


rub = np.maximum(0, noise(H, W, 260) - .1)
save('scuffs', lines(W, H, scratches) * 34 * (.35 + rub) + rub * noise(H, W, 7, (3, .7)) * 9 - lines(W, H, rings, 1.2) * np.maximum(0, .5 + noise(H, W, 130)) * 7 + noise(H, W, 170) * 5)

# ---- cards: corners rubbed bare, a crease, smudges
W, H = 480, 720; y, x = np.mgrid[:H, :W]; e = np.minimum(np.minimum(x, W - 1 - x), np.minimum(y, H - 1 - y)); c = np.hypot(np.minimum(x, W - 1 - x), np.minimum(y, H - 1 - y))
worn = np.clip(1.3 - e / 7 + noise(H, W, 26) * .9, 0, 1) * 34 + np.clip(1.4 - c / 34 + noise(H, W, 22) * .8, 0, 1) * 40
crease = lines(W, H, lambda d: [d.line(p, fill=255, width=3) for p in ([(2 * W, 220), (2 * W - 90, 128), (2 * W - 210, 0)], [(0, 2 * H - 330), (70, 2 * H - 215), (190, 2 * H - 96), (260, 2 * H)])], .7)
z = noise(H, W, 380) * 14 + noise(H, W, 130) * 1.6
smudge = np.maximum(0, noise(H, W, 150) - .35) * -13
save('card', np.clip(lit(z, 26), -14, 14) + noise(H, W, 420) * 6 + noise(H, W, 160) * 3 + worn + crease * 34 - np.roll(crease, (2, 2), (0, 1)) * 34 + smudge - np.clip(1 - e / 40, 0, 1) * 9)
