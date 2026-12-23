"""python dev/package.py VERSION: zips the skill into dist/ and checks the archive against the folder."""
import re, shutil, sys, zipfile
from hashlib import sha256
from pathlib import Path

root = Path(__file__).resolve().parent.parent
skill, version = root / 'skills/cinematic-3d', sys.argv[1]
for file in ('SKILL.md', 'scripts/cinematic_mcp.py'):
    assert re.search(rf'version"?:\s*"{re.escape(version)}"', (skill / file).read_text('utf-8')), f'{file} is not at {version}'
files = sorted(p for p in skill.rglob('*') if p.is_file() and not {'__pycache__', 'node_modules'} & set(p.parts))
out = root / f'dist/cinematic-3d-v{version}.zip'
out.parent.mkdir(exist_ok=True)
with zipfile.ZipFile(out, 'x', zipfile.ZIP_DEFLATED, compresslevel=9) as z:  # x refuses to overwrite a release
    for p in files: z.writestr(zipfile.ZipInfo(f'cinematic-3d/{p.relative_to(skill).as_posix()}', (2026, 12, 23, 0, 0, 0)), p.read_bytes(), zipfile.ZIP_DEFLATED)
with zipfile.ZipFile(out) as z:
    assert all(z.read(f'cinematic-3d/{p.relative_to(skill).as_posix()}') == p.read_bytes() for p in files)
plain = shutil.copy(out, out.with_name('cinematic-3d.zip'))
(out.parent / 'SHA256SUMS.txt').write_text(''.join(f'{sha256(Path(p).read_bytes()).hexdigest()}  {Path(p).name}\n' for p in (out, plain)), newline='\n')
print(out, len(files), 'files', out.stat().st_size, 'bytes')
