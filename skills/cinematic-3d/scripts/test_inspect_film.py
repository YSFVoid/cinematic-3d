"""python test_inspect_film.py: runs the inspector on footage whose cuts, motion and faults are known."""
import json, subprocess, sys, tempfile
from pathlib import Path
import numpy as np
from PIL import Image

tool, rng = Path(__file__).with_name('inspect_film.py'), np.random.default_rng(3)


def scenery(low, high):
    total = sum(np.asarray(Image.fromarray(rng.random((n, n)).astype(np.float32)).resize((900, 900), Image.BICUBIC)) for n in (9, 30, 90, 180))
    return Image.fromarray(np.uint8(np.clip((total - total.min()) / np.ptp(total) * (high - low) + low, 0, 1) * 255)).convert('RGB')


def view(image, x=0, y=0, zoom=1, turn=0):
    """320x180 window whose content has moved by (x, y) pixels, grown by zoom and turned clockwise."""
    c, s = np.cos(np.radians(turn)) / zoom, np.sin(np.radians(turn)) / zoom
    return image.transform((320, 180), Image.AFFINE, (c, s, 450 - c * (160 + x) - s * (90 + y), -s, c, 450 + s * (160 + x) - c * (90 + y)), Image.BICUBIC)


def run(*words):
    done = subprocess.run([sys.executable, str(tool), *map(str, words)], capture_output=True, text=True, encoding='utf-8')
    return done.returncode, done.stdout + done.stderr


with tempfile.TemporaryDirectory() as box:
    box = Path(box)
    a, b = scenery(.05, .6), scenery(.3, .95)
    film = [view(a, x=1.6 * i) for i in range(30)] + [view(b, zoom=1.006 ** i, turn=.5 * i) for i in range(30)]
    good, bad = box / 'good', box / 'bad'
    good.mkdir(), bad.mkdir()
    for i, f in enumerate(film):
        f.save(good / f'frame-{i:06d}.png')
        f = Image.new('RGB', f.size) if i == 10 else film[19] if i == 20 else f
        if i == 45: (f := f.copy()).paste((255, 255, 255), (200, 40, 238, 78))
        f.save(bad / f'frame-{i:06d}.png')

    code, text = run('study', good, box / 'study', '--fps', 30)
    assert code == 0, text
    shots = json.loads((box / 'study/analysis.json').read_text())['shots']
    assert [s['start'] for s in shots] == [0, 1], shots
    first, second = [s['motion'][0] for s in shots]
    assert abs(first['slide_x'] - 1.6 * 30 / 320) < .02 and abs(first['zoom']) < .02, first
    assert abs(second['zoom'] - .18) < .03 and abs(second['turn_deg'] - 15) < 2, second

    code, text = run('check', good, box / 'fine', '--fps', 30, '--expect', '320x180@30x60')
    assert code == 0 and 'Look at' not in text.split('Now look')[0], text
    code, text = run('check', bad, box / 'faults', '--fps', 30, '--expect', '320x180@30x61')
    assert code == 1 and 'frames is 60, expected 61' in text and '(#10)' in text and 'repeated frame' in text and '(#20)' in text and 'flat block' in text and '(#45)' in text, text
    code, text = run('check', good, box / 'delivery', '--fps', 30, '--cuts', '31', '--require-audio', '--bt709')
    assert code == 1 and 'Missing required audio' in text and 'color_transfer' in text, text
    report = json.loads((box / 'delivery/analysis.json').read_text())
    assert report['cut_frames'] == [30] and report['planned_cut_frames'] == [31]
    assert len(report['warnings']) == 2, report
    code, text = run('check', good, box / 'cuts', '--fps', 30, '--cuts', '31,31')
    assert code == 2 and 'must increase' in text, text
    from inspect_film import grab
    for i in range(60, 260):
        (good / f'frame-{i:06d}.png').write_bytes((good / 'frame-000000.png').read_bytes())
    selected = grab(good, 30, range(260), 36)
    assert len(selected) == 260 and selected[0].tobytes() == selected[259].tobytes()
    (bad / 'frame-000040.png').unlink()
    code, text = run('check', bad, box / 'gap', '--fps', 30)
    assert code == 1 and 'gap after frame 39' in text, text
print('Cuts, motion and faults are all detected.')
