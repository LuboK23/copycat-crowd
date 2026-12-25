// Правилата на играта. Един и същ код върви на сървъра и в браузъра (режим срещу компютъра).
export const W = 1600, H = 900, CROWD = 32, ROUND = 90, SHOTS = 3;
export const POIS = [
  { id: 'fountain', x: 800, y: 450, r: 78, name: 'фонтана' },
  { id: 'bench', x: 300, y: 690, r: 46, name: 'пейката' },
  { id: 'statue', x: 280, y: 230, r: 44, name: 'статуята' },
  { id: 'cart', x: 1310, y: 700, r: 50, name: 'сладоледа' },
  { id: 'tree', x: 1330, y: 220, r: 40, name: 'дървото' },
  { id: 'stage', x: 800, y: 130, r: 60, name: 'сцената' },
];
export const EMOTES = { 1: 'Танцувай', 2: 'Седни', 3: 'Помахай' };
export const NEAR = 75, HOLD = 2;          // разстояние до ръба на мястото; секунди за задача
export const CAUGHT = 8, FALLEN = 9;       // състояния на свалените фигури
const SPEED = 115, EMOTE_T = 2.6, DT = 0.05;
const AI_NAMES = ['Боби', 'Мими', 'Крум', 'Рая', 'Тошо', 'Вики', 'Жоро'];

const rnd = (a, b) => a + Math.random() * (b - a);
const pick = a => a[Math.floor(Math.random() * a.length)];
const shuffle = a => { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
export const nearPoi = (c, p) => Math.hypot(c.x - p.x, c.y - p.y) < p.r + NEAR;

export class Game {
  constructor(code, send) {
    this.code = code; this.send = send;    // send(playerId, message)
    this.players = []; this.phase = 'lobby'; this.round = 0; this.pool = []; this.learned = null;
    this.acc = 0; this.nextId = 1;
  }
  // --- играчи ---
  add(name, ai = false) {
    if (this.players.length >= 8 || this.phase !== 'lobby') return null;
    if (ai) name = AI_NAMES.find(n => !this.players.some(p => p.name === n)) || 'Робот';
    const p = { id: this.nextId++, name, ai, on: !ai, score: 0, gain: 0 };
    this.players.push(p); this.roster(); return p;
  }
  remove(id) { this.players = this.players.filter(p => p.id !== id); this.roster(); }
  get host() { return this.players.find(p => !p.ai && p.on) || null; }
  setOnline(id, on) {
    const p = this.players.find(q => q.id === id); if (!p) return;
    p.on = on;
    if (!on && p.char) { p.char.mx = p.char.my = 0; p.char.plan = null; }
    this.roster();
    if (on) this.resync(p);
  }
  tell(m) { for (const p of this.players) if (!p.ai && p.on) this.send(p.id, m); }
  roster() {
    const host = this.host?.id;
    const players = this.players.map(p => ({ id: p.id, name: p.name, ai: p.ai, on: p.on, score: p.score, host: p.id === host }));
    for (const p of this.players) if (!p.ai && p.on)
      this.send(p.id, { t: 'room', code: this.code, phase: this.phase, players, you: p.id });
  }
  resync(p) {
    if (this.phase === 'intro' || this.phase === 'play') { this.sendIntro(p); this.sendMe(p); if (this.phase === 'play') this.send(p.id, { t: 'go' }); }
    if (this.phase === 'score' || this.phase === 'replay') this.send(p.id, this.scoreMsg());
  }
  // --- вход от играч ---
  input(id, m) {
    const p = this.players.find(q => q.id === id); if (!p || !m) return;
    const isHost = this.host?.id === id;
    if (m.t === 'addAi' && isHost) this.add('', true);
    else if (m.t === 'dropAi' && isHost && this.phase === 'lobby') { const a = this.players.findLast(q => q.ai); if (a) this.remove(a.id); }
    else if (m.t === 'start' && isHost && this.phase === 'lobby' && this.players.length >= 3) this.begin();
    else if (m.t === 'next' && isHost && this.phase === 'score') this.advance();
    else if (this.phase === 'play') {
      const c = p.char;
      if (p === this.hunter) {
        if (m.t === 'aim' && Number.isFinite(m.x) && Number.isFinite(m.y)) this.aim = { x: clamp(m.x, 0, W), y: clamp(m.y, 0, H) };
        if (m.t === 'shoot' && Number.isInteger(m.i)) this.shoot(m.i);
      } else if (c && c.e < CAUGHT) {
        if (m.t === 'move' && Number.isFinite(m.x) && Number.isFinite(m.y)) {
          const l = Math.hypot(m.x, m.y); c.mx = l > .2 ? m.x / l : 0; c.my = l > .2 ? m.y / l : 0;
          if (l > .2) c.e = 0;
        }
        if (m.t === 'emote' && EMOTES[m.e]) this.emote(c, m.e);
      }
    }
  }
  // --- ход на играта ---
  begin() {
    // Домакинът не е пръв ловец: така първо вижда как изглежда криенето.
    const h = this.host, rest = shuffle(this.players.filter(p => p !== h));
    this.order = [rest[0], h, ...rest.slice(1)].map(p => p.id);
    this.round = 0; this.pool = []; this.learned = null;
    for (const p of this.players) p.score = 0;
    this.startRound();
  }
  startRound() {
    this.hunter = this.players.find(p => p.id === this.order[this.round]);
    this.hiders = this.players.filter(p => p !== this.hunter);
    this.chars = Array.from({ length: CROWD }, () => ({ x: rnd(60, W - 60), y: rnd(80, H - 50), mx: 0, my: 0, e: 0, et: 0, plan: null, seen: 0 }));
    const slots = shuffle([...this.chars.keys()]);
    this.players.forEach(p => { p.char = null; p.tasks = null; p.gain = 0; });
    this.hiders.forEach((p, i) => {
      p.idx = slots[i]; p.char = this.chars[p.idx]; p.char.owner = p; p.track = [];
      p.tasks = shuffle([...POIS]).slice(0, 3).map(q => ({ poi: q.id, e: 1 + Math.floor(Math.random() * 3), done: false }));
      p.hold = 0; p.wait = rnd(5, 14);
    });
    this.shots = SHOTS; this.cool = 0; this.aim = { x: W / 2, y: H / 2 };
    this.frames = []; this.tick = 0; this.end = 0; this.mark = null; this.aiShot = rnd(16, 24);
    this.hot = null; this.hotT = 0;
    this.phase = 'intro'; this.time = 6;
    for (const p of this.players) if (!p.ai && p.on) { this.sendIntro(p); this.sendMe(p); }
    this.roster(); this.snap();
  }
  sendIntro(p) {
    this.send(p.id, { t: 'intro', role: p === this.hunter ? 'hunter' : 'hider', hunter: this.hunter.name, round: this.round + 1, rounds: this.order.length,
      me: p.char ? p.idx : -1, learned: this.learned, secs: Math.ceil(this.time) });
  }
  sendMe(p) { this.send(p.id, { t: 'me', tasks: p.tasks, hold: p.hold ? Math.min(1, p.hold / HOLD) : 0, caught: p.char?.e === CAUGHT }); }
  // Стъпка по реално време; вътре върви с фиксиран такт от 20 Hz.
  step(dt) { this.acc = Math.min(this.acc + dt, 1); while (this.acc >= DT) { this.acc -= DT; this.fixed(); } }
  fixed() {
    if (this.phase === 'lobby' || this.phase === 'final') return;
    this.time -= DT;
    if (this.phase === 'intro' && this.time <= 0) { this.phase = 'play'; this.time = ROUND; this.tell({ t: 'go' }); }
    else if (this.phase === 'play') this.play();
    else if (this.phase === 'replay' && this.time <= 0) { this.phase = 'score'; this.time = 30; this.tell(this.scoreMsg()); }
    else if (this.phase === 'score' && this.time <= 0) this.advance();
  }
  play() {
    this.tick++; this.cool -= DT; this.hotT -= DT;
    for (const c of this.chars) {
      if (c.e >= CAUGHT) continue;
      const p = c.owner;
      if (!p) this.think(c); else if (p.ai || !p.on) this.thinkHider(p);
      if (c.copy) continue;                // позицията идва от записа
      if (c.e) { c.et -= DT; if (c.et <= 0) c.e = 0; }
      else { c.x += c.mx * SPEED * DT; c.y += c.my * SPEED * DT; }
      solid(c);
    }
    for (const p of this.hiders) this.checkTask(p);
    if (this.hunter.ai || !this.hunter.on) this.thinkHunter();
    if (this.tick % 2 === 0) {
      this.frames.push(this.chars.flatMap(c => [Math.round(c.x), Math.round(c.y), c.e]));
      for (const p of this.hiders) if (p.char.e < CAUGHT) p.track.push([p.char.x, p.char.y, p.char.e]);
      this.snap();
    }
    const alive = this.hiders.filter(p => p.char.e !== CAUGHT);
    if (!this.end && (!alive.length || this.shots <= 0 || this.time <= 0 || alive.every(p => p.tasks.every(t => t.done)))) this.end = 1.4;
    if (this.end) { this.end -= DT; if (this.end <= 0) this.finish(); }
  }
  snap() {
    const alive = this.hiders.filter(p => p.char.e !== CAUGHT).length;
    this.tell({ t: 's', c: this.chars.flatMap(c => [Math.round(c.x), Math.round(c.y), c.e]), a: [Math.round(this.aim.x), Math.round(this.aim.y)],
      tl: this.phase === 'play' ? Math.max(0, Math.ceil(this.time)) : ROUND, sh: this.shots, al: alive, n: this.hiders.length, rl: Math.max(0, Math.ceil(this.cool)) });
  }
  emote(c, e) { c.e = e; c.et = EMOTE_T; c.mx = c.my = 0; }
  checkTask(p) {
    const c = p.char; if (c.e >= CAUGHT || this.end) return;
    const t = c.e && p.tasks.find(t => !t.done && t.e === c.e && nearPoi(c, POIS.find(q => q.id === t.poi)));
    const was = p.hold; p.hold = t ? p.hold + DT : 0;
    if (t && p.hold >= HOLD) {
      t.done = true; p.hold = 0; p.gain += 100;
      if (this.mark?.k !== 'hit') this.mark = { k: 'task', i: p.idx, f: this.frames.length, name: p.name, task: t };
      this.tell({ t: 'ev', k: 'task' });
    }
    if (!p.ai && p.on && (was !== p.hold)) this.sendMe(p);
  }
  shoot(i) {
    const c = this.chars[i];
    if (!c || c.e >= CAUGHT || this.cool > 0 || this.shots <= 0 || this.end) return;
    this.cool = 1.2; c.copy = null; c.mx = c.my = 0;
    const p = c.owner;
    if (p) {                               // уцелен човек: изстрелът се връща
      c.e = CAUGHT; this.hunter.gain += 150;
      this.mark = { k: 'hit', i, f: this.frames.length, name: p.name };
      this.tell({ t: 'ev', k: 'hit', i, name: p.name }); if (!p.ai && p.on) this.sendMe(p);
    } else { c.e = FALLEN; this.shots--; this.cool = 4; this.tell({ t: 'ev', k: 'miss', i }); }
  }
  finish() {
    for (const p of this.hiders) if (p.char.e !== CAUGHT && p.tasks.some(t => t.done)) p.gain += 100;
    for (const p of this.players) p.score += p.gain;
    this.learn();
    const m = this.mark || { k: 'end', i: this.hiders[0].idx, f: this.frames.length, name: this.hiders[0].name };
    const from = Math.max(0, m.f - 45), frames = this.frames.slice(from, m.f + 14);
    const who = Object.fromEntries(this.hiders.map(p => [p.idx, p.name]));
    this.phase = 'replay'; this.time = frames.length / 10 + 2.2;
    this.tell({ t: 'replay', frames, who, focus: m.i, k: m.k, name: m.name, hunter: this.hunter.name, at: m.f - from });
    this.roster();
  }
  scoreMsg() {
    return { t: 'score', final: this.round + 1 >= this.order.length, hunter: this.hunter.id,
      rows: this.players.map(p => ({ id: p.id, name: p.name, score: p.score, gain: p.gain, tasks: p.tasks?.filter(t => t.done).length ?? null, caught: p.char?.e === CAUGHT }))
        .sort((a, b) => b.score - a.score) };
  }
  advance() {
    this.round++;
    if (this.round < this.order.length) return this.startRound();
    this.phase = 'lobby'; this.players = this.players.filter(p => p.ai || p.on);
    for (const p of this.players) p.score = 0;
    this.roster();
  }
  // --- тълпата се учи ---
  learn() {
    const fresh = [], n = { 1: 0, 2: 0, 3: 0 };
    for (const p of this.hiders) {
      const t = p.track;
      for (let i = 1; i < t.length; i++) if (t[i][2] && t[i][2] !== t[i - 1][2]) n[t[i][2]]++;
      for (let i = 0; i < t.length - 25;) {
        const len = Math.floor(rnd(50, 110)), seg = t.slice(i, i + len); i += len;
        let d = 0; for (let k = 1; k < seg.length; k++) d += Math.hypot(seg[k][0] - seg[k - 1][0], seg[k][1] - seg[k - 1][1]);
        const emotes = seg.some(f => f[2]);
        if (d > 60 || emotes) fresh.push({ f: seg, emotes });
      }
    }
    this.pool = [...fresh, ...shuffle(this.pool).slice(0, Math.ceil(fresh.length / 3))];
    this.learned = { round: this.round + 1, dance: n[1], sit: n[2], wave: n[3], moves: fresh.length };
  }
  think(c) {
    if (c.copy) {
      const f = c.copy.f, k = Math.floor(c.k), a = f[k], b = f[Math.min(k + 1, f.length - 1)], u = c.k - k;
      if (a) { c.x = a[0] + (b[0] - a[0]) * u + c.ox; c.y = a[1] + (b[1] - a[1]) * u + c.oy; c.e = a[2]; c.k += DT * 10; solid(c); return; }
      c.copy = null; c.e = 0; c.plan = [{ idle: rnd(.2, 1.5) }];
    }
    this.follow(c, () => this.botPlan(c));
  }
  botPlan(c) {
    if (this.pool.length && Math.random() < .75) {
      if (this.hotT <= 0) { this.hot = pick(this.pool.filter(s => s.emotes)) || null; this.hotT = 12; }
      const s = this.hot && Math.random() < .35 ? this.hot : pick(this.pool);
      c.ox = rnd(-45, 45); c.oy = rnd(-35, 35);
      return [...route(c, s.f[0][0] + c.ox, s.f[0][1] + c.oy), { copy: s }];
    }
    if (Math.random() < .55) {
      const q = around(pick(POIS));
      return [...route(c, q.x, q.y), Math.random() < .3 ? { emote: 1 + Math.floor(Math.random() * 3) } : { idle: rnd(.5, 3) }];
    }
    return [...route(c, rnd(60, W - 60), rnd(80, H - 50)), { idle: rnd(.3, 2.5) }];
  }
  follow(c, make) {
    if (c.e) return;
    if (!c.plan?.length) c.plan = make();
    const s = c.plan[0];
    if (s.idle !== undefined) { c.mx = c.my = 0; s.idle -= DT; if (s.idle <= 0) c.plan.shift(); }
    else if (s.emote) { this.emote(c, s.emote); c.plan.shift(); }
    else if (s.copy) { c.copy = s.copy; c.k = 0; c.plan = null; }
    else {
      s.t = (s.t ?? 16) - DT;
      const dx = s.x - c.x, dy = s.y - c.y, l = Math.hypot(dx, dy);
      if (l < 7 || s.t <= 0) { c.mx = c.my = 0; c.plan.shift(); } else { c.mx = dx / l; c.my = dy / l; }
    }
  }
  // --- компютърни играчи: ползват само това, което би видял и човек ---
  thinkHider(p) {
    const c = p.char; p.wait -= DT;
    this.follow(c, () => {
      const t = p.tasks.find(t => !t.done);
      if (t && p.wait <= 0) { p.wait = rnd(7, 16); const q = around(POIS.find(q => q.id === t.poi)); return [...route(c, q.x, q.y), { idle: rnd(.2, 1) }, { emote: t.e }]; }
      return [...route(c, rnd(60, W - 60), rnd(80, H - 50)), { idle: rnd(.3, 2) }];
    });
  }
  thinkHunter() {
    const live = this.chars.filter(c => c.e < CAUGHT);
    for (const c of live) { if (c.e && !c.was && POIS.some(q => nearPoi(c, q))) c.seen++; c.was = c.e; }
    if (!this.target || this.target.e >= CAUGHT || Math.random() < .008) this.target = pick(live);
    this.aiShot -= DT;
    if (this.aiShot <= 1.5 && !this.locked) {
      const w = live.map(c => 1 + 3 * c.seen); let r = Math.random() * w.reduce((a, b) => a + b, 0);
      this.target = live.find((c, i) => (r -= w[i]) <= 0) || live[0]; this.locked = true;
    }
    this.aim.x += (this.target.x - this.aim.x) * .12; this.aim.y += (this.target.y - this.aim.y) * .12;
    if (this.aiShot <= 0) { this.shoot(this.chars.indexOf(this.target)); this.aiShot = rnd(13, 22); this.locked = false; }
  }
}
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
function around(p) { const a = rnd(0, 7), d = p.r + rnd(26, 60); return { x: clamp(p.x + Math.cos(a) * d, 40, W - 40), y: clamp(p.y + Math.sin(a) * d, 60, H - 30) }; }
// Половината маршрути са „диагонал + права“, за да приличат на игра с клавиатура.
function route(c, x, y) {
  if (Math.random() < .5) return [{ x, y }];
  const dx = x - c.x, dy = y - c.y, m = Math.min(Math.abs(dx), Math.abs(dy));
  return [{ x: c.x + Math.sign(dx) * m, y: c.y + Math.sign(dy) * m }, { x, y }];
}
function solid(c) {
  for (const p of POIS) { const dx = c.x - p.x, dy = c.y - p.y, l = Math.hypot(dx, dy) || 1, r = p.r + 16; if (l < r) {
    c.x = p.x + dx / l * r; c.y = p.y + dy / l * r;
    if (!c.copy && !c.e) { const s = (c.mx * -dy + c.my * dx) >= 0 ? 1 : -1; c.x += -dy / l * s * 3; c.y += dx / l * s * 3; }   // плъзга се покрай предмета
  } }
  c.x = clamp(c.x, 24, W - 24); c.y = clamp(c.y, 50, H - 14);
}
