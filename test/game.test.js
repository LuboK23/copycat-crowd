import test from 'node:test';
import assert from 'node:assert/strict';
import { Game, CROWD, CAUGHT, FALLEN, POIS, W, H } from '../public/game.js';

function table(n = 4) {
  const log = []; const g = new Game('TEST', (id, m) => log.push([id, m]));
  g.add('Ани'); while (g.players.length < n) g.add('', true);
  g.input(1, { t: 'start' }); return { g, log };
}
const until = (g, phase, max = 5000) => { for (let i = 0; i < max && g.phase !== phase; i++) g.fixed(); assert.equal(g.phase, phase); };

test('цяла игра минава през всички рундове и се връща в стаята', () => {
  const { g } = table();
  for (let r = 0; r < 4; r++) {
    until(g, 'play'); until(g, 'score');
    for (const f of g.frames) for (let i = 0; i < f.length; i += 3) assert.ok(f[i] >= 0 && f[i] <= W && f[i + 1] >= 0 && f[i + 1] <= H);
    if (r < 3) { g.input(1, { t: 'next' }); assert.ok(g.pool.length > 0, 'тълпата трябва да е научила нещо'); }
  }
  g.input(1, { t: 'next' }); assert.equal(g.phase, 'lobby');
});
test('всеки е ловец точно веднъж, домакинът не е пръв', () => {
  const { g } = table(5); assert.equal(new Set(g.order).size, 5); assert.notEqual(g.order[0], 1);
});
test('във втория рунд ботовете повтарят записани движения', () => {
  const { g } = table(); until(g, 'score'); g.input(1, { t: 'next' }); until(g, 'play');
  let most = 0; for (let i = 0; i < 700 && g.phase === 'play'; i++) { g.fixed(); most = Math.max(most, g.chars.filter(c => c.copy).length); }
  assert.ok(most >= 8, `само ${most} копират`);
});
test('изстрел: ботът харчи патрон, човекът не', () => {
  const { g } = table(); until(g, 'play');
  const bot = g.chars.findIndex(c => !c.owner); g.shoot(bot); assert.equal(g.chars[bot].e, FALLEN); assert.equal(g.shots, 2);
  g.cool = 0; const p = g.hiders[0]; g.shoot(p.idx); assert.equal(p.char.e, CAUGHT); assert.equal(g.shots, 2); assert.equal(g.hunter.gain, 150);
});
test('задача се брои само с правилното движение на правилното място', () => {
  const { g } = table(); until(g, 'play'); const p = g.hiders.find(p => p.id === 1), t = p.tasks[0], q = POIS.find(q => q.id === t.poi);
  p.char.x = q.x; p.char.y = q.y + q.r + 30;
  g.input(1, { t: 'emote', e: t.e % 3 + 1 }); for (let i = 0; i < 45; i++) g.fixed(); assert.equal(t.done, false);
  p.char.e = 0; g.input(1, { t: 'emote', e: t.e }); for (let i = 0; i < 45; i++) g.fixed(); assert.equal(t.done, true);
});
test('снимките на тълпата не издават кой е човек', () => {
  const { g, log } = table(); until(g, 'play'); for (let i = 0; i < 40; i++) g.fixed();
  const s = log.filter(([, m]) => m.t === 's').at(-1)[1];
  assert.deepEqual(Object.keys(s).sort(), ['a', 'al', 'c', 'n', 'rl', 'sh', 't', 'tl']); assert.equal(s.c.length, CROWD * 3);
});
test('само ловецът стреля и грешен вход не чупи играта', () => {
  const { g } = table(); until(g, 'play'); const before = g.shots;
  g.input(1, { t: 'shoot', i: 0 }); g.input(1, { t: 'move', x: NaN, y: 'a' }); g.input(1, null); g.input(1, { t: 'emote', e: 99 });
  assert.equal(g.shots, before); assert.equal(g.chars.filter(c => c.e >= CAUGHT).length, 0);
});
