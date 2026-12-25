import { W, H, POIS, CAUGHT, FALLEN } from './game.js';
const INK = '#17205c', BLUE = '#2f55e0', DEEP = '#2140b4', FACE = '#ffe9c9', RED = '#e8352e';
const TAU = Math.PI * 2;
function shape(g, fill, f) { g.fillStyle = fill; g.beginPath(); f(); g.fill(); }
const oval = (g, x, y, a, b, c) => shape(g, c, () => g.ellipse(x, y, a, b, 0, 0, TAU));
const box = (g, x, y, w, h, r, c) => shape(g, c, () => g.roundRect(x, y, w, h, r));

export function ground(g) {
  g.fillStyle = '#f6c62f'; g.fillRect(-2000, -2000, W + 4000, H + 4000);
  // Настилка в концентрични дъги около фонтана
  g.strokeStyle = '#eab51c'; g.lineWidth = 5;
  for (let r = 150; r < 1900; r += 70) { g.beginPath(); g.arc(800, 450, r, 0, TAU); g.stroke(); }
  for (let k = 0; k < 28; k++) { const a = k / 28 * TAU; g.beginPath(); g.moveTo(800 + Math.cos(a) * 150, 450 + Math.sin(a) * 150); g.lineTo(800 + Math.cos(a) * 1900, 450 + Math.sin(a) * 1900); g.stroke(); }
  g.strokeStyle = '#fff3bd'; g.lineWidth = 10; g.beginPath(); g.roundRect(6, 20, W - 12, H - 26, 40); g.stroke();
}
const props = {
  fountain(g, t) {
    oval(g, 10, 22, 98, 62, '#17205c2b'); oval(g, 0, 8, 92, 58, '#d9dcef'); oval(g, 0, 0, 92, 56, '#fff'); oval(g, 0, 0, 76, 44, '#4fc3e8');
    g.strokeStyle = '#c9f1fb'; g.lineWidth = 4; for (let i = 0; i < 2; i++) { const u = (t / 2 + i / 2) % 1; g.globalAlpha = 1 - u; g.beginPath(); g.ellipse(0, 0, 18 + 54 * u, 9 + 32 * u, 0, 0, TAU); g.stroke(); } g.globalAlpha = 1;
    box(g, -9, -58, 18, 60, 6, '#d9dcef'); oval(g, 0, -58, 34, 13, '#fff'); oval(g, 0, -60, 26, 8, '#4fc3e8');
    g.strokeStyle = '#e4f9ff'; g.lineWidth = 6; g.lineCap = 'round'; for (const s of [-1, 1]) { g.beginPath(); g.moveTo(0, -84 + Math.sin(t * 6) * 2); g.quadraticCurveTo(s * 34, -92, s * 40, -14); g.stroke(); }
  },
  bench(g) { oval(g, 8, 22, 72, 16, '#17205c2b'); box(g, -56, 0, 10, 26, 3, INK); box(g, 46, 0, 10, 26, 3, INK); box(g, -66, -34, 132, 14, 6, '#e8733a'); box(g, -66, -16, 132, 10, 5, '#c9592a'); box(g, -68, -4, 136, 14, 6, '#f08a4b'); },
  statue(g) { oval(g, 10, 28, 56, 18, '#17205c2b'); box(g, -40, -6, 80, 36, 6, '#d9dcef'); box(g, -46, -14, 92, 14, 5, '#fff'); g.fillStyle = '#8f98c9'; g.beginPath(); g.moveTo(-24, -14); g.quadraticCurveTo(-22, -76, 0, -78); g.quadraticCurveTo(24, -76, 24, -14); g.fill(); oval(g, 0, -88, 17, 18, '#a7afd9'); g.strokeStyle = '#8f98c9'; g.lineWidth = 11; g.lineCap = 'round'; g.beginPath(); g.moveTo(16, -62); g.lineTo(42, -104); g.stroke(); },
  cart(g) { oval(g, 10, 28, 66, 16, '#17205c2b'); box(g, -50, -30, 100, 50, 10, '#ff8fb1'); box(g, -50, -30, 100, 14, 6, '#fff'); oval(g, -28, 22, 14, 14, INK); oval(g, 28, 22, 14, 14, INK); box(g, -3, -96, 6, 68, 2, INK); for (let i = 0; i < 4; i++) shape(g, i % 2 ? '#fff' : RED, () => { g.moveTo(0, -120); g.lineTo(-68 + i * 34, -84); g.lineTo(-34 + i * 34, -84); }); shape(g, '#e79a3c', () => { g.moveTo(-10, 0); g.lineTo(10, 0); g.lineTo(0, 17); }); oval(g, 0, -4, 11, 10, '#fff8dc'); },
  tree(g) { oval(g, 14, 22, 70, 20, '#17205c2b'); box(g, -10, -40, 20, 62, 6, '#8a4b2c'); oval(g, 0, -84, 62, 54, '#1f9d62'); oval(g, -20, -102, 36, 30, '#36b878'); for (const [x, y] of [[-34, -66], [22, -100], [30, -62], [-4, -78]]) oval(g, x, y, 7, 7, RED); },
  stage(g, t) { oval(g, 8, 32, 100, 20, '#17205c2b'); box(g, -90, -6, 180, 38, 8, '#b5262b'); box(g, -96, -18, 192, 20, 8, RED); box(g, -84, -96, 8, 80, 3, INK); box(g, 76, -96, 8, 80, 3, INK); box(g, -92, -108, 184, 18, 8, INK); for (let i = 0; i < 7; i++) oval(g, -72 + i * 24, -99, 5, 5, (Math.floor(t * 3) + i) % 2 ? '#ffe066' : '#fff'); box(g, -2, -58, 4, 42, 1, INK); oval(g, 0, -62, 7, 8, '#d9dcef'); },
};
export function person(g, x, y, e, t, moving, dir, tint) {
  g.save(); g.translate(x, y); oval(g, 3, 1, 19, 7, '#17205c33');
  const p = t * 9;
  if (e === FALLEN || e === CAUGHT) { g.translate(-14, -6); g.rotate(-Math.PI / 2 + .1); }
  let lift = moving ? Math.abs(Math.sin(p)) * 4 : 0, sq = 1;
  if (e === 1) { lift = Math.abs(Math.sin(t * 8)) * 13; g.rotate(Math.sin(t * 8) * .22); }
  if (e === 2) sq = .68;
  const legs = e === 2 ? 0 : 12;
  g.strokeStyle = INK; g.lineWidth = 7; g.lineCap = 'round';
  if (legs) for (const s of [-1, 1]) { const k = moving ? Math.sin(p + (s > 0 ? Math.PI : 0)) * 7 : 0; g.beginPath(); g.moveTo(s * 6, -14 - lift); g.lineTo(s * 6 + k, -3 - Math.max(0, moving ? -k * .4 : lift)); g.stroke(); }
  else for (const s of [-1, 1]) { g.beginPath(); g.moveTo(s * 7, -6); g.lineTo(s * 17, -2); g.stroke(); }
  g.translate(0, -8 - (legs ? 0 : -6) - lift); g.scale(1, sq);
  const body = tint || BLUE;
  g.strokeStyle = tint ? body : DEEP; g.lineWidth = 7;
  for (const s of [-1, 1]) { let ax = s * 23, ay = -16; if (e === 1) { ax = s * 25; ay = -38 + Math.sin(t * 8 + s) * 10; } if (e === 3 && s > 0) { ax = 24 + Math.sin(t * 12) * 7; ay = -58; } g.beginPath(); g.moveTo(s * 14, -26); g.lineTo(ax, ay); g.stroke(); }
  shape(g, body, () => { g.moveTo(-17, -4); g.quadraticCurveTo(-20, -56, 0, -57); g.quadraticCurveTo(20, -56, 17, -4); g.quadraticCurveTo(0, 3, -17, -4); });
  g.save(); g.clip(); g.fillStyle = '#17205c2e'; g.fillRect(8, -60, 14, 64); g.restore();
  const d = dir * 4; oval(g, d, -38, 12, 10, FACE);
  if (e >= CAUGHT) { g.strokeStyle = INK; g.lineWidth = 2; for (const s of [-1, 1]) { g.beginPath(); g.moveTo(d + s * 5 - 2, -41); g.lineTo(d + s * 5 + 2, -37); g.moveTo(d + s * 5 + 2, -41); g.lineTo(d + s * 5 - 2, -37); g.stroke(); } }
  else for (const s of [-1, 1]) oval(g, d + s * 4.5, -39, 1.9, 2.6, INK);
  g.restore();
}
// people: [{x,y,e,moving,dir,tint,label,seed}]
export function scene(g, people, t) {
  ground(g);
  const all = [...POIS.map(p => ({ y: p.y + 14, p })), ...people.map(c => ({ y: c.y, c }))].sort((a, b) => a.y - b.y);
  for (const o of all) if (o.p) { g.save(); g.translate(o.p.x, o.p.y); props[o.p.id](g, t); g.restore(); } else person(g, o.c.x, o.c.y, o.c.e, t + (o.c.seed || 0), o.c.moving, o.c.dir, o.c.tint);
  for (const c of people) if (c.label) label(g, c.label, c.x, c.y - 82, c.tint || INK);
}
export function label(g, s, x, y, bg = INK) {
  g.font = '500 20px Rubik, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
  const w = g.measureText(s).width + 20; box(g, x - w / 2, y - 15, w, 30, 10, bg); g.fillStyle = '#fff'; g.fillText(s, x, y + 1);
}
export function crosshair(g, x, y, hot) {
  g.strokeStyle = '#fff'; g.lineWidth = 9; ring(); g.strokeStyle = RED; g.lineWidth = 5; ring();
  function ring() { const r = hot ? 34 : 30; g.beginPath(); g.arc(x, y, r, 0, TAU); for (const [a, b] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { g.moveTo(x + a * (r - 10), y + b * (r - 10)); g.lineTo(x + a * (r + 12), y + b * (r + 12)); } g.stroke(); }
}
