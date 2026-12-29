"""Draws pictures through the local Draw Things API. usage: gen.py name:seed[:strength] ..."""
import base64, json, os, sys, time, urllib.request

OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'rivals', '')
STYLE = ('stylized 3D animated character portrait, premium mobile game art, head and shoulders, facing viewer, '
         'centered, big expressive eyes, soft studio lighting with warm rim light, rich saturated colors, '
         'smooth shading, high detail, plain background, no text')
WHO = {
    'zina': 'cheerful plump middle-aged woman, buffet barmaid of an old river steamboat, auburn hair in a high bun, '
            'white lace headband with a small red gem, round gold earrings, white blouse and raspberry apron, rosy cheeks, '
            'sly friendly smile, muted raspberry pink background',
    'arkady': 'shrewd old pensioner card sharp, bald head with white tufts of hair above the ears, big white walrus mustache, '
              'round golden glasses, one eyebrow raised, smoking a small wooden pipe, brown tweed jacket, burgundy tie, '
              'dark bottle green background',
    'captain': 'stern charismatic river steamboat captain, thick dark brown beard, white captain cap with a golden anchor badge, '
               'navy blue uniform with gold buttons, frowning eyebrows, confident smirk, deep blue background',
}

SCENES = {
    'icon': (768, 768, 'two rivals face to face in profile, nose to nose, staring at each other with a competitive grin: on the left a '
             'cheerful auburn-haired barmaid woman with a white lace headband and gold earring, on the right a stern captain with a '
             'thick dark beard and a white cap with a golden anchor; extreme close-up, heads fill the frame, bright warm orange '
             'background with sunburst rays, stylized 3D mobile game icon art, soft studio lighting, rich saturated colors, no text'),
    'cover': (1280, 704, 'three characters sitting around a green card table on the deck of an old river steamboat at sunset. '
              'Left: a cheerful plump middle-aged barmaid woman, auburn hair in a high bun with a white lace headband, round gold '
              'earrings, white blouse with a raspberry pink apron. Middle: a bald old man with small white tufts above the ears, a big '
              'white walrus mustache, clean-shaven chin without beard, round golden glasses, a small wooden pipe, brown tweed jacket '
              'and burgundy tie. Right: a stern captain with a thick dark brown beard, white cap with a golden anchor badge, navy blue '
              'uniform with gold buttons. All three look at the viewer. Playing cards on the table, warm lanterns, river and evening '
              'sky behind, empty sky at the top, stylized 3D animated mobile game key art, cinematic lighting, rich colors, no text'),
}

# The six expedition chapters. The game draws its road over the lower fifth, so that part stays open.
PLACE = ('stylized 3D animated mobile game background art, painterly, cinematic warm lighting, rich saturated colors, '
         'wide establishing shot, wide open smooth empty ground in the foreground, no people, no text, no road')
PLACES = {
    'place0': 'snowy mountain pass at night, tall snow-capped peaks, snow-covered pine trees, a cozy wooden cabin with glowing windows, one single full moon, starry violet sky',
    'place1': 'old river port at sunset, an antique paddle steamboat at a wooden pier, colorful old town houses, lanterns, calm water, pink and orange sky',
    'place2': 'sunny vineyard valley, rolling green hills with rows of grapevines, a stone winery house with a red tile roof, blue sky with fluffy clouds',
    'place3': 'mountain astronomical observatory at night, white dome with a big telescope on a rocky summit, aurora and countless stars, dark pine trees',
    'place4': 'desert bazaar oasis at golden hour, striped market tents, hanging rugs and clay pots, palm trees, sand dunes, warm yellow sky',
    'place5': 'tall red and white lighthouse on a rocky cliff at the edge of the sea at dusk, light beam, waves, small sailboat, dramatic purple and orange sky',
}

for spec in sys.argv[1:]:
    name, seed, *rest = spec.split(':')
    if name in PLACES:
        width, height, prompt = 960, 640, f'{PLACES[name]}, {PLACE}'
    else:
        width, height, prompt = SCENES[name] if name in SCENES else (768, 768, f'{WHO[name]}, {STYLE}')
    body = {'prompt': prompt, 'negative_prompt': '', 'seed': int(seed), 'steps': 4,
            'width': width, 'height': height, 'batch_count': 1, 'batch_size': 1, 'strength': 1}
    route, tag = 'txt2img', f'{name}-{seed}'
    if rest:
        body['strength'] = body['denoising_strength'] = float(rest[0])
        body['init_images'] = [base64.b64encode(open(OUT + name + '.png', 'rb').read()).decode()]
        route, tag = 'img2img', f'{name}-{seed}-ref{rest[0]}'
    started = time.time()
    req = urllib.request.Request(f'http://127.0.0.1:7860/sdapi/v1/{route}', json.dumps(body).encode(),
                                 {'Content-Type': 'application/json'})
    with urllib.request.urlopen(req, timeout=900) as res:
        images = json.loads(res.read())['images']
    path = OUT + 'gen/' + tag + '.png'
    open(path, 'wb').write(base64.b64decode(images[0]))
    print(path, f'{time.time() - started:.0f}s', flush=True)
