// Empaqueta src/main.js (con Three.js incluido) en un solo HTML sin dependencias de red.
import { createRequire } from 'module';
import { readFileSync, writeFileSync } from 'fs';
import { fileURLToPath } from 'url';
import path from 'path';

const here = path.dirname(fileURLToPath(import.meta.url));
const FL = '/Users/david.roncal/Downloads/Coursera/Big Data, Cloud Computing, & CDN Emerging Technologies/01 Cloud Computing/01 Cloud Computing/FootballLab_App';
const require = createRequire(FL + '/package.json');
const esbuild = require('esbuild');

const dev = process.argv.includes('--dev');
const r = await esbuild.build({
  entryPoints: [path.join(here, 'src/main.js')],
  bundle: true, format: 'esm', write: false, minify: !dev, target: 'es2020',
  nodePaths: [FL + '/node_modules'], legalComments: 'none',
});
const js = r.outputFiles[0].text.replace(/<\/script/gi, '<\\/script');
const tpl = readFileSync(path.join(here, 'src/index.html'), 'utf8');
const out = tpl.replace('/*__APP__*/', () => js);
writeFileSync(path.join(here, 'TiroLibre.html'), out);
console.log('TiroLibre.html', (out.length / 1024).toFixed(0) + ' KB');
// segundo entregable: el estudio de escenas (mismo motor, otra interfaz)
const studio = out.replace('/*__STUDIO__*/false', 'true').replace(/<title>[^<]*<\/title>/, '<title>Estudio de escenas · Tiro Libre</title>');
writeFileSync(path.join(here, 'EstudioEscenas.html'), studio);
console.log('EstudioEscenas.html', (studio.length / 1024).toFixed(0) + ' KB');
