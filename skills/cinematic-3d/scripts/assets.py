"""Find and download 3D assets, keeping their licence with them.

python assets.py find watch --type models            Sketchfab and Poly Haven, licence first
python assets.py find studio --type hdris            hdris and textures come from Poly Haven
python assets.py get studio_small_03 assets --res 1k Poly Haven download, checksum and CREDITS.md entry
"""
import argparse, hashlib, json, sys
from pathlib import Path, PurePosixPath
from urllib.parse import quote, urlencode, urlsplit
from urllib.request import Request, urlopen

HAVEN = 'https://api.polyhaven.com'


def fetch(url):
    parts = urlsplit(url)
    if parts.scheme != 'https' or not parts.hostname.endswith(('polyhaven.com', 'polyhaven.org', 'sketchfab.com')):
        raise SystemExit('Refusing unexpected address: ' + url)
    with urlopen(Request(url, headers={'User-Agent': 'asset-fetch/1.0'}), timeout=60) as reply:
        return reply.read()


def haven(path):
    return json.loads(fetch(HAVEN + path))


def find(words, kind, limit):
    if kind == 'models':
        found = json.loads(fetch('https://api.sketchfab.com/v3/search?' + urlencode(
            {'type': 'models', 'q': words, 'downloadable': 'true', 'count': limit, 'sort_by': '-likeCount'})))['results']
        print('Sketchfab (the user signs in and downloads; open the page to confirm the author and licence)')
        for m in found:
            print(f"  {(m.get('license') or {}).get('label', 'licence not stated'):28} {m['faceCount']:>9,} faces  {m['name']} by {m['user']['displayName']}\n    {m['viewerUrl']}")
        if not found: print('  nothing found')
    terms = words.lower().split()
    hits = [(id, a) for id, a in haven('/assets?type=' + kind).items()
            if all(t in ' '.join([id, a['name'], *a.get('tags', []), *a.get('categories', [])]).lower() for t in terms)]
    print('Poly Haven (CC0)')
    for id, a in sorted(hits, key=lambda h: -h[1].get('download_count', 0))[:limit]:
        print(f"  {id:32} {a['name']}  https://polyhaven.com/a/{id}")
    if not hits: print('  nothing found')


def pick(files, res):
    """The files to download for one asset, as {relative path: entry}."""
    def size(options):
        if res not in options: raise SystemExit(f"No {res} version. Available: {', '.join(options)}")
        return options[res]
    if 'hdri' in files:
        return {None: size(files['hdri'])['hdr']}
    main = size(files['gltf'])['gltf']  # models and textures both ship a glTF with its maps
    return {None: main, **main.get('include', {})}


def get(id, folder, res):
    info, chosen = haven('/info/' + quote(id, safe='')), pick(haven('/files/' + quote(id, safe='')), res)
    root = Path(folder, id).resolve()
    for name, entry in chosen.items():
        target = (root / (name or PurePosixPath(urlsplit(entry['url']).path).name)).resolve()
        if not target.is_relative_to(root): raise SystemExit('Unsafe file name: ' + name)
        if target.exists() and hashlib.md5(target.read_bytes()).hexdigest() == entry['md5']: continue
        data = fetch(entry['url'])
        if hashlib.md5(data).hexdigest() != entry['md5']: raise SystemExit('Checksum mismatch: ' + entry['url'])
        target.parent.mkdir(parents=True, exist_ok=True)
        target.write_bytes(data)
        print(f'{len(data):>12,}  {target}')
    credits, link = Path(folder, 'CREDITS.md'), f'https://polyhaven.com/a/{id}'
    known = credits.read_text(encoding='utf-8') if credits.exists() else '# Credits\n\n'
    if link + ')' not in known:
        authors = ', '.join(info.get('authors', {})) or 'Poly Haven'
        credits.write_text(known.rstrip('\n') + ('\n\n' if known.startswith('# Credits\n\n') and known.count('\n') == 2 else '\n')
                           + f"- [{info['name']}]({link}) by {authors}, Poly Haven, CC0\n", encoding='utf-8')
    print('Credited in', credits)


if __name__ == '__main__':
    sys.stdout.reconfigure(encoding='utf-8')
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    commands = parser.add_subparsers(dest='command', required=True)
    search = commands.add_parser('find')
    search.add_argument('words')
    search.add_argument('--type', choices=['models', 'hdris', 'textures'], default='models')
    search.add_argument('--limit', type=int, default=8)
    download = commands.add_parser('get')
    download.add_argument('id')
    download.add_argument('folder')
    download.add_argument('--res', default='1k')
    a = parser.parse_args()
    find(a.words, a.type, a.limit) if a.command == 'find' else get(a.id, a.folder, a.res)
