"""Measure a film: study a reference, check a render, or put the two side by side. Needs ffmpeg, NumPy and Pillow.

python inspect_film.py study REFERENCE.mp4 NEW_FOLDER        shots, motion, light and colour -> analysis.json, sheet.jpg
python inspect_film.py check FILM.mp4 NEW_FOLDER --expect 1080x1920@30x450 [--loop]
python inspect_film.py check FRAMES_FOLDER NEW_FOLDER --fps 30 --expect 1080x1920@30x450
python inspect_film.py compare REFERENCE.mp4 MINE.mp4 OUT.jpg 3.2=1.5 9.0=6.1      reference seconds = my seconds

check exits with 1 when something is broken. Warnings need a person to look at the named frames.
"""
import argparse, json, os, re, subprocess, sys
from pathlib import Path
import numpy as np
from PIL import Image, ImageDraw, ImageFont

LONG = 320  # long side of the measured frames
LUMA = np.array([.2126, .7152, .0722], np.float32)


def run(*command):
    done = subprocess.run(command, capture_output=True, stdin=subprocess.DEVNULL)
    if done.returncode: raise SystemExit(done.stderr.decode(errors='replace').strip()[-1500:] or 'Failed: ' + command[0])
    return done


def source(path, fps):
    if os.environ.get("CINEMATIC_LOCAL_MEDIA") == "1":
        demux = {".mp4":"mov", ".mov":"mov", ".webm":"matroska", ".mkv":"matroska", ".gif":"gif"}
        return ["-protocol_whitelist", "file", "-f", demux[Path(path).suffix.lower()], "-i", str(path)]
    if not Path(path).is_dir(): return ['-i', str(path)]
    if not fps: raise SystemExit('A folder of frames needs --fps')
    return ['-framerate', str(fps), '-i', str(Path(path, 'frame-%06d.png'))]


def describe(path, fps):
    streams = json.loads(run('ffprobe', '-v', 'error', *source(path, fps), '-show_entries',
                             'stream=codec_type,codec_name,width,height,avg_frame_rate,pix_fmt,duration,color_space,color_transfer,color_primaries,channels,sample_rate', '-of', 'json').stdout)['streams']
    video = next((s for s in streams if s['codec_type'] == 'video'), None)
    if not video: raise SystemExit('No picture in ' + str(path))
    top, bottom = map(int, video['avg_frame_rate'].split('/'))
    if top <= 0 or bottom <= 0: raise SystemExit('No usable average frame rate.')
    return {'colour': {k: video.get(k, 'unknown') for k in ('color_space', 'color_transfer', 'color_primaries')},
            'width': video['width'], 'height': video['height'], 'fps': top / bottom, 'codec': video['codec_name'],
            'pixels': video['pix_fmt'], 'audio': next((s for s in streams if s['codec_type'] == 'audio'), None)}


def frames(path, fps, info):
    """Every decoded frame, small, as float RGB 0..1."""
    scale = LONG / max(info['width'], info['height'])
    w, h = [max(2, round(info[k] * scale / 2) * 2) for k in ('width', 'height')]
    pipe = subprocess.Popen(['ffmpeg', '-v', 'error', '-xerror', *source(path, fps), '-map', '0:v:0', '-fps_mode', 'passthrough', '-vf', f'scale={w}:{h}:flags=area',
                             '-pix_fmt', 'rgb24', '-f', 'rawvideo', '-'], stdout=subprocess.PIPE, stderr=subprocess.PIPE, stdin=subprocess.DEVNULL)
    while len(data := pipe.stdout.read(w * h * 3)) == w * h * 3:
        yield np.frombuffer(data, np.uint8).reshape(h, w, 3).astype(np.float32) / 255
    problem = pipe.stderr.read().decode(errors='replace').strip()
    if pipe.wait() or problem: raise SystemExit('Cannot decode the whole film: ' + problem[-800:])


def tiles(grey, size=64):
    ys, xs = [np.linspace(0, n - size, max(2, round(n / size * 1.2))).astype(int) for n in grey.shape]
    return np.stack([grey[y:y + size, x:x + size] for y in ys for x in xs]), np.array([(x + size / 2, y + size / 2) for y in ys for x in xs])


def overlay(greys):
    """Fine detail that stays put while the rest changes: captions, logos and interface text."""
    some = np.stack(greys[::max(1, len(greys) // 90)]).astype(np.float32) / 255
    fine = some - sum(np.roll(some, s, a) for a in (1, 2) for s in (1, -1)) / 4
    mean = np.abs(fine.mean(0))
    share = ((mean > fine.std(0)) & (mean > .01)).astype(np.float32)
    return share if .001 < share.mean() < .3 else None  # above that the shot itself is still


def motion(before, after, fixed=None, size=64):
    """Global shift, zoom and roll of the picture between two frames, from phase correlation in tiles."""
    a, spots = tiles(before, size)
    b, _ = tiles(after, size)
    window = np.outer(np.hanning(size), np.hanning(size)).astype(np.float32)
    detail = a.std((1, 2))
    f, g = [np.fft.rfft2((t - t.mean((1, 2), keepdims=True)) * window) for t in (a, b)]
    cross = g * f.conj()
    peak = np.fft.irfft2(cross / (np.abs(cross) + 1e-6), s=(size, size))
    moves, trust = [], []
    for p, d in zip(peak, detail):
        y, x = np.unravel_index(p.argmax(), p.shape)
        def fine(line, i):  # sub-pixel peak from its two neighbours
            l, c, r = line[i - 1], line[i], line[(i + 1) % size]
            return i + (r - l) / (2 * (2 * c - l - r) + 1e-9)
        dx, dy = fine(p[y], x), fine(p[:, x], y)
        moves.append([(v + size / 2) % size - size / 2 for v in (dx, dy)])
        trust.append(p[y, x] if d > .01 else 0)
    moves, trust = np.array(moves), np.array(trust)
    if fixed is not None: trust *= tiles(fixed, size)[0].mean((1, 2)) < .02
    if (trust > .06).sum() < 4: return None
    centre = spots - np.array(before.shape[::-1]) / 2
    zero, one = np.zeros(len(spots)), np.ones(len(spots))
    # dx = tx + zoom*x - roll*y, dy = ty + zoom*y + roll*x
    system = np.concatenate([np.stack([one, zero, centre[:, 0], -centre[:, 1]], 1), np.stack([zero, one, centre[:, 1], centre[:, 0]], 1)])
    wanted, weight = np.concatenate([moves[:, 0], moves[:, 1]]), np.tile(np.where(trust > .06, trust, 0), 2)
    for _ in range(8):  # reweight so a subject moving on its own does not drag the estimate
        pull = system.T * weight
        fit = np.linalg.solve(pull @ system + 1e-9 * np.eye(4), pull @ wanted)
        miss = np.abs(system @ fit - wanted).reshape(2, -1).max(0)
        weight = np.tile(np.where(trust > .06, trust, 0) / (1 + (miss / .5) ** 2), 2)
    agree = (trust[miss < 1]).sum() / trust.sum()
    return [fit[0] / before.shape[1], fit[1] / before.shape[0], fit[2], np.degrees(fit[3]), agree]


def block(before, image, after, size=16):
    """True when a flat, sharp-edged rectangle covers part of this frame only. Graphics drivers can lose a tile while rendering."""
    # shortcut: finds blocks from a twentieth of the long side. Smaller ones need the frames at full size.
    odd = (np.minimum(np.abs(image - before), np.abs(image - after)).max(2) > .2) & (np.abs(before - after).max(2) < .15)
    odd[:-1] &= np.abs(np.diff(image, axis=0)).max(2) < .02
    odd[:, :-1] &= np.abs(np.diff(image, axis=1)).max(2) < .02
    sums = np.pad(odd.astype(int).cumsum(0).cumsum(1), ((1, 0), (1, 0)))
    found = sums[8:, 8:] - sums[:-8, 8:] - sums[8:, :-8] + sums[:-8, :-8]
    if found.max() < 40: return False
    y, x = [int(v) + 4 for v in np.unravel_index(found.argmax(), found.shape)]
    same = np.abs(image - np.median(image[y - 4:y + 4, x - 4:x + 4], (0, 1))).max(2) < .06

    def reach(lines, at):  # the median of seven lines, so a speck inside does not end the block
        ends = [((stop := np.flatnonzero(~line))[stop < at].max(initial=-1) + 1, stop[stop > at].min(initial=len(line))) for line in lines]
        return np.median(ends, 0).astype(int)

    (left, right), (top, bottom) = reach(same[y - 3:y + 4], x), reach(same[:, x - 3:x + 4].T, y)
    if min(right - left, bottom - top) < size: return False
    h, w = same.shape
    sides = [same[top:bottom, i] for i in (left - 2, right + 1) if 0 <= i < w] + [same[i, left:right] for i in (top - 2, bottom + 1) if 0 <= i < h]
    return bool(same[top:bottom, left:right].mean() > .93 and max([s.mean() for s in sides], default=1) < .1)


def measure(path, fps=None, moving=True):
    info = describe(path, fps)
    rows, greys, old, bins, first, oldest, last = [], [], None, None, None, None, []
    for image in frames(path, fps, info):
        grey = image @ LUMA
        small = np.stack([image[:, :, c][:grey.shape[0] // 8 * 8, :grey.shape[1] // 8 * 8].reshape(grey.shape[0] // 8, 8, -1, 8).mean((1, 3)) for c in range(3)])
        histogram = np.concatenate([np.histogram(image[:, :, c], 16, (0, 1))[0] for c in range(3)]) / image.size
        if first is None: first = grey, small
        if moving: greys.append(np.uint8(grey * 255 + .5))
        rows.append({
            'mean': grey.mean(), 'top': np.percentile(grey, 99.9), 'white': (image.min(2) > .98).mean(), 'black': (grey < .02).mean(),
            'step': 0 if old is None else np.abs(grey - old[0]).mean(), 'layout': 0 if old is None else np.abs(small - old[1]).mean(),
            'skip': 0 if oldest is None else np.abs(small - oldest[1]).mean(), 'tone': 0 if bins is None else np.abs(histogram - bins).sum() / 2,
            'same': 1 if old is None else (np.corrcoef(small.ravel(), old[1].ravel())[0, 1] if small.std() and old[1].std() else 0),
            'levels': np.percentile(grey, [5, 50, 95]), 'colour': image.mean((0, 1)),
        })
        if len(last) == 2: rows[-2]['block'] = block(*last, image)
        last = [*last[-1:], image]
        oldest, old, bins = old, (grey, small), histogram
    if not rows: raise SystemExit('No frames in ' + str(path))
    fixed, moves = overlay(greys) if moving else None, []
    for i, (a, b) in enumerate(zip(greys, greys[1:]), 1):
        moves.append(None if rows[i]['step'] < .0004 else motion(a.astype(np.float32) / 255, b.astype(np.float32) / 255, fixed))
    seam = np.abs(first[1] - old[1]).mean()
    info |= {'frames': len(rows), 'seconds': len(rows) / info['fps']}
    return info, rows, moves, seam


def find_cuts(rows):
    """Frame indices that start a new shot, and frames where only the light jumps, such as lightning."""
    layout, tone = [np.array([r[k] for r in rows]) for k in ('layout', 'tone')]
    cuts, flashes, blinks = [], [], []
    for i in range(1, len(rows)):
        if layout[i] < .02: continue
        around = np.concatenate([layout[max(1, i - 6):i], layout[i + 1:i + 7]])
        usual = np.median(around) if len(around) else 0
        if i + 1 < len(rows) and rows[i + 1]['skip'] < .35 * min(layout[i], layout[i + 1]):
            blinks.append(i)
        elif i - 1 in blinks: continue
        elif layout[i] > .035 + 3 * usual and tone[i] > .04 and layout[i] >= around.max(initial=0) * .8:
            (cuts if rows[i]['same'] < .88 else flashes).append(i)  # new light keeps the structure of the picture, a cut does not
    return cuts, flashes, blinks


def in_words(x, y, zoom, roll):
    """Rates per second as a sentence. The picture sliding left means the camera pans or travels right."""
    words = [f'slides {b if value > 0 else a} {abs(value) * 100:.0f}%/s' for value, a, b in [(x, 'left', 'right'), (y, 'up', 'down')] if abs(value) > .02]
    if abs(zoom) > .015: words.append(f"{'grows' if zoom > 0 else 'shrinks'} {abs(zoom) * 100:.0f}%/s")
    if abs(roll) > 3: words.append(f"turns {abs(roll):.0f} deg/s {'clockwise' if roll > 0 else 'anticlockwise'}")
    return ', '.join(words) or 'nearly still'


def shots_of(info, rows, moves, cuts):
    fps, edges, shots = info['fps'], [0, *cuts, len(rows)], []
    for start, end in zip(edges, edges[1:]):
        shot = {'start': round(start / fps, 3), 'end': round(end / fps, 3), 'frames': end - start,
                'luma_5_50_95': np.mean([r['levels'] for r in rows[start:end]], 0).round(3).tolist(),
                'white_share': round(float(np.mean([r['white'] for r in rows[start:end]])), 4)}
        red, _, blue = np.mean([r['colour'] for r in rows[start:end]], 0)
        shot['warmth'] = round(float((red - blue) / (red + blue + 1e-6)), 3)
        # One entry per second. Repeated source frames count as no motion, so the rates stay true.
        shot['motion'] = []
        for at in range(start, end - 1, max(1, round(fps))):
            span = moves[at:min(at + max(1, round(fps)), end - 1)]
            seen = [m for m in span if m]
            repeats = sum(rows[i + 1]['step'] < .0004 for i in range(at, at + len(span)))
            if len(seen) < 3 or len(seen) + repeats < .5 * len(span): continue
            m = np.array(seen)
            agree = float(m[:, 4].mean())
            # A recording can repeat frames, which makes the median zero, so clip the outliers and average.
            rates = np.clip(m[:, :4], *np.percentile(m[:, :4], [10, 90], axis=0)).mean(0) * fps * len(seen) / (len(seen) + repeats)
            shot['motion'].append({'at': round(at / fps, 2), 'slide_x': round(rates[0], 3), 'slide_y': round(rates[1], 3), 'zoom': round(rates[2], 3),
                                   'turn_deg': round(rates[3], 1), 'agreement': round(agree, 2), 'words': in_words(*rates) if agree > .45 else 'unclear, parts of the picture move differently'})
        shots.append(shot)
    return shots


def grab(path, fps, indices, height):
    """Extract requested frames, limiting command length and FFmpeg expression depth."""
    indices = sorted(set(indices))
    if not indices: return {}
    if len(indices) > 256:
        return {i: im for start in range(0, len(indices), 256)
                for i, im in grab(path, fps, indices[start:start+256], height).items()}
    terms = [f'eq(n\\,{i})' for i in indices]
    while len(terms) > 1:
        terms = ['(' + '+'.join(terms[j:j+2]) + ')' for j in range(0, len(terms), 2)]
    chosen = terms[0]
    data = run('ffmpeg', '-v', 'error', *source(path, fps), '-map', '0:v:0', '-vf', f"select='{chosen}',scale=-2:{height}", '-fps_mode', 'passthrough',
               '-c:v', 'ppm', '-f', 'image2pipe', '-').stdout
    images, at = {}, 0
    for index in indices:
        header = re.match(rb'P6\s(\d+) (\d+)\s255\s', data[at:at + 40])
        if not header: raise SystemExit(f'No decoded picture for frame {index}. Check the frame count.')
        w, h = map(int, header.groups())
        at += header.end()
        images[index] = Image.frombytes('RGB', (w, h), data[at:at + w * h * 3])
        at += w * h * 3
    return images


def sheet(path, fps, info, edges, flagged, out, planned=()):
    """One row per shot, from its first frame to its last. Flagged frames get their own rows."""
    lines = []
    for number, (start, end) in enumerate(zip(edges, edges[1:]), 1):
        count = int(np.clip(round((end - start) / info['fps'] / 1.2) + 1, 3, 7))
        lines.append((f'shot {number}', np.linspace(start, end - 1, count).round().astype(int).tolist()))
    lines += [('cut', [i-1, i]) for i in planned if 0 < i < info['frames']]
    flagged = sorted(set(flagged))[:28]
    lines += [('look', flagged[i:i + 7]) for i in range(0, len(flagged), 7)]
    height = 300 if info['height'] > info['width'] else 200
    images = grab(path, fps, [i for _, line in lines for i in line], height)
    width, font = next(iter(images.values())).width, ImageFont.load_default(14)
    page = Image.new('RGB', (max(len(line) for _, line in lines) * (width + 6) + 6, len(lines) * (height + 26) + 4), (24, 24, 24))
    draw = ImageDraw.Draw(page)
    for row, (name, line) in enumerate(lines):
        for column, i in enumerate(line):
            x, y = 6 + column * (width + 6), 4 + row * (height + 26)
            page.paste(images[i], (x, y + 18))
            draw.text((x, y), f'{name if not column else ""} {i / info["fps"]:.2f}s #{i}'.strip(), fill=(235, 235, 235), font=font)
    page.save(out, quality=88)


def check(path, fps, info, rows, cuts, flashes, blinks, seam, expect, loop):
    failed, warned, flagged = [], [], []
    def note(where, indices, text):
        if indices:
            flagged.extend(indices[:7])
            where.append(f"{text}: {len(indices)} frames, first at {', '.join(f'{i / info["fps"]:.2f}s (#{i})' for i in indices[:4])}")
    if expect:
        w, h, rate, count = re.fullmatch(r'(\d+)x(\d+)@([\d.]+)(?:x(\d+))?', expect).groups()
        for name, wanted, actual in [('width', int(w), info['width']), ('height', int(h), info['height']), ('fps', float(rate), info['fps']), ('frames', count and int(count), info['frames'])]:
            if wanted and abs(wanted - actual) > .001: failed.append(f'{name} is {actual:g}, expected {wanted:g}')
    if Path(path).is_dir():
        have = len(list(Path(path).glob('frame-*.png')))
        if have != info['frames']: failed.append(f"the numbering has a gap after frame {info['frames'] - 1}: {have} files, {info['frames']} readable in order")
    note(failed, [i for i, r in enumerate(rows) if r['top'] < .04], 'black picture')
    still = [i for i in range(1, len(rows)) if rows[i]['step'] < .0004]
    runs, lone = [], []
    for i in still:
        if runs and runs[-1][-1] == i - 1: runs[-1].append(i)
        else: runs.append([i])
    for r in runs:
        near = [rows[j]['step'] for j in (r[0] - 1, r[-1] + 1) if 0 < j < len(rows)]
        if len(r) < 4 and near and min(near) > .002: lone += r
        elif len(r) >= 4: warned.append(f'nothing moves from {r[0] / info["fps"]:.2f}s to {r[-1] / info["fps"]:.2f}s')
    note(warned, lone, 'repeated frame inside a moving shot')
    note(failed, [i for i, r in enumerate(rows) if r.get('block')], 'a flat block covers part of a single frame, render it again')
    note(warned, blinks, 'one-frame flash')
    note(warned, flashes, 'the light jumps')
    note(warned, [i for i, r in enumerate(rows) if r['white'] > .04], 'more than 4% of the picture is burnt out')
    if loop:
        usual = np.median([r['layout'] for i, r in enumerate(rows) if i and i not in cuts])
        if seam > 2.5 * usual + .002: warned.append(f'the loop jumps: last to first frame changes {seam:.4f}, a normal step is {usual:.4f}')
    if info['audio']:
        text = run('ffmpeg', '-hide_banner', *source(path, fps), '-map', '0:a:0', '-af', 'volumedetect', '-f', 'null', '-').stderr.decode(errors='replace')
        info['audio_db'] = {k: float(v) for k, v in re.findall(r'(mean|max)_volume: (-?[\d.]+)', text)}
        if info['audio_db'].get('max', -99) < -50: failed.append('the sound track is silent')
        elif info['audio_db']['max'] > -.2: warned.append('the sound peaks at full scale and may clip')
        length = float(info['audio'].get('duration', info['seconds']))
        if abs(length - info['seconds']) > .15: warned.append(f'sound lasts {length:.2f}s, picture {info["seconds"]:.2f}s')
    return failed, warned, flagged


def compare(reference, mine, out, pairs):
    rows, report = [], []
    for pair in pairs:
        times = [float(t) for t in pair.split('=')]
        images = []
        for path, t in zip((reference, mine), times):
            info = describe(path, None)
            images += grab(path, None, [round(t * info['fps'])], 540).values()
        rows.append(images)
        values = []
        for image in images:
            pixels = np.asarray(image, np.float32) / 255
            grey, (red, _, blue) = pixels @ LUMA, pixels.mean((0, 1))
            values.append([*np.percentile(grey, [5, 50, 95]), (pixels.max(2) - pixels.min(2)).mean(), (red - blue) / (red + blue + 1e-6)])
        report.append((pair, values))
    page = Image.new('RGB', (max(a.width + b.width for a, b in rows) + 6, len(rows) * 546), (24, 24, 24))
    for y, (a, b) in enumerate(rows):
        page.paste(a, (0, y * 546))
        page.paste(b, (a.width + 6, y * 546))
    page.save(out, quality=90)
    print(f"{'':14}{'shadows':>9}{'middle':>9}{'lights':>9}{'colour':>9}{'warmth':>9}")
    for pair, (a, b) in report:
        for name, line in (('reference', a), ('mine', b)): print(f'{pair if name == "reference" else "":>8} {name:10}' + ''.join(f'{v:9.3f}' for v in line)[4:])
    print('Wrote', out)


def delivery_checks(info, cuts, planned, audio, bt709, failed, warned):
    if audio and not info['audio']: failed.append('Missing required audio track')
    if bt709:
        for tag, value in info['colour'].items():
            if value != 'bt709': failed.append(f'{tag} is {value}, expected bt709')
    if planned:
        outside = [n for n in planned if not 0 < n < info['frames']]
        if outside: failed.append(f'Cut frames outside the film: {outside}')
        missing = sorted(set(planned) - set(cuts) - set(outside))
        extra = sorted(set(cuts) - set(planned))
        if missing: warned.append(f'Inspect planned cuts the detector missed: {missing}')
        if extra: warned.append(f'Inspect unplanned changes of shot: {extra}')


def main():
    sys.stdout.reconfigure(encoding='utf-8')
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    commands = parser.add_subparsers(dest='command', required=True)
    for name in ('study', 'check'):
        p = commands.add_parser(name)
        p.add_argument('film')
        p.add_argument('folder')
        p.add_argument('--fps', type=float, help='rate of a folder of frames')
        if name == 'check':
            p.add_argument('--expect', help='WIDTHxHEIGHT@FPSxFRAMES')
            p.add_argument('--cuts', help='First frames of new shots, excluding frame zero, e.g. 24,75')
            p.add_argument('--require-audio', action='store_true')
            p.add_argument('--bt709', action='store_true', help='Require BT.709 matrix, primaries and transfer tags')
            p.add_argument('--loop', action='store_true')
    p = commands.add_parser('compare')
    for name in ('reference', 'mine', 'out'): p.add_argument(name)
    p.add_argument('pairs', nargs='+')
    a = parser.parse_args()
    if a.command == 'compare': return compare(a.reference, a.mine, a.out, a.pairs)

    if a.command == 'check' and a.expect and not re.fullmatch(r'\d+x\d+@[\d.]+(x\d+)?', a.expect): parser.error('--expect looks like 1080x1920@30x450')
    planned = []
    if a.command == 'check' and a.cuts is not None:
        if not re.fullmatch(r'[1-9]\d*(,[1-9]\d*)*', a.cuts): parser.error('Use --cuts 24,75,165')
        planned = [int(n) for n in a.cuts.split(',')]
        if planned != sorted(set(planned)): parser.error('Cut frames must increase')
    folder = Path(a.folder)
    folder.mkdir(parents=True)
    info, rows, moves, seam = measure(a.film, a.fps, a.command == 'study')
    cuts, flashes, blinks = find_cuts(rows)
    shots = shots_of(info, rows, moves, cuts)
    failed, warned, flagged = check(a.film, a.fps, info, rows, cuts, flashes, blinks, seam, a.expect, a.loop) if a.command == 'check' else ([], [], sorted(flashes + blinks))
    if a.command == 'check':
        delivery_checks(info, cuts, planned, a.require_audio, a.bt709, failed, warned)
    info.update(cut_frames=cuts, planned_cut_frames=planned)
    sheet(a.film, a.fps, info, [0, *cuts, len(rows)], flagged, folder / 'sheet.jpg', planned)
    result = {'film': Path(a.film).name, **info, 'light_jumps': [round(i / info['fps'], 3) for i in sorted(flashes + blinks)], 'shots': shots}
    if a.command == 'check': result |= {'failed': failed, 'warnings': warned}
    (folder / 'analysis.json').write_text(json.dumps(result, indent=1, default=float), encoding='utf-8')
    print(f"{result['film']}: {info['width']}x{info['height']}, {info['fps']:g} fps, {info['frames']} frames, {info['seconds']:.2f} s, {info['codec']} {info['pixels']}" + (', sound' if info['audio'] else ', silent'))
    for i, s in enumerate(shots, 1):
        print(f"  shot {i}: {s['start']:.2f}-{s['end']:.2f}s  luma {s['luma_5_50_95']}  warmth {s['warmth']}")
        if a.command == 'study':
            last = None
            for m in s['motion']:
                if m['words'] != last: print(f"      {m['at']:6.2f}s  {m['words']}")
                last = m['words']
    if a.command == 'study' and result['light_jumps']: print('  light jumps at', *result['light_jumps'])
    for text in failed: print('FAILED:', text)
    for text in warned: print('Look at:', text)
    print(('Failed. ' if failed else 'No technical faults found. ' if a.command == 'check' else '') + 'Now look at ' + str(folder / 'sheet.jpg'))
    return bool(failed)


if __name__ == '__main__':
    sys.exit(main())
