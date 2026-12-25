import http from 'node:http';
import { readFile } from 'node:fs/promises';
import { randomInt, randomUUID } from 'node:crypto';
import path from 'node:path';
import { WebSocketServer } from 'ws';
import { Game } from './public/game.js';

const ROOT = path.join(import.meta.dirname, 'public'), PORT = process.env.PORT || 3000;
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.woff2': 'font/woff2' };
const MAX_ROOMS = 200, ABC = 'ABCDEFGHJKMNPQRSTUVWXYZ';
const rooms = new Map();                   // code -> { game, seats: token -> {id, ws, left}, empty }

const server = http.createServer(async (req, res) => {
  try {
    const url = new URL(req.url, 'http://x').pathname;
    if (url === '/health') return res.end('ok');
    const file = path.join(ROOT, url === '/' ? 'index.html' : decodeURIComponent(url));
    if (!file.startsWith(ROOT + path.sep)) throw 0;
    const body = await readFile(file);
    res.writeHead(200, { 'content-type': TYPES[path.extname(file)] || 'application/octet-stream', 'cache-control': 'no-cache', 'x-content-type-options': 'nosniff' });
    res.end(body);
  } catch { res.writeHead(404); res.end('Not found'); }
});

const cleanName = n => String(n ?? '').replace(/[\p{C}<>]/gu, '').trim().slice(0, 14) || 'Гост';
function newRoom() {
  if (rooms.size >= MAX_ROOMS) return null;
  let code; do code = Array.from({ length: 4 }, () => ABC[randomInt(ABC.length)]).join(''); while (rooms.has(code));
  const room = { seats: new Map(), empty: 0 };
  room.game = new Game(code, (id, m) => { for (const s of room.seats.values()) if (s.id === id && s.ws?.readyState === 1) s.ws.send(JSON.stringify(m)); });
  rooms.set(code, room); return room;
}

const wss = new WebSocketServer({ server, path: '/ws', maxPayload: 1024 });
wss.on('connection', ws => {
  let room = null, seat = null, budget = 80;
  ws.alive = true; ws.on('pong', () => { ws.alive = true; });
  const refill = setInterval(() => { budget = 80; }, 1000);
  const fail = text => ws.send(JSON.stringify({ t: 'err', text }));
  ws.on('error', () => {});
  ws.on('message', raw => {
    if (--budget < 0) return;
    let m; try { m = JSON.parse(raw); } catch { return; }
    if (!m || typeof m !== 'object') return;
    if (seat) { if (seat.ws === ws) room.game.input(seat.id, m); return; }
    if (m.t !== 'join') return;
    const r = m.code ? rooms.get(String(m.code).toUpperCase()) : newRoom();
    if (!r) return fail(m.code ? 'Няма такава стая. Провери кода.' : 'Сървърът е пълен. Опитай след малко.');
    const back = r.seats.get(m.token);
    if (back && r.game.players.some(p => p.id === back.id)) {
      const old = back.ws; back.ws = ws; back.left = 0; room = r; seat = back;
      if (old && old !== ws) old.close();
      return r.game.setOnline(back.id, true);
    }
    if (r.game.phase !== 'lobby') return fail('Играта вече върви. Изчакай да свърши и влез отново.');
    if (r.game.players.length >= 8) return fail('Стаята е пълна (8 играчи).');
    const token = randomUUID();
    // Мястото се записва преди add(), за да стигне първото съобщение до новия играч.
    room = r; seat = { id: r.game.nextId, ws, left: 0 }; r.seats.set(token, seat);
    ws.send(JSON.stringify({ t: 'joined', token, code: r.game.code }));
    r.game.add(cleanName(m.name));
  });
  ws.on('close', () => { clearInterval(refill); if (seat && seat.ws === ws) { seat.ws = null; seat.left = Date.now(); room.game.setOnline(seat.id, false); } });
});

let last = performance.now();
setInterval(() => {
  const now = performance.now(), dt = (now - last) / 1000; last = now;
  for (const [code, r] of rooms) {
    r.game.step(dt);
    for (const [tok, s] of r.seats) if (!s.ws && r.game.phase === 'lobby' && Date.now() - s.left > 60_000) { r.game.remove(s.id); r.seats.delete(tok); }
    if ([...r.seats.values()].some(s => s.ws)) r.empty = 0;
    else if (!r.empty) r.empty = Date.now(); else if (Date.now() - r.empty > 120_000) rooms.delete(code);
  }
}, 50);
setInterval(() => { for (const ws of wss.clients) { if (!ws.alive) { ws.terminate(); continue; } ws.alive = false; ws.ping(); } }, 15_000);
server.listen(PORT, () => console.log(`Copycat Crowd: http://localhost:${PORT}`));
