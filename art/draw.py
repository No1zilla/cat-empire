"""Рисует арт игры через локальный Draw Things API (FLUX.1 schnell).

usage: python3 art/draw.py [name ...]   (без имён — всё, чего ещё нет в art/raw)
"""
import base64, json, os, sys, time, urllib.request

OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'raw')

CAT = ('3D animated movie character render, cute chibi kitten, full body, facing viewer, huge glossy expressive eyes, '
       'ultra soft detailed fur, premium casual mobile game asset, studio lighting with warm rim light, rich saturated colors, '
       'centered, whole body visible with margin around it, isolated on a solid flat light grey background, no floor, '
       'no pedestal, no text')
CATS = {
    1: 'fluffy white kitten with green eyes and a small pink silk bow',
    2: 'cheerful ginger kitten laughing with closed happy eyes, red collar with a golden bell',
    3: 'orange tabby kitten student with round golden glasses and a blue graduation cap, hugging a small blue book',
    4: 'grey tabby kitten builder wearing a shiny yellow hard hat and blue denim overalls, holding a small wrench',
    5: 'black kitten businessman in a tiny dark navy suit with a golden tie, confident smile, holding a small leather briefcase',
    6: 'blue-grey british kitten tycoon with a golden monocle, velvet burgundy vest, hugging a sack of gold coins',
    7: 'glowing golden kitten made of starlight, small golden stars orbiting around it, radiant warm glow',
    8: 'lilac kitten genius scientist in a white lab coat with a glowing blue holographic brain floating above its head',
    9: 'brave ginger kitten knight in shining silver armor with a red cape, holding a small sword and a round blue wooden shield painted with a big golden cat paw print',
    10: 'purple kitten wizard in a starry violet pointed hat and robe, holding a magic staff with a glowing crystal',
    11: 'crimson dragon kitten with small leathery wings, golden horns and tiny scales, a little flame near its paw',
    12: 'cosmic kitten astronaut with deep blue galaxy fur and a transparent round space helmet, tiny planets around',
    13: 'phoenix kitten with blazing orange and gold feathered wings and a flame tail, embers floating around',
    14: 'legendary crystal kitten with iridescent diamond fur, rainbow light reflections, silver royal mantle',
    15: 'divine emperor cat god with white and gold fur, golden laurel wreath with a red ruby in the middle of the forehead, golden halo, royal red and gold mantle',
}
ICON = ('glossy 3D game UI icon, single object, centered, premium casual mobile game asset, soft studio lighting, '
        'rich saturated colors, isolated on a solid flat light grey background, no text, no letters')
ICONS = {
    'coin': 'thick shiny gold coin with a raised cat paw print in the middle, front view',
    'chest': 'open royal wooden treasure chest with golden trim, overflowing with red rubies and gold coins',
    'piggy': 'chubby pink porcelain piggy bank shaped like a cute cat with cat ears and whiskers, coin slot on its back, no coins, no symbols',
    'gift': 'purple gift box with a big golden ribbon bow',
    'crown': 'golden royal crown with red rubies and tiny cat ears',
    'clan': 'heraldic blue and gold shield with a golden cat head emblem',
    'trophy': 'golden championship trophy cup with cat ears handles',
}
# Лавка и окна: у каждого товара своя картинка, дороже — богаче.
SHOP = {
    'rubies1': 'three big sparkling faceted red ruby gemstones lying together',
    'rubies2': 'open purple velvet pouch with golden drawstring spilling many red ruby gemstones',
    'rubies3': 'small open wooden box filled to the top with red ruby gemstones',
    'rubies5': 'huge towering mountain of red ruby gemstones and gold coins with a golden crown on the very top',
    'throne': 'magnificent golden royal throne with red velvet cushions and cat ears on the backrest',
    'helper': 'cute smiling ginger kitten holding a golden magic wand with a glowing star',
    'night': 'cute sleeping grey kitten in a blue nightcap lying on a golden crescent moon',
    'noads': 'cute retro purple television set with a big red cross mark over its blank screen',
    'edict': 'rolled royal parchment scroll with a red wax seal and golden handles',
    'ticket': 'shiny golden ticket with a cat paw emblem and scalloped edges',
    'lock': 'chubby closed golden padlock with a cat paw shaped keyhole',
    'paw': 'cute fluffy white cat arm with one paw reaching up, pink toe beans visible, pointing upwards',
    'feast': 'golden royal feast platter with a roasted fish, red rubies and purple grapes',
}
SCENE = ('stylized 3D animated mobile game background, painterly, cinematic warm lighting, rich saturated colors, depth of field, '
         'calm uncluttered soft empty center, no characters, no animals, no text, vertical composition')
SCENES = {
    'bg_meadow': 'magical cat kingdom: sunny flower meadow, rounded green hills, a fairytale castle with cat ear towers far away, '
                 'blue sky with fluffy clouds',
    'bg_dunes': 'magical desert cat kingdom at golden hour: smooth sand dunes, a sandstone palace with cat ear domes far away, '
                'palm trees, warm orange sky',
}
KEYART = ('3D animated movie key art, an adorable emperor kitten with a golden crown and red royal mantle sitting on a golden '
          'throne, two tiny happy kittens beside it, magical warm light, confetti sparkles, rich colors, premium mobile game, no text')


# Главный экран: подушка под котика, доска поля, двор за полем и значки кнопок.
BOARD = {
    'cushion': 'single square plush royal cushion seen straight from above, cream ivory velvet with a soft rounded puffy edge, '
               'thin golden rope piping around it, gentle dimple in the middle, ' + ICON,
    'icon_basket': 'round wicker basket holding one cute fluffy white kitten peeking out, ' + ICON,
    'icon_litter': 'wicker basket overflowing with many cute tiny colorful kittens, ' + ICON,
    'icon_bolt': 'single fat golden magic lightning bolt with small sparkling stars around it, ' + ICON,
}
WOOD = ('top-down view of a smooth polished honey wood tabletop, warm even planks, subtle grain, soft even lighting, '
        'stylized 3D animated movie texture, flat, no objects, no text')
COURT = ('magical cat kingdom royal courtyard, bright blue sky with fluffy clouds and a fairytale castle with cat ear towers in the '
         'upper part, a clean warm sandstone paved plaza with round hedges, flower pots and golden lanterns filling the lower half, '
         'stylized 3D animated movie background, everything in sharp focus, warm cheerful light, no characters, no text, vertical')


def jobs():
    for name, prompt in BOARD.items():
        yield name, 512, 512, prompt, 521
    yield 'wood', 512, 512, WOOD, 77
    yield 'bg_court', 512, 896, COURT, 12
    for level, who in CATS.items():
        yield f'cat_{level}', 512, 512, f'{who}, {CAT}', 100 + level
    for name, what in ICONS.items():
        yield f'icon_{name}', 512, 512, f'{what}, {ICON}', 300 + len(name)
    for i, (name, what) in enumerate(SHOP.items()):
        yield f'icon_{name}', 512, 512, f'{what}, {ICON}', 700 + i
    for name, what in SCENES.items():
        yield name, 512, 896, f'{what}, {SCENE}', 41
    yield 'keyart', 640, 640, KEYART, 7


def main():
    os.makedirs(OUT, exist_ok=True)
    wanted = set(sys.argv[1:])
    for name, width, height, prompt, seed in jobs():
        path = os.path.join(OUT, name + '.png')
        if wanted and name not in wanted:
            continue
        if not wanted and os.path.exists(path):
            continue
        body = {'prompt': prompt, 'negative_prompt': '', 'seed': seed, 'steps': 4,
                'width': width, 'height': height, 'batch_count': 1, 'batch_size': 1}
        started = time.time()
        req = urllib.request.Request('http://127.0.0.1:7860/sdapi/v1/txt2img', json.dumps(body).encode(),
                                     {'Content-Type': 'application/json'})
        with urllib.request.urlopen(req, timeout=1800) as res:
            image = json.loads(res.read())['images'][0]
        with open(path, 'wb') as f:
            f.write(base64.b64decode(image))
        print(name, f'{time.time() - started:.0f}s', flush=True)


if __name__ == '__main__':
    main()
