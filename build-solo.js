// Сглобява dist/solo.html: един файл само за игра срещу компютъра, без сървър.
import { readFile, writeFile, mkdir } from 'node:fs/promises';
const rd = (f, e = 'utf8') => readFile(new URL('./public/' + f, import.meta.url), e);
let css = await rd('style.css');
for (const [m, f] of [...css.matchAll(/url\((fonts\/[^)]+)\)/g)]) css = css.replace(m, `url(data:font/woff2;base64,${await rd(f, 'base64')})`);
const js = (await Promise.all(['game.js', 'draw.js', 'client.js'].map(f => rd(f)))).map((s, i) => {
  s = s.replace(/^import .*$/gm, '').replace(/^export /gm, '');
  return i === 0 ? `const G=(()=>{${s}\nreturn{Game,W,H,POIS,EMOTES,CAUGHT,FALLEN}})();`
    : i === 1 ? `const D=(()=>{const{W,H,POIS,CAUGHT,FALLEN}=G;${s}\nreturn{scene,crosshair,label}})();`
    : `{const{Game,W,H,POIS,EMOTES,CAUGHT,FALLEN}=G,{scene,crosshair,label}=D;${s}}`;
}).join('\n');
const html = (await rd('index.html'))
  .replace('<link rel="stylesheet" href="style.css">', () => `<style>${css}</style>`)
  .replace('<script type="module" src="client.js"></script>', () => `<script>globalThis.SOLO_ONLY=true</script>\n<script type="module">${js}</script>`);
await mkdir(new URL('./dist/', import.meta.url), { recursive: true });
await writeFile(new URL('./dist/solo.html', import.meta.url), html);
