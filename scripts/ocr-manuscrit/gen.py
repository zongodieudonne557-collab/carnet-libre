#!/usr/bin/env python3
"""Fabrique des pages d'écriture « à la main » : polices manuscrites + irrégularités de stylo
(déformation lente, mots décalés / penchés, épaisseur variable), papier ligné ou quadrillé,
éclairage inégal, bruit, flou, JPEG. Sert de banc d'essai pour l'OCR.
Usage : gen.py <dossier de sortie> [--fontdir polices] [--fonts a,b] [--level easy|medium|hard] [--seed 5]
Dépendances : pip install opencv-python-headless numpy pillow"""
import argparse, json, math, random, sys
from pathlib import Path

import cv2
import numpy as np
from PIL import Image, ImageDraw, ImageFont

TEXTS = {
    'maths': [
        'Une suite est arithmétique si on passe d’un terme',
        'au suivant en ajoutant toujours le même nombre r,',
        'appelé raison. Exemple : 3, 7, 11, 15 est une suite',
        'de raison 4. Le terme général est u(n) = u(0) + n × r.',
    ],
    'histoire': [
        'La Révolution française commence en 1789.',
        'Le 14 juillet, le peuple de Paris prend la Bastille.',
        'En août, l’Assemblée vote la Déclaration des droits',
        'de l’homme et du citoyen.',
    ],
    'svt': [
        'La photosynthèse se déroule dans les chloroplastes.',
        'Les plantes vertes fabriquent de la matière organique.',
        'La chlorophylle absorbe la lumière rouge et bleue.',
        'Le dioxygène est libéré par les stomates des feuilles.',
    ],
    'info': [
        'Un algorithme est une suite d’instructions qui permet',
        'de résoudre un problème. Une boucle répète une action',
        'tant qu’une condition est vraie. Une variable stocke',
        'une valeur : par exemple, age = 17.',
    ],
}

INKS = {
    'bleu': (28, 52, 150),
    'noir': (24, 24, 30),
    'crayon': (92, 92, 100),
    'violet': (70, 40, 120),
}


def smooth_noise(h, w, scale, rng):
    sh, sw = max(2, h // scale), max(2, w // scale)
    n = rng.normal(0, 1, (sh, sw)).astype(np.float32)
    return cv2.resize(n, (w, h), interpolation=cv2.INTER_CUBIC)


def render_line(text, font, rng, level, x_target):
    """Rend une ligne mot par mot sur un masque (0-255) avec irrégularités."""
    amp = {'easy': 0.5, 'medium': 1.0, 'hard': 1.7}[level]
    words = text.split(' ')
    space = max(font.getlength(' '), font.size * 0.32) * rng.uniform(1.0, 1.7)
    pieces, x = [], 0.0
    base = 0.0
    asc, desc = font.getmetrics()
    H = int((asc + desc) * 2.0)
    pad = int(font.size * 0.6)
    for wd in words:
        wl = int(font.getlength(wd)) + pad * 2
        m = Image.new('L', (wl, H), 0)
        ImageDraw.Draw(m).text((pad, int(H * 0.30)), wd, font=font, fill=255)
        a = np.asarray(m, dtype=np.float32)
        shear = rng.normal(0, 0.06 * amp)
        rot = rng.normal(0, 1.2 * amp)
        sc = 1 + rng.normal(0, 0.04 * amp)
        M = cv2.getRotationMatrix2D((wl / 2, H * 0.6), rot, sc)
        M[0, 1] += shear
        a = cv2.warpAffine(a, M, (wl, H), flags=cv2.INTER_CUBIC)
        base += rng.normal(0, 1.2 * amp)
        base = max(-5 * amp, min(5 * amp, base))
        pieces.append((x - pad, base, a))
        x += font.getlength(wd) * rng.uniform(0.97, 1.04) + space
    W = int(x + pad * 2)
    out = np.zeros((H, W), dtype=np.float32)
    for px, py, a in pieces:
        ix, iy = int(round(px)), int(round(py))
        h, w = a.shape
        x0, y0 = max(0, ix), max(0, iy)
        x1, y1 = min(W, ix + w), min(H, iy + h)
        if x1 > x0 and y1 > y0:
            sub = a[y0 - iy:y1 - iy, x0 - ix:x1 - ix]
            out[y0:y1, x0:x1] = np.maximum(out[y0:y1, x0:x1], sub)
    return out


def make_page(lines, fontpath, rng, level, ink, paper, W=1500, H=1100, size_px=None):
    size_px = size_px or int(rng.integers(50, 62))
    font = ImageFont.truetype(fontpath, size_px)
    mask = np.zeros((H, W), dtype=np.float32)
    y = 110
    pitch = int(size_px * rng.uniform(1.9, 2.3))
    slope = rng.normal(0, 0.012 if level != 'easy' else 0.004)
    for i, text in enumerate(lines):
        ln = render_line(text, font, rng, level, size_px)
        h, w = ln.shape
        # la ligne dérive un peu (pente) puis on la dépose
        xs = 130 + int(rng.integers(-6, 6))
        if w > W - xs - 20:
            k = (W - xs - 20) / w
            ln = cv2.resize(ln, (int(w * k), int(h * k)))
            h, w = ln.shape
        M = np.float32([[1, 0, 0], [slope, 1, 0]])
        ln = cv2.warpAffine(ln, M, (w, h))
        yy = y + i * pitch
        x1, y1 = min(W, xs + w), min(H, yy + h)
        if y1 > yy:
            mask[yy:y1, xs:x1] = np.maximum(mask[yy:y1, xs:x1], ln[: y1 - yy, : x1 - xs])
    # tremblement lent du stylo : déformation douce de toute la page
    amp = {'easy': 0.8, 'medium': 1.8, 'hard': 3.0}[level]
    dx = smooth_noise(H, W, 45, rng) * amp
    dy = smooth_noise(H, W, 45, rng) * amp
    gx, gy = np.meshgrid(np.arange(W, dtype=np.float32), np.arange(H, dtype=np.float32))
    mask = cv2.remap(mask, gx + dx, gy + dy, cv2.INTER_CUBIC)
    # épaisseur du trait : fin au crayon, plus gras au feutre
    k = rng.choice([0, 0, 1, 1, 2]) if ink != 'crayon' else 0
    if k:
        mask = cv2.dilate(mask, np.ones((k + 1, k + 1), np.uint8))
    if level == 'hard' or ink == 'crayon':
        mask = cv2.GaussianBlur(mask, (0, 0), 0.8)
    # pression variable : le trait pâlit par endroits
    press = 0.78 + 0.22 * np.clip(0.5 + smooth_noise(H, W, 90, rng) * 0.6, 0, 1)
    mask = np.clip(mask / 255.0 * press, 0, 1)

    # papier
    bg = np.ones((H, W, 3), dtype=np.float32) * np.array([240, 238, 230], dtype=np.float32)
    if paper == 'seyes':
        for yy in range(0, H, 100):
            bg[yy:yy + 3, :, :] *= np.array([0.70, 0.78, 0.96])
        for yy in range(25, H, 25):
            if yy % 100:
                bg[yy:yy + 1, :, :] *= np.array([0.86, 0.90, 0.98])
        for xx in range(0, W, 100):
            bg[:, xx:xx + 2, :] *= np.array([0.78, 0.84, 0.96])
        bg[:, 95:99, :] *= np.array([0.95, 0.60, 0.60])
    elif paper == 'ligne':
        for yy in range(5, H, int(pitch)):
            bg[yy:yy + 3, :, :] *= np.array([0.72, 0.80, 0.96])
        bg[:, 95:99, :] *= np.array([0.95, 0.60, 0.60])
    elif paper == 'carreaux':
        for yy in range(0, H, 38):
            bg[yy:yy + 2, :, :] *= np.array([0.78, 0.84, 0.97])
        for xx in range(0, W, 38):
            bg[:, xx:xx + 2, :] *= np.array([0.78, 0.84, 0.97])
    col = np.array(ink, dtype=np.float32)
    img = bg * (1 - mask[..., None]) + col * mask[..., None]

    # éclairage et prise de vue
    yy2, xx2 = np.mgrid[0:H, 0:W].astype(np.float32)
    light = np.ones((H, W), np.float32)
    if level != 'easy':
        light *= 1.0 - 0.35 * (xx2 / W) * rng.uniform(0.3, 1.0)
        band = np.exp(-(((xx2 * 0.5 + yy2) - rng.uniform(300, 900)) / 160.0) ** 2)
        light *= 1.0 - rng.uniform(0.15, 0.45 if level == 'hard' else 0.3) * band
    img = img * light[..., None] + rng.normal(0, {'easy': 3, 'medium': 5, 'hard': 8}[level], img.shape)
    img = np.clip(img, 0, 255).astype(np.uint8)
    img = cv2.GaussianBlur(img, (0, 0), {'easy': 0.5, 'medium': 0.8, 'hard': 1.1}[level])
    ang = rng.normal(0, 0.8 if level == 'easy' else 1.6)
    M = cv2.getRotationMatrix2D((W / 2, H / 2), ang, 1)
    img = cv2.warpAffine(img, M, (W, H), borderValue=(70, 68, 64), flags=cv2.INTER_CUBIC)
    scale = {'easy': 1.0, 'medium': 0.85, 'hard': 0.7}[level]
    img = cv2.resize(img, (int(W * scale), int(H * scale)), interpolation=cv2.INTER_AREA)
    return img


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('out')
    ap.add_argument('--fonts', default='')
    ap.add_argument('--level', default='medium')
    ap.add_argument('--seed', type=int, default=5)
    ap.add_argument('--fontdir', default='polices', help='dossier de polices manuscrites .ttf (licence libre, ex. Google Fonts)')
    a = ap.parse_args()
    out = Path(a.out)
    out.mkdir(parents=True, exist_ok=True)
    fonts = sorted(Path(a.fontdir).glob('*.ttf'))
    if a.fonts:
        want = a.fonts.split(',')
        fonts = [f for f in fonts if f.stem in want]
    rng = np.random.default_rng(a.seed)
    texts = list(TEXTS.items())
    meta = []
    for i, f in enumerate(fonts):
        tname, lines = texts[i % len(texts)]
        ink = list(INKS)[i % len(INKS)]
        paper = ['seyes', 'ligne', 'carreaux', 'seyes'][i % 4]
        img = make_page(lines, str(f), rng, a.level, INKS[ink], paper)
        name = f'{f.stem}__{tname}__{ink}__{paper}__{a.level}.jpg'
        cv2.imwrite(str(out / name), cv2.cvtColor(img, cv2.COLOR_RGB2BGR), [cv2.IMWRITE_JPEG_QUALITY, int(rng.integers(62, 86))])
        meta.append({'file': name, 'font': f.stem, 'text': ' '.join(lines), 'ink': ink, 'paper': paper, 'level': a.level})
    (out / 'meta.json').write_text(json.dumps(meta, ensure_ascii=False, indent=1))
    print(len(meta), 'pages ->', out)


if __name__ == '__main__':
    main()
