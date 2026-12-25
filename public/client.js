import { Game, W, H, POIS, EMOTES, CAUGHT, FALLEN } from './game.js';
import { scene, crosshair, label } from './draw.js';

const SOLO_ONLY = !!globalThis.SOLO_ONLY;
const $ = id => document.getElementById(id), show = (id, on) => { $(id).hidden = !on; };
const store = { get(k) { try { return sessionStorage.getItem(k); } catch { return null; } }, set(k, v) { try { sessionStorage.setItem(k, v); } catch {} } };
const cv = $('world'), g = cv.getContext('2d'), clip = $('clip'), cg = clip.getContext('2d');
const S = { mode: null, room: null, screen: 'home', role: null, me: -1, tasks: null, caught: false, prev: null, cur: null, at: 0, dirs: [], cam: { x: W / 2, y: H / 2 }, pick: -1, seenEmote: false };
let ws = null, local = null, tries = 0, replay = null, blob = null;

// --- връзка ---
const send = m => { if (S.mode === 'solo') local.input(1, m); else if (ws?.readyState === 1) ws.send(JSON.stringify(m)); };
function connect(code) {
  S.mode = 'net'; S.code = code;
  const sock = ws = new WebSocket(`${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/ws`);
  sock.onopen = () => sock.send(JSON.stringify({ t: 'join', name: $('name').value, code: S.code || undefined, token: S.code ? store.get('cc-' + S.code) : undefined }));
  sock.onmessage = e => { if (ws === sock) handle(JSON.parse(e.data)); };
  sock.onclose = () => {
    if (ws !== sock) return;
    if (!S.room) { if (!$('err').textContent) $('err').textContent = 'Няма връзка със сървъра.'; return go('home'); }
    if (++tries > 8) { S.room = null; $('err').textContent = 'Връзката прекъсна. Влез отново с кода.'; return go('home'); }
    toast('Свързвам отново…'); setTimeout(() => ws === sock && connect(S.code), Math.min(5000, 500 * tries));
  };
}
function solo() {
  ws = null; S.mode = 'solo';
  local = new Game('', (id, m) => queueMicrotask(() => handle(structuredClone(m))));
  local.add('Ти'); for (let i = 0; i < 3; i++) local.add('', true);
  local.input(1, { t: 'start' });
}
function handle(m) {
  if (m.t === 'err') { $('err').textContent = m.text; S.room = null; const w = ws; ws = null; w?.close(); go('home'); }
  if (m.t === 'joined') { S.code = m.code; store.set('cc-' + m.code, m.token); history.replaceState(null, '', '?r=' + m.code); }
  if (m.t === 'room') { S.room = m; tries = 0; if (m.phase === 'lobby') { if (S.mode === 'solo') { if (local?.phase === 'lobby') { go('home'); local = null; S.mode = null; } } else { lobby(); go('lobby'); } } }
  if (m.t === 'intro') intro(m);
  if (m.t === 'go') go('play');
  if (m.t === 's') {
    S.prev = S.cur?.c.length === m.c.length ? S.cur : m; S.cur = m; S.at = performance.now();
    $('clock').textContent = m.tl; $('status').textContent = S.role === 'hunter' ? `Изстрели ${m.sh}, остават ${m.al} от ${m.n}` : S.caught ? 'Хванаха те. Гледай.' : `Ловецът има ${m.sh} изстрела`;
    if (S.pick >= 0 && m.c[S.pick * 3 + 2] >= CAUGHT) S.pick = -1;
    $('fire').disabled = S.pick < 0 || m.sh <= 0 || m.rl > 0; $('fire').textContent = m.rl > 1 ? `Зарежда ${m.rl}` : 'Стреляй';
  }
  if (m.t === 'me') { S.tasks = m.tasks; S.hold = m.hold; S.caught = m.caught; tasks(); }
  if (m.t === 'ev') {
    if (m.k === 'hit') { toast(`Хванат: ${m.name}!`); beep(160, .35, 'sawtooth'); }
    if (m.k === 'miss') { toast('Това беше бот'); beep(90, .3, 'square'); }
    if (m.k === 'task') { toast(S.role === 'hunter' ? 'Някой току-що изпълни задача' : 'Изпълнена задача'); beep(880, .15, 'sine'); }
  }
  if (m.t === 'replay') playReplay(m);
  if (m.t === 'score') score(m);
}
// --- екрани ---
function go(s) {
  S.screen = s;
  for (const id of ['home', 'lobby', 'intro', 'replay', 'score']) show(id, id === s);
  show('hud', s === 'play'); show('acts', S.role === 'hider' && !S.caught); show('fire', S.role === 'hunter'); if (s !== 'play') stopStick();
}
function item(a, b) { const li = document.createElement('li'), x = document.createElement('span'), y = document.createElement('span'); x.textContent = a; y.textContent = b; li.append(x, y); return li; }
function lobby() {
  const r = S.room, host = r.players.find(p => p.id === r.you)?.host, n = r.players.length;
  $('roomCode').textContent = r.code;
  $('people').replaceChildren(...r.players.map(p => item(p.name + (p.id === r.you ? ' (ти)' : ''), p.ai ? 'робот' : !p.on ? 'извън връзка' : p.host ? 'домакин' : '')));
  show('hostRow', host); show('start', host); $('start').disabled = n < 3; $('addAi').disabled = n >= 8; $('dropAi').disabled = !r.players.some(p => p.ai);
  $('lobbyNote').textContent = !host ? 'Домакинът ще започне играта.' : n < 3 ? 'Трябват поне 3 играчи. Можеш да добавиш роботи.' : '';
}
function intro(m) {
  Object.assign(S, { role: m.role, me: m.me, pick: -1, caught: false, dirs: [], prev: null, cur: null, tasks: null });
  blob = null; S.centered = false; tasks();
  $('introRound').textContent = `Рунд ${m.round} от ${m.rounds}`;
  $('introRole').textContent = m.role === 'hunter' ? 'Ти си ловецът' : 'Скрий се в тълпата';
  $('introText').textContent = m.role === 'hunter' ? 'Намери хората сред ботовете. Имаш 3 изстрела, а точният се връща.' : `Изпълни 3 тайни задачи, без да се издадеш. Ловец: ${m.hunter}.`;
  const l = m.learned; $('introLearned').textContent = l ? `Тълпата гледаше рунд ${l.round}. Научи ${count(l.dance, 'танц', 'танца')}, ${count(l.sit, 'сядане', 'сядания')} и ${count(l.wave, 'махане', 'махания')}.` : 'Тълпата още не ви познава. От следващия рунд ще ви копира.';
  go('intro');
}
const count = (n, one, many) => `${n} ${n === 1 ? one : many}`;
function tasks() {
  show('acts', S.role === 'hider' && !S.caught);
  $('tasks').replaceChildren(...(S.tasks || []).map(t => { const li = document.createElement('li'); li.className = t.done ? 'done' : ''; li.textContent = `${EMOTES[t.e]} до ${POIS.find(p => p.id === t.poi).name}`; return li; }));
}
function score(m) {
  const host = S.room?.players.find(p => p.id === S.room.you)?.host;
  $('scoreTitle').textContent = m.final ? `${m.rows[0].name} ${m.rows[0].name === 'Ти' ? 'печелиш' : 'печели'}!` : 'Резултат';
  $('rows').replaceChildren(...m.rows.map(r => {
    const li = document.createElement('li'), d = document.createElement('div'), n = document.createElement('span'), s = document.createElement('small'), b = document.createElement('b');
    n.textContent = r.name; s.textContent = (r.id === m.hunter ? 'ловец' : `${r.tasks ?? 0} от 3 задачи${r.caught ? ', хванат' : ', оцеля'}`) + `, +${r.gain}`; b.textContent = r.score; d.append(n, s); li.append(d, b); return li;
  }));
  $('next').textContent = m.final ? 'Край' : 'Следващ рунд'; show('next', host); $('scoreNote').textContent = host ? '' : 'Домакинът ще продължи.';
  show('again', !!replay); show('save', !!blob && !SOLO_ONLY); go('score');
}
let toastT; function toast(s) { $('toast').textContent = s; $('toast').classList.add('on'); clearTimeout(toastT); toastT = setTimeout(() => $('toast').classList.remove('on'), 1700); }
let ac; function beep(f, d, type) { if (!ac) return; const o = ac.createOscillator(), a = ac.createGain(); o.type = type; o.frequency.setValueAtTime(f, ac.currentTime); o.frequency.exponentialRampToValueAtTime(f * (f > 500 ? 1.5 : .5), ac.currentTime + d); a.gain.setValueAtTime(.12, ac.currentTime); a.gain.exponentialRampToValueAtTime(.001, ac.currentTime + d); o.connect(a).connect(ac.destination); o.start(); o.stop(ac.currentTime + d); }
addEventListener('pointerdown', () => { try { ac ??= new AudioContext(); ac.resume(); } catch {} }, { capture: true });

// --- управление ---
let vw, vh, scale = 1;
function size() { const d = Math.min(2, devicePixelRatio || 1); vw = innerWidth; vh = innerHeight; cv.width = vw * d; cv.height = vh * d; cv.dpr = d; scale = Math.max(Math.min(vw / W, vh / H), .55); }
addEventListener('resize', size); size();
const world = e => ({ x: (e.clientX - vw / 2) / scale + S.cam.x, y: (e.clientY - vh / 2) / scale + S.cam.y });
let drag = null, last = '0,0';
function move(x, y) { x = Math.round(x * 50) / 50; y = Math.round(y * 50) / 50; const k = x + ',' + y; if (k !== last) { last = k; send({ t: 'move', x, y }); } }
function stopStick() { drag = null; show('stick', false); if (last !== '0,0') move(0, 0); keys.clear(); }
const keys = new Set();
cv.addEventListener('pointerdown', e => {
  if (S.screen !== 'play' || drag) return;
  try { cv.setPointerCapture(e.pointerId); } catch {}
  drag = { id: e.pointerId, x: e.clientX, y: e.clientY, cx: S.cam.x, cy: S.cam.y, moved: false };
  if (S.role === 'hider' && !S.caught) { $('stick').style.left = e.clientX + 'px'; $('stick').style.top = e.clientY + 'px'; $('stick').firstElementChild.style.transform = ''; show('stick', true); }
});
cv.addEventListener('pointermove', e => {
  if (drag?.id !== e.pointerId) return;
  const dx = e.clientX - drag.x, dy = e.clientY - drag.y, l = Math.hypot(dx, dy);
  if (l > 10) drag.moved = true;
  if (S.role === 'hider' && !S.caught) { const k = Math.min(1, 40 / (l || 1)); $('stick').firstElementChild.style.transform = `translate(${dx * k}px,${dy * k}px)`; l > 10 ? move(dx / l, dy / l) : move(0, 0); }
  else if (drag.moved) { S.cam.x = drag.cx - dx / scale; S.cam.y = drag.cy - dy / scale; }
});
const up = e => {
  if (drag?.id !== e.pointerId) return;
  if (S.role === 'hunter' && !drag.moved && e.type === 'pointerup') tap(world(e));
  drag = null; show('stick', false); if (S.role === 'hider') move(0, 0);
};
cv.addEventListener('pointerup', up); cv.addEventListener('pointercancel', up);
function tap(p) {
  let best = -1, bd = Math.max(48, 30 / scale); const c = S.cur?.c || [];
  for (let i = 0; i < c.length / 3; i++) if (c[i * 3 + 2] < CAUGHT) { const d = Math.hypot(c[i * 3] - p.x, c[i * 3 + 1] - 28 - p.y); if (d < bd) { bd = d; best = i; } }
  if (best >= 0 && best === S.pick) return fire();
  S.pick = best; send({ t: 'aim', ...p });
}
const fire = () => { if (S.pick >= 0 && !(S.cur?.rl > 0)) { send({ t: 'shoot', i: S.pick }); S.pick = -1; $('fire').disabled = true; } };
$('fire').onclick = fire;
const emote = e => { if (S.role === 'hider' && !S.caught && S.screen === 'play') { move(0, 0); send({ t: 'emote', e }); } };
for (const b of $('acts').children) b.addEventListener('pointerdown', () => emote(+b.dataset.e));
const DIR = { KeyW: [0, -1], ArrowUp: [0, -1], KeyS: [0, 1], ArrowDown: [0, 1], KeyA: [-1, 0], ArrowLeft: [-1, 0], KeyD: [1, 0], ArrowRight: [1, 0] };
const steer = () => { let x = 0, y = 0; for (const k of keys) { x += DIR[k][0]; y += DIR[k][1]; } move(Math.sign(x), Math.sign(y)); };
addEventListener('keydown', e => {
  if (S.screen !== 'play' || e.repeat) return;
  if (DIR[e.code] && S.role === 'hider') { keys.add(e.code); steer(); e.preventDefault(); }
  if (/^(Digit|Numpad)[123]$/.test(e.code)) emote(+e.code.at(-1));
  if (e.code === 'Space' && S.role === 'hunter') { fire(); e.preventDefault(); }
});
addEventListener('keyup', e => { if (keys.delete(e.code)) steer(); });
addEventListener('blur', () => { if (keys.size) { keys.clear(); steer(); } });
setInterval(() => { if (S.screen === 'play' && S.role === 'hunter' && S.pick >= 0 && S.cur) send({ t: 'aim', x: S.cur.c[S.pick * 3], y: S.cur.c[S.pick * 3 + 1] - 28 }); }, 200);

// --- рисуване ---
function crowd(a, b, u, dirs) {
  const out = [];
  for (let i = 0; i < b.length; i += 3) {
    const dx = b[i] - a[i], dy = b[i + 1] - a[i + 1], k = i / 3;
    if (Math.abs(dx) > 1) dirs[k] = Math.sign(dx);
    out.push({ x: a[i] + dx * u, y: a[i + 1] + dy * u, e: b[i + 2], moving: !b[i + 2] && Math.hypot(dx, dy) > 1, dir: dirs[k] || 0, seed: k * .37 });
  }
  return out;
}
// Фон за началния екран: площадът живее и преди да започне играта.
const demo = new Game('', () => {}); for (let i = 0; i < 4; i++) demo.add('', true);
demo.order = demo.players.map(p => p.id); demo.startRound(); demo.phase = 'play'; demo.time = 1e9;
let demoPrev = demo.chars.flatMap(c => [c.x, c.y, c.e]), demoAt = 0; const demoDirs = [];
let then = performance.now();
function frame(now) {
  requestAnimationFrame(frame);
  const dt = Math.min(.25, (now - then) / 1000), t = now / 1000; then = now;
  if (S.mode === 'solo' && local) local.step(dt);
  if (replay?.on) drawClip(now);
  const d = cv.dpr; let people, idle = S.screen === 'home' || S.screen === 'lobby';
  if (idle) {
    demoAt += dt; if (demoAt > .1) { demoAt %= .1; demoPrev = demo.chars.flatMap(c => [c.x, c.y, c.e]); for (let i = 0; i < 2; i++) for (const c of demo.chars) { demo.think(c); if (c.e) { c.et -= .05; if (c.et <= 0) c.e = 0; } else { c.x += c.mx * 5.75; c.y += c.my * 5.75; } } }
    people = crowd(demoPrev, demo.chars.flatMap(c => [c.x, c.y, c.e]), demoAt / .1, demoDirs);
  } else if (S.cur) people = crowd(S.prev.c, S.cur.c, Math.min(1, (now - S.at) / 100), S.dirs);
  else return;
  const me = S.role === 'hider' && !idle ? people[S.me] : null;
  const z = idle ? Math.max(vw / W, vh / H) : scale, hw = vw / 2 / z, hh = vh / 2 / z, cam = S.cam;
  if (idle) { cam.x = W / 2; cam.y = H / 2; } else if (me) { const k = S.centered ? .15 : 1; cam.x += (me.x - cam.x) * k; cam.y += (me.y - cam.y) * k; S.centered = true; }
  cam.x = hw * 2 >= W ? W / 2 : Math.max(hw, Math.min(W - hw, cam.x)); cam.y = hh * 2 >= H ? H / 2 : Math.max(hh, Math.min(H - hh, cam.y));
  g.setTransform(d * z, 0, 0, d * z, d * (vw / 2 - cam.x * z), d * (vh / 2 - cam.y * z));
  scene(g, people, t);
  if (idle) return;
  if (me && !S.caught) {
    const y = me.y - 78 + Math.sin(t * 4) * 3; g.fillStyle = '#17205c'; g.beginPath(); g.moveTo(me.x - 11, y - 10); g.lineTo(me.x + 11, y - 10); g.lineTo(me.x, y + 5); g.fill();
    if (S.hold) { g.lineWidth = 7; g.strokeStyle = '#fff'; g.beginPath(); g.arc(me.x, me.y - 28, 44, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * S.hold); g.stroke(); }
    for (const k of S.tasks || []) if (!k.done) { const p = POIS.find(p => p.id === k.poi), m = 70 / z; label(g, EMOTES[k.e], Math.max(cam.x - hw + m, Math.min(cam.x + hw - m, p.x)), Math.max(cam.y - hh + 30 / z, Math.min(cam.y + hh - 30 / z, p.y - p.r - 62)), '#2f55e0'); }
  }
  const pick = S.pick >= 0 && people[S.pick];
  if (S.role === 'hunter') { if (pick) crosshair(g, pick.x, pick.y - 28, true); } else if (S.screen === 'play') crosshair(g, ...S.cur.a, false);
}
requestAnimationFrame(frame);

// --- клип 9:16 ---
function playReplay(m) {
  if (m) { replay = { ...m }; blob = null; }
  Object.assign(replay, { on: true, start: performance.now(), dirs: [], again: !m }); go('replay'); drawClip(replay.start);
  if (m && !SOLO_ONLY && clip.captureStream && globalThis.MediaRecorder) try {
    const type = ['video/mp4;codecs=avc1.42E01E', 'video/webm;codecs=vp9', 'video/webm'].find(t => MediaRecorder.isTypeSupported(t)), parts = [];
    const rec = new MediaRecorder(clip.captureStream(30), { mimeType: type, videoBitsPerSecond: 4e6 });
    rec.ondataavailable = e => e.data.size && parts.push(e.data);
    rec.onstop = () => { blob = new Blob(parts, { type: rec.mimeType }); show('save', true); };
    rec.start(); replay.rec = rec;
  } catch { /* без запис: повторението пак се вижда */ }
}
function drawClip(now) {
  const r = replay, s = (now - r.start) / 1000, f = Math.min(r.frames.length - 1, s * 10), k = Math.floor(f), a = r.frames[k], b = r.frames[Math.min(k + 1, r.frames.length - 1)];
  const reveal = f >= r.at - 1, people = crowd(a, b, f - k, r.dirs), me = people[r.focus];
  if (reveal) for (const i in r.who) { people[i].label = r.who[i]; people[i].tint = '#e8352e'; }
  const z = 1.05 + Math.min(1, s / 4) * .35, y = 520;
  cg.setTransform(z, 0, 0, z, 270 - me.x * z, y - me.y * z); scene(cg, people, now / 1000);
  cg.setTransform(1, 0, 0, 1, 0, 0); cg.fillStyle = '#17205c'; cg.fillRect(0, 0, 540, 150); cg.fillRect(0, 890, 540, 70);
  cg.fillStyle = '#fff'; cg.textAlign = 'center'; cg.textBaseline = 'middle';
  const end = { hit: `${r.hunter} хвана ${r.name}`, task: `${r.name} мина под носа на ${r.hunter}`, end: `${r.name} беше тук` }[r.k];
  fit(reveal ? end : 'Кой тук не е бот?', 78, 36); cg.font = '800 22px Unbounded, sans-serif'; cg.fillText('Copycat Crowd', 270, 926);
  if (s > r.frames.length / 10 + 1.9) { r.on = false; if (r.rec?.state === 'recording') r.rec.stop(); if (r.again) go('score'); }
}
function fit(s, y, px) { do cg.font = `800 ${px}px Unbounded, sans-serif`; while (cg.measureText(s).width > 500 && --px > 14); cg.fillText(s, 270, y); }

// --- бутони ---
$('joinForm').onsubmit = e => { e.preventDefault(); $('err').textContent = ''; if (SOLO_ONLY) return; const c = $('code').value.trim(); saveName(); connect(c || null); };
$('join').onclick = () => { $('err').textContent = ''; const c = $('code').value.trim(); if (c.length !== 4) { $('err').textContent = 'Кодът е от 4 букви.'; return; } saveName(); connect(c); };
const saveName = () => { try { localStorage.setItem('cc-name', $('name').value); } catch {} };
$('solo').onclick = () => { $('err').textContent = ''; solo(); };
$('addAi').onclick = () => send({ t: 'addAi' }); $('dropAi').onclick = () => send({ t: 'dropAi' }); $('start').onclick = () => send({ t: 'start' });
$('next').onclick = () => send({ t: 'next' }); $('again').onclick = () => playReplay();
$('invite').onclick = async () => {
  const url = `${location.origin}${location.pathname}?r=${S.room.code}`;
  try { if (navigator.share && matchMedia('(pointer:coarse)').matches) return await navigator.share({ title: 'Copycat Crowd', text: 'Ела да играем!', url }); await navigator.clipboard.writeText(url); $('lobbyNote').textContent = 'Линкът е копиран.'; }
  catch (e) { if (e.name !== 'AbortError') $('lobbyNote').textContent = url; }
};
$('save').onclick = async () => {
  const file = new File([blob], 'copycat-crowd.' + (blob.type.includes('mp4') ? 'mp4' : 'webm'), { type: blob.type.split(';')[0] });
  if (navigator.canShare?.({ files: [file] })) try { return await navigator.share({ files: [file] }); } catch (e) { if (e.name === 'AbortError') return; }
  const a = document.createElement('a'); a.href = URL.createObjectURL(file); a.download = file.name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000);
};
if (SOLO_ONLY) document.querySelector('.online').remove(), $('solo').className = 'main';
else {
  try { $('name').value = localStorage.getItem('cc-name') || ''; } catch {}
  const r = new URLSearchParams(location.search).get('r');
  if (r) { $('code').value = r.slice(0, 4).toUpperCase(); $('create').textContent = 'Влез в стаята'; if (store.get('cc-' + $('code').value)) connect($('code').value); }
}
