// npm run build: one self-contained scene.html that opens without a server.
import { build } from 'esbuild';
import { readFile, writeFile } from 'node:fs/promises';

const bundle = await build({
  entryPoints: ['main.js'], bundle: true, write: false, minify: true, target: 'es2022', format: 'iife',
  loader: { '.webp': 'dataurl', '.png': 'dataurl', '.jpg': 'dataurl', '.mp3': 'dataurl', '.glb': 'binary', '.hdr': 'binary' },
});
const layout = await readFile('layout.html', 'utf8');
const credits = await readFile('CREDITS.md', 'utf8').catch(() => '');
const license = await readFile('node_modules/three/LICENSE', 'utf8');
await writeFile('scene.html', layout.replace('<!-- bundle -->', () => '<script>' + bundle.outputFiles[0].text.replaceAll('</script', '<\\/script') + '</script>')
  + '\n<!--\n' + credits + '\n' + license + '\n-->');
