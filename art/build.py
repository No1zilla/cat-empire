"""Из art/raw делает игровые файлы в public/assets/v2.

Котики и иконки вырезаются из фона (art/cut.swift), выравниваются по низу в
квадрате и сжимаются в WebP. Фоны и ключевой арт только сжимаются.

Готовые файлы свежее исходника пропускаются; --all пережимает всё.

usage: swiftc -O art/cut.swift -o art/cut && python3 art/build.py [--all]
"""
import os, subprocess, sys
from PIL import Image, ImageDraw, ImageFilter

ROOT = os.path.dirname(os.path.abspath(__file__))
RAW = os.path.join(ROOT, 'raw')
CUT = os.path.join(RAW, 'cut')
OUT = os.path.join(ROOT, '..', 'public', 'assets', 'v2')


def cut(names):
    args = []
    for name in names:
        src = os.path.join(RAW, name + '.png')
        dst = os.path.join(CUT, name + '.png')
        if os.path.exists(src) and (not os.path.exists(dst) or os.path.getmtime(dst) < os.path.getmtime(src)):
            args += [src, dst]
    if args:
        subprocess.run([os.path.join(ROOT, 'cut'), *args], check=True)


# Широкие вещи, которые не стоят на полу: в карточке им место посередине.
CENTERED = {'icon_rubies1', 'icon_edict', 'icon_ticket', 'icon_feast'}


def fresh(src, out):
    """Готовый файл новее исходника — пережимать незачем."""
    dst = os.path.join(OUT, out)
    return '--all' not in sys.argv and os.path.exists(dst) and os.path.getmtime(dst) >= os.path.getmtime(src)


def square(img, size, fill=0.96, centered=False):
    """Вписать в квадрат: по центру, низ на одной линии, чтобы коты стояли ровно."""
    img = img.crop(img.getchannel('A').point(lambda a: 255 if a > 12 else 0).getbbox())
    scale = size * fill / max(img.size)
    img = img.resize((max(1, round(img.width * scale)), max(1, round(img.height * scale))), Image.LANCZOS)
    canvas = Image.new('RGBA', (size, size))
    top = (size - img.height) // 2 if centered else size - img.height - round(size * (1 - fill) / 2)
    canvas.alpha_composite(img, ((size - img.width) // 2, top))
    return canvas


def save(img, name, quality=86):
    img.save(os.path.join(OUT, name + '.webp'), 'WEBP', quality=quality, method=6)


def ruby():
    """Рубин рисуем сами: модель даёт кубики, а в шапке нужен ровный силуэт камня."""
    k = 4
    img = Image.new('RGBA', (192 * k, 192 * k))
    d = ImageDraw.Draw(img)

    def poly(points, fill):
        d.polygon([(x * k, y * k) for x, y in points], fill=fill)

    outline = [(48, 26), (144, 26), (184, 72), (96, 174), (8, 72)]
    poly(outline, (120, 8, 42))
    poly([(52, 34), (78, 34), (58, 70), (20, 70)], (255, 108, 140))
    poly([(78, 34), (114, 34), (134, 70), (58, 70)], (255, 154, 176))
    poly([(114, 34), (140, 34), (172, 70), (134, 70)], (232, 52, 98))
    poly([(20, 74), (58, 74), (96, 162)], (214, 32, 80))
    poly([(58, 74), (134, 74), (96, 162)], (244, 62, 108))
    poly([(134, 74), (172, 74), (96, 162)], (166, 14, 58))
    poly([(70, 40), (92, 40), (78, 62), (62, 62)], (255, 232, 238))
    d.line([(x * k, y * k) for x, y in outline + outline[:1]], fill=(255, 214, 120), width=6 * k, joint='curve')
    return img.resize((192, 192), Image.LANCZOS)


def cards():
    """Веер из трёх карт для кнопки «Игры»."""
    k = 4
    img = Image.new('RGBA', (192 * k, 192 * k))
    for angle, dx, suit in ((24, -34, (60, 40, 110)), (0, 0, (232, 52, 98)), (-24, 34, (60, 40, 110))):
        layer = Image.new('RGBA', img.size)
        d = ImageDraw.Draw(layer)
        x, y = (96 + dx) * k, 100 * k
        d.rounded_rectangle((x - 40 * k, y - 62 * k, x + 40 * k, y + 62 * k), 12 * k, fill=(255, 250, 240), outline=(255, 196, 60), width=5 * k)
        d.polygon([(x, y - 26 * k), (x + 22 * k, y), (x, y + 26 * k), (x - 22 * k, y)], fill=suit)
        img.alpha_composite(layer.rotate(angle, center=(x, y + 40 * k), resample=Image.BICUBIC))
    return img.resize((192, 192), Image.LANCZOS)


def story(level, cat, meadow):
    """Картинка для истории VK: луг, кот крупно."""
    scale = 1920 / meadow.height
    bg = meadow.resize((round(meadow.width * scale), 1920), Image.LANCZOS)
    left = (bg.width - 1080) // 2
    page = bg.crop((left, 0, left + 1080, 1920)).convert('RGBA')
    shadow = Image.new('RGBA', page.size)
    ImageDraw.Draw(shadow).ellipse((240, 1400, 840, 1520), fill=(20, 10, 40, 120))
    page.alpha_composite(shadow.filter(ImageFilter.GaussianBlur(24)))
    page.alpha_composite(square(cat, 900), (90, 600))
    page.convert('RGB').save(os.path.join(OUT, f'story_{level}.jpg'), 'JPEG', quality=82)


def main():
    os.makedirs(CUT, exist_ok=True)
    os.makedirs(OUT, exist_ok=True)
    cats = [f'cat_{i}' for i in range(1, 16)]
    icons = [f'icon_{n}' for n in ('coin', 'chest', 'piggy', 'gift', 'crown', 'clan', 'trophy', 'basket', 'litter', 'bolt',
                                     'rubies1', 'rubies2', 'rubies3', 'rubies5', 'throne', 'helper', 'night', 'noads', 'edict', 'ticket', 'lock', 'paw', 'feast')]
    cut(cats + icons + ['cushion'])
    missing = []
    for name in cats + icons:
        src = os.path.join(CUT, name + '.png')
        if not os.path.exists(src):
            missing.append(name)
            continue
        if not fresh(src, name + '.webp'):
            save(square(Image.open(src).convert('RGBA'), 384 if name in cats else 192, centered=name in CENTERED), name)
    cushion = os.path.join(CUT, 'cushion.png')
    if os.path.exists(cushion) and not fresh(cushion, 'cushion.webp'):
        # Подушка тянется на всю ячейку, без полей.
        img = Image.open(cushion).convert('RGBA')
        save(img.crop(img.getchannel('A').point(lambda a: 255 if a > 12 else 0).getbbox()).resize((192, 192), Image.LANCZOS), 'cushion')
    save(ruby(), 'icon_ruby')
    save(cards(), 'icon_cards')
    for name, quality in (('bg_meadow', 80), ('bg_dunes', 80), ('bg_court', 82), ('wood', 80), ('keyart', 84)):
        src = os.path.join(RAW, name + '.png')
        if not os.path.exists(src):
            missing.append(name)
            continue
        if not fresh(src, name + '.webp'):
            save(Image.open(src).convert('RGB'), name, quality)
    meadow_path = os.path.join(RAW, 'bg_meadow.png')
    if os.path.exists(meadow_path):
        meadow = Image.open(meadow_path).convert('RGB')
        for level in range(1, 16):
            src = os.path.join(CUT, f'cat_{level}.png')
            if os.path.exists(src) and not fresh(src, f'story_{level}.jpg'):
                story(level, Image.open(src).convert('RGBA'), meadow)
    print('missing:', ', '.join(missing) or 'nothing')


if __name__ == '__main__':
    sys.exit(main())
