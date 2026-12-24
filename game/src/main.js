// Aurelia Vale — Open World Courier.
// A whole valley to cross on foot or by Sunbuggy: eight named landmarks, a road
// network with a gold route to your current task, a full map (TAB), a minimap,
// wandering villagers and sheep, collectible stars, and a six-task courier chain.
// Canvas 2D, no libraries, no network. Deterministic ?shot= poses for screenshots.
const cv = document.getElementById('game');
const ctx = cv.getContext('2d');
const statusEl = document.getElementById('status');
const W = 1280, H = 720;
const WORLD = { w: 3600, h: 2400 };
const params = new URLSearchParams(location.search);
const SHOT = params.get('shot') || '';
let seed = (parseInt(params.get('seed') || '7', 10) || 7) >>> 0;
function rnd() { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; }
function rr(a, b) { return a + rnd() * (b - a); }
function pick(arr) { return arr[Math.floor(rnd() * arr.length)]; }
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
const lerp = (a, b, t) => a + (b - a) * t;

// ---------- landmarks & road graph ----------
const LANDMARKS = [
  { id: 'harbor', name: 'Ember Harbor', x: 430, y: 1980, icon: '⚓', color: '#e07a4f' },
  { id: 'market', name: 'Lantern Market', x: 1250, y: 1650, icon: '🏮', color: '#e8b64c' },
  { id: 'windmill', name: 'Wheatwind Mill', x: 2050, y: 1850, icon: '🌾', color: '#d9a441' },
  { id: 'lighthouse', name: 'Gullspire Light', x: 320, y: 620, icon: '🗼', color: '#e4572e' },
  { id: 'falls', name: 'Mistveil Falls', x: 1450, y: 520, icon: '💧', color: '#4fa8c9' },
  { id: 'observatory', name: 'Starwatch Dome', x: 2750, y: 560, icon: '🔭', color: '#7b6fc9' },
  { id: 'grove', name: 'Oldroot Grove', x: 2450, y: 1250, icon: '🌳', color: '#4c9a5f' },
  { id: 'summit', name: 'Cinder Summit', x: 3250, y: 1750, icon: '⛰', color: '#b0552f' },
];
const lm = id => LANDMARKS.find(l => l.id === id);
// junction nodes so routes bend like real roads
const NODES = [...LANDMARKS,
  { id: 'j1', x: 850, y: 1900 }, { id: 'j2', x: 1650, y: 1750 }, { id: 'j3', x: 2600, y: 1950 },
  { id: 'j4', x: 700, y: 1150 }, { id: 'j5', x: 1600, y: 1150 }, { id: 'j6', x: 2500, y: 900 },
  { id: 'j7', x: 950, y: 700 }, { id: 'j8', x: 2050, y: 800 }, { id: 'j9', x: 3100, y: 1250 },
  { id: 'j10', x: 3050, y: 2050 },
];
const node = id => NODES.find(n => n.id === id);
const EDGES = [
  ['harbor', 'j1'], ['j1', 'market'], ['market', 'j2'], ['j2', 'windmill'], ['windmill', 'j3'],
  ['j3', 'j10'], ['j10', 'summit'], ['harbor', 'j4'], ['j4', 'lighthouse'], ['j4', 'j5'],
  ['market', 'j5'], ['j5', 'grove'], ['grove', 'j3'], ['grove', 'j9'], ['j9', 'summit'],
  ['j4', 'j7'], ['j7', 'falls'], ['falls', 'j8'], ['j8', 'observatory'], ['j8', 'j6'],
  ['j6', 'observatory'], ['j6', 'grove'], ['j5', 'j8'], ['lighthouse', 'j7'], ['j9', 'observatory'],
];
function routeTo(fromPos, targetId) {
  // Dijkstra from the nearest node to the target, prefixed by the player's position.
  let start = NODES[0], best = 1e18;
  for (const n of NODES) { const d = dist(fromPos, n); if (d < best) { best = d; start = n; } }
  const D = {}, prev = {}, seen = new Set();
  for (const n of NODES) D[n.id] = Infinity;
  D[start.id] = 0;
  while (true) {
    let u = null, du = Infinity;
    for (const n of NODES) if (!seen.has(n.id) && D[n.id] < du) { du = D[n.id]; u = n; }
    if (!u) break;
    seen.add(u.id);
    if (u.id === targetId) break;
    for (const [a, b] of EDGES) {
      const v = a === u.id ? b : b === u.id ? a : null;
      if (!v) continue;
      const nd = du + dist(node(a), node(b));
      if (nd < D[v]) { D[v] = nd; prev[v] = u.id; }
    }
  }
  const path = [];
  let cur = targetId;
  while (cur) { path.unshift(node(cur)); cur = prev[cur]; }
  return [{ x: fromPos.x, y: fromPos.y }, ...path];
}

// ---------- tasks ----------
const TASKS = [
  { to: 'market', verb: 'Deliver the spice parcel to', reward: 'Mira at the market pays you in thanks and star-bread.' },
  { to: 'lighthouse', verb: 'Carry lamp oil up to', reward: 'Keeper Odde lights Gullspire early tonight.' },
  { to: 'falls', verb: 'Fetch a vial of mist-water from', reward: 'The vial hums faintly. Somewhere, a kettle is pleased.' },
  { to: 'windmill', verb: 'Bring the miller his new sailcloth at', reward: 'The sails turn again over the wheat.' },
  { to: 'observatory', verb: 'Deliver the star charts to', reward: 'Astronomer Pell charts a comet with your name on it.' },
  { to: 'summit', verb: 'Plant the festival banner on', reward: 'The whole vale can see it. Festival day is saved!' },
];

// ---------- seeded decoration ----------
const trees = [], rocks = [], flowers = [], houses = [], fields = [], stars = [], npcs = [], sheep = [], clouds = [];
function scatter() {
  for (let i = 0; i < 520; i++) {
    const x = rr(60, WORLD.w - 60), y = rr(60, WORLD.h - 60);
    if (x < 300 && y > 350) continue;              // sea side
    if (LANDMARKS.some(l => Math.hypot(l.x - x, l.y - y) < 190)) continue;
    trees.push({ x, y, s: rr(0.7, 1.5), hue: pick(['#2e7d4f', '#3a9459', '#256b43', '#57a773', '#c96f3b']) });
  }
  for (let i = 0; i < 130; i++) rocks.push({ x: rr(80, WORLD.w - 80), y: rr(80, WORLD.h - 80), s: rr(6, 26), a: rr(0, 6.28) });
  for (let i = 0; i < 700; i++) flowers.push({ x: rr(40, WORLD.w - 40), y: rr(40, WORLD.h - 40), c: pick(['#f6d365', '#f78fb3', '#ffffff', '#c084fc', '#fb923c']) });
  for (let i = 0; i < 9; i++) fields.push({ x: rr(1500, 3200), y: rr(1350, 2250), w: rr(260, 520), h: rr(150, 300), c: pick(['#d9b45b', '#a8c256', '#8fbf6f', '#e3c878']) });
  const village = [[1120, 1520], [1380, 1520], [1120, 1800], [1400, 1790], [1250, 1440], [520, 1840], [350, 2100], [1980, 1700], [2150, 1980], [2380, 1120], [2560, 1400]];
  for (const [x, y] of village) houses.push({ x, y, w: rr(74, 104), h: rr(58, 80), roof: pick(['#b0552f', '#8c4a6b', '#4f6f8f', '#a03d2d']), wall: pick(['#f3e5cf', '#eed9b8', '#e8dcc8']) });
  const starSpots = [[700, 1500], [1050, 900], [1800, 1400], [2300, 1650], [2900, 1050], [600, 350], [1750, 350], [3050, 350], [3350, 900], [900, 2200], [2100, 2200], [1550, 2050]];
  for (const [x, y] of starSpots) stars.push({ x, y, got: false, ph: rr(0, 6.28) });
  const names = ['Mira', 'Odde', 'Pell', 'Sanna', 'Tomas', 'Wren', 'Bibi', 'Cas'];
  for (let i = 0; i < 14; i++) {
    const l = pick(LANDMARKS);
    npcs.push({ x: l.x + rr(-220, 220), y: l.y + rr(-180, 180), tx: 0, ty: 0, t: rr(0, 4), c: pick(['#e4572e', '#4f6f8f', '#7b6fc9', '#e8b64c', '#4c9a5f', '#c94f7c']), name: names[i % names.length], ph: rr(0, 6.28) });
  }
  for (let i = 0; i < 16; i++) sheep.push({ x: rr(1700, 3000), y: rr(1450, 2250), tx: 0, ty: 0, t: rr(0, 5), ph: rr(0, 6.28) });
  for (let i = 0; i < 22; i++) clouds.push({ x: rr(0, WORLD.w), y: rr(0, WORLD.h), s: rr(90, 240), v: rr(4, 12) });
}
scatter();

// ---------- state ----------
const S = {
  mode: 'title',            // title | play | map | pause | win
  t: 0, playTime: 0, taskIdx: 0, starsGot: 0, toast: '', toastT: 0, banner: '',
  player: { x: 520, y: 1920, dir: 0.6, walk: 0, moving: false },
  buggy: { x: 640, y: 1985, a: -0.35, speed: 0, occupied: false },
  cam: { x: 0, y: 0 }, particles: [], muted: false, finished: false,
  best: +(localStorage.getItem('aurelia-best') || 0),
};
const keys = {};
let audio = null;
function beep(f, d = 0.12, type = 'sine', g = 0.05) {
  if (S.muted) return;
  try {
    audio = audio || new (window.AudioContext || window.webkitAudioContext)();
    const o = audio.createOscillator(), gn = audio.createGain();
    o.type = type; o.frequency.value = f;
    gn.gain.setValueAtTime(g, audio.currentTime);
    gn.gain.exponentialRampToValueAtTime(0.0001, audio.currentTime + d);
    o.connect(gn).connect(audio.destination); o.start(); o.stop(audio.currentTime + d);
  } catch (e) { /* audio is optional */ }
}
function chime() { [660, 880, 1320].forEach((f, i) => setTimeout(() => beep(f, 0.22, 'triangle', 0.06), i * 90)); }
function toast(msg) { S.toast = msg; S.toastT = 4.2; statusEl.textContent = msg; }
function burst(x, y, color, n = 26) {
  for (let i = 0; i < n; i++) {
    const a = Math.random() * 6.28, v = 40 + Math.random() * 170;
    S.particles.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 60, life: 0.9, color, s: 2 + Math.random() * 4 });
  }
}
function currentTask() { return TASKS[S.taskIdx] || null; }
function focusPos() { return S.buggy.occupied ? S.buggy : S.player; }

// ---------- update ----------
function completeTask() {
  const task = currentTask();
  if (!task) return;
  const l = lm(task.to);
  burst(l.x, l.y - 40, '#ffd166', 40); burst(l.x, l.y - 40, l.color, 26);
  chime();
  toast('✓ ' + l.name + ' — ' + task.reward);
  S.taskIdx++;
  if (S.taskIdx >= TASKS.length) {
    S.finished = true; S.mode = 'win';
    if (!S.best || S.playTime < S.best) { S.best = Math.round(S.playTime); try { localStorage.setItem('aurelia-best', S.best); } catch (e) {} }
  }
}
function tryInteract() {
  const p = focusPos(), task = currentTask();
  if (task && dist(p, lm(task.to)) < 130) { completeTask(); return; }
  if (!S.buggy.occupied && dist(S.player, S.buggy) < 85) {
    S.buggy.occupied = true; beep(220, 0.15, 'square', 0.04); toast('You hop into the Sunbuggy. W drive · A/D steer · S brake · E get out.');
  } else if (S.buggy.occupied && Math.abs(S.buggy.speed) < 30) {
    S.buggy.occupied = false;
    S.player.x = S.buggy.x + Math.cos(S.buggy.a + 1.57) * 52;
    S.player.y = S.buggy.y + Math.sin(S.buggy.a + 1.57) * 52;
    toast('On foot again. The vale is yours to wander.');
  }
}
function update(dt) {
  S.t += dt;
  if (S.toastT > 0) S.toastT -= dt;
  for (const c of clouds) { c.x += c.v * dt; if (c.x - c.s > WORLD.w) c.x = -c.s; }
  for (const p of S.particles) { p.x += p.vx * dt; p.y += p.vy * dt; p.vy += 220 * dt; p.life -= dt; }
  S.particles = S.particles.filter(p => p.life > 0);
  for (const n of [...npcs, ...sheep]) {
    n.t -= dt;
    if (n.t <= 0) { n.t = 2 + Math.random() * 4; n.tx = clamp(n.x + (Math.random() - 0.5) * 320, 60, WORLD.w - 60); n.ty = clamp(n.y + (Math.random() - 0.5) * 260, 60, WORLD.h - 60); }
    const d = Math.hypot(n.tx - n.x, n.ty - n.y);
    if (d > 6) { n.x += (n.tx - n.x) / d * 34 * dt; n.y += (n.ty - n.y) / d * 34 * dt; }
  }
  if (S.mode !== 'play') return;
  S.playTime += dt;
  const p = S.player, b = S.buggy;
  if (b.occupied) {
    const accel = (keys.KeyW || keys.ArrowUp) ? 340 : 0;
    const brake = (keys.KeyS || keys.ArrowDown) ? 420 : 0;
    b.speed += accel * dt;
    if (brake) b.speed -= Math.sign(b.speed || 1) * brake * dt;
    b.speed -= b.speed * 0.55 * dt;
    b.speed = clamp(b.speed, -150, 520);
    const steer = ((keys.KeyA || keys.ArrowLeft) ? -1 : 0) + ((keys.KeyD || keys.ArrowRight) ? 1 : 0);
    if (Math.abs(b.speed) > 8) b.a += steer * 1.9 * dt * Math.sign(b.speed) * clamp(Math.abs(b.speed) / 220, 0.35, 1);
    b.x = clamp(b.x + Math.cos(b.a) * b.speed * dt, 50, WORLD.w - 50);
    b.y = clamp(b.y + Math.sin(b.a) * b.speed * dt, 50, WORLD.h - 50);
    p.x = b.x; p.y = b.y;
    if (Math.abs(b.speed) > 260 && Math.random() < 0.5)
      S.particles.push({ x: b.x - Math.cos(b.a) * 34, y: b.y - Math.sin(b.a) * 34, vx: -Math.cos(b.a) * 40, vy: -Math.sin(b.a) * 40, life: 0.5, color: '#e8dcc0', s: 5 });
  } else {
    let dx = ((keys.KeyD || keys.ArrowRight) ? 1 : 0) - ((keys.KeyA || keys.ArrowLeft) ? 1 : 0);
    let dy = ((keys.KeyS || keys.ArrowDown) ? 1 : 0) - ((keys.KeyW || keys.ArrowUp) ? 1 : 0);
    const run = keys.ShiftLeft || keys.ShiftRight;
    p.moving = !!(dx || dy);
    if (p.moving) {
      const m = Math.hypot(dx, dy), sp = run ? 330 : 215;
      p.x = clamp(p.x + dx / m * sp * dt, 40, WORLD.w - 40);
      p.y = clamp(p.y + dy / m * sp * dt, 40, WORLD.h - 40);
      p.dir = Math.atan2(dy, dx); p.walk += dt * (run ? 13 : 10);
    }
  }
  for (const s of stars) {
    if (!s.got && dist(focusPos(), s) < 46) {
      s.got = true; S.starsGot++; burst(s.x, s.y, '#ffd166', 18); beep(1180, 0.18, 'triangle', 0.06);
      toast('★ Star shard ' + S.starsGot + ' / ' + stars.length + ' — the vale glitters a little brighter.');
    }
  }
  const f = focusPos();
  S.cam.x = clamp(lerp(S.cam.x, f.x - W / 2, 1 - Math.pow(0.0015, dt)), 0, WORLD.w - W);
  S.cam.y = clamp(lerp(S.cam.y, f.y - H / 2, 1 - Math.pow(0.0015, dt)), 0, WORLD.h - H);
}

// ---------- drawing helpers ----------
function rr2(x, y, w, h, r) { ctx.beginPath(); ctx.roundRect(x, y, w, h, r); }
function text(str, x, y, size, color, align = 'center', weight = 700) {
  ctx.font = weight + ' ' + size + 'px system-ui, sans-serif';
  ctx.textAlign = align; ctx.textBaseline = 'middle';
  ctx.fillStyle = color; ctx.fillText(str, x, y);
}
function shadowText(str, x, y, size, color, align = 'center', weight = 700) {
  ctx.save(); ctx.shadowColor = 'rgba(0,0,0,.55)'; ctx.shadowBlur = 6; ctx.shadowOffsetY = 2;
  text(str, x, y, size, color, align, weight); ctx.restore();
}
function circle(x, y, r, fill) { ctx.beginPath(); ctx.arc(x, y, r, 0, 6.283); ctx.fillStyle = fill; ctx.fill(); }

function drawTerrain(cam) {
  const g = ctx.createLinearGradient(0, -cam.y, 0, WORLD.h - cam.y);
  g.addColorStop(0, '#7fb069'); g.addColorStop(0.45, '#8fbf6f'); g.addColorStop(1, '#a9c46b');
  ctx.fillStyle = g; ctx.fillRect(-cam.x, -cam.y, WORLD.w, WORLD.h);
  // sea on the west + sandy shore
  ctx.fillStyle = '#2e7fa8'; ctx.fillRect(-cam.x, -cam.y, 300, WORLD.h);
  ctx.fillStyle = '#3f97c4';
  for (let i = 0; i < 26; i++) {
    const y = ((i * 173 + S.t * 22) % WORLD.h) - cam.y;
    ctx.beginPath(); ctx.ellipse(70 + (i % 4) * 55 - cam.x, y, 44, 7, 0, 0, 6.283); ctx.fill();
  }
  ctx.fillStyle = '#ecd9a8';
  ctx.beginPath(); ctx.moveTo(300 - cam.x, -cam.y);
  for (let y = 0; y <= WORLD.h; y += 160) ctx.lineTo(300 + Math.sin(y * 0.004) * 46 - cam.x, y - cam.y);
  ctx.lineTo(430 - cam.x, WORLD.h - cam.y); ctx.lineTo(430 - cam.x, -cam.y); ctx.closePath();
  ctx.globalAlpha = 0.55; ctx.fill(); ctx.globalAlpha = 1;
  // river from the falls to the sea
  ctx.strokeStyle = '#4fa8c9'; ctx.lineWidth = 46; ctx.lineCap = 'round';
  ctx.beginPath(); ctx.moveTo(1450 - cam.x, 560 - cam.y);
  ctx.bezierCurveTo(1150 - cam.x, 820 - cam.y, 760 - cam.x, 900 - cam.y, 330 - cam.x, 1180 - cam.y); ctx.stroke();
  ctx.strokeStyle = 'rgba(255,255,255,.5)'; ctx.lineWidth = 7;
  ctx.beginPath(); ctx.moveTo(1450 - cam.x, 548 - cam.y);
  ctx.bezierCurveTo(1150 - cam.x, 808 - cam.y, 760 - cam.x, 888 - cam.y, 330 - cam.x, 1168 - cam.y); ctx.stroke();
  // lake by the grove
  ctx.fillStyle = '#57a7c9'; ctx.beginPath(); ctx.ellipse(2620 - cam.x, 1050 - cam.y, 210, 120, 0.3, 0, 6.283); ctx.fill();
  ctx.fillStyle = 'rgba(255,255,255,.35)'; ctx.beginPath(); ctx.ellipse(2560 - cam.x, 1010 - cam.y, 110, 42, 0.3, 0, 6.283); ctx.fill();
  // crop fields
  for (const f of fields) {
    if (f.x + f.w < cam.x || f.y + f.h < cam.y || f.x > cam.x + W || f.y > cam.y + H) continue;
    ctx.fillStyle = f.c; rr2(f.x - cam.x, f.y - cam.y, f.w, f.h, 18); ctx.fill();
    ctx.strokeStyle = 'rgba(120,90,30,.35)'; ctx.lineWidth = 3;
    for (let x = f.x + 26; x < f.x + f.w - 10; x += 34) { ctx.beginPath(); ctx.moveTo(x - cam.x, f.y + 12 - cam.y); ctx.lineTo(x - cam.x, f.y + f.h - 12 - cam.y); ctx.stroke(); }
  }
  // northern mountains
  for (let i = 0; i < 9; i++) {
    const x = 1250 + i * 265 - cam.x, y = 215 - cam.y, s = 190 + (i % 3) * 55;
    if (x < -260 || x > W + 260) continue;
    ctx.fillStyle = i % 2 ? '#7d8aa0' : '#8b99b3';
    ctx.beginPath(); ctx.moveTo(x - s, y + 130); ctx.lineTo(x, y - s * 0.72); ctx.lineTo(x + s, y + 130); ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.beginPath(); ctx.moveTo(x - s * 0.24, y - s * 0.72 + s * 0.34); ctx.lineTo(x, y - s * 0.72); ctx.lineTo(x + s * 0.24, y - s * 0.72 + s * 0.34);
    ctx.lineTo(x + s * 0.08, y - s * 0.72 + s * 0.27); ctx.lineTo(x - s * 0.05, y - s * 0.72 + s * 0.4); ctx.closePath(); ctx.fill();
  }
  // flowers
  for (const f of flowers) {
    if (f.x < cam.x - 10 || f.y < cam.y - 10 || f.x > cam.x + W + 10 || f.y > cam.y + H + 10) continue;
    circle(f.x - cam.x, f.y - cam.y, 3, f.c);
  }
}
function drawRoads(cam) {
  ctx.lineCap = 'round';
  for (const pass of [[54, '#cbb27f'], [44, '#e0c793']]) {
    ctx.strokeStyle = pass[1]; ctx.lineWidth = pass[0];
    for (const [a, b] of EDGES) {
      const A = node(a), B = node(b);
      ctx.beginPath(); ctx.moveTo(A.x - cam.x, A.y - cam.y); ctx.lineTo(B.x - cam.x, B.y - cam.y); ctx.stroke();
    }
  }
  ctx.strokeStyle = 'rgba(255,250,230,.75)'; ctx.lineWidth = 4; ctx.setLineDash([22, 26]);
  for (const [a, b] of EDGES) {
    const A = node(a), B = node(b);
    ctx.beginPath(); ctx.moveTo(A.x - cam.x, A.y - cam.y); ctx.lineTo(B.x - cam.x, B.y - cam.y); ctx.stroke();
  }
  ctx.setLineDash([]);
}
function drawRoute(cam, scale = 1, ox = 0, oy = 0) {
  const task = currentTask();
  if (!task) return;
  const pts = routeTo(focusPos(), task.to);
  ctx.save();
  ctx.strokeStyle = '#ffb703'; ctx.lineWidth = Math.max(3.2, 7 * scale); ctx.lineCap = 'round'; ctx.lineJoin = 'round';
  ctx.setLineDash([Math.max(9,16 * scale), Math.max(7,13 * scale)]); ctx.lineDashOffset = -S.t * 46 * scale;
  ctx.shadowColor = 'rgba(255,183,3,.8)'; ctx.shadowBlur = 9 * scale;
  ctx.beginPath();
  pts.forEach((p, i) => { const x = ox + (p.x - cam.x) * scale, y = oy + (p.y - cam.y) * scale; i ? ctx.lineTo(x, y) : ctx.moveTo(x, y); });
  ctx.stroke(); ctx.restore(); ctx.setLineDash([]);
  const l = lm(task.to), lx = ox + (l.x - cam.x) * scale, ly = oy + (l.y - cam.y) * scale;
  const pulse = 1 + Math.sin(S.t * 4) * 0.14;
  ctx.strokeStyle = '#ffb703'; ctx.lineWidth = 5 * scale;
  ctx.beginPath(); ctx.arc(lx, ly, 58 * scale * pulse, 0, 6.283); ctx.stroke();
  circle(lx, ly - 96 * scale, 24 * scale, '#ffb703');
  text('!', lx, ly - 95 * scale, 30 * scale, '#5b3a00');
}

// ---------- landmark & character art ----------
function drawHouse(h, cam) {
  const x = h.x - cam.x, y = h.y - cam.y;
  if (x < -140 || y < -140 || x > W + 140 || y > H + 140) return;
  ctx.fillStyle = 'rgba(0,0,0,.18)'; rr2(x - h.w / 2 + 7, y - h.h / 2 + 12, h.w, h.h, 8); ctx.fill();
  ctx.fillStyle = h.wall; rr2(x - h.w / 2, y - h.h / 2, h.w, h.h, 8); ctx.fill();
  ctx.fillStyle = h.roof;
  ctx.beginPath(); ctx.moveTo(x - h.w / 2 - 9, y - h.h / 2 + 4); ctx.lineTo(x, y - h.h / 2 - 34); ctx.lineTo(x + h.w / 2 + 9, y - h.h / 2 + 4); ctx.closePath(); ctx.fill();
  ctx.fillStyle = '#6b4a2f'; rr2(x - 11, y + h.h / 2 - 34, 22, 34, 5); ctx.fill();
  ctx.fillStyle = '#ffe9a8'; rr2(x - h.w / 2 + 13, y - 8, 17, 17, 3); ctx.fill(); rr2(x + h.w / 2 - 30, y - 8, 17, 17, 3); ctx.fill();
}
function drawTree(t, cam) {
  const x = t.x - cam.x, y = t.y - cam.y;
  if (x < -70 || y < -90 || x > W + 70 || y > H + 70) return;
  ctx.fillStyle = 'rgba(0,0,0,.16)'; ctx.beginPath(); ctx.ellipse(x + 6, y + 8, 26 * t.s, 10 * t.s, 0, 0, 6.283); ctx.fill();
  ctx.fillStyle = '#6b4a2f'; ctx.fillRect(x - 4 * t.s, y - 8 * t.s, 8 * t.s, 20 * t.s);
  circle(x, y - 30 * t.s, 27 * t.s, t.hue);
  circle(x - 19 * t.s, y - 14 * t.s, 19 * t.s, t.hue);
  circle(x + 19 * t.s, y - 14 * t.s, 19 * t.s, t.hue);
  circle(x - 8 * t.s, y - 40 * t.s, 11 * t.s, 'rgba(255,255,255,.20)');
}
function drawLandmark(l, cam) {
  const x = l.x - cam.x, y = l.y - cam.y;
  if (x < -320 || y < -360 || x > W + 320 || y > H + 320) return;
  ctx.save(); ctx.translate(x, y);
  ctx.fillStyle = 'rgba(0,0,0,.18)'; ctx.beginPath(); ctx.ellipse(8, 58, 92, 22, 0, 0, 6.283); ctx.fill();
  if (l.id === 'harbor') {
    ctx.fillStyle = '#8a6844'; ctx.fillRect(-130, 18, 190, 22);
    for (let i = 0; i < 6; i++) ctx.fillRect(-122 + i * 34, 38, 9, 30);
    // boat with a striped sail
    ctx.fillStyle = '#a03d2d'; ctx.beginPath(); ctx.moveTo(-118, 6); ctx.lineTo(-30, 6); ctx.lineTo(-48, 34); ctx.lineTo(-100, 34); ctx.closePath(); ctx.fill();
    ctx.strokeStyle = '#5b3a1e'; ctx.lineWidth = 6; ctx.beginPath(); ctx.moveTo(-74, 6); ctx.lineTo(-74, -96); ctx.stroke();
    ctx.fillStyle = '#fff6e0'; ctx.beginPath(); ctx.moveTo(-70, -92); ctx.lineTo(-70, -8); ctx.lineTo(-22, -8); ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#e4572e'; ctx.beginPath(); ctx.moveTo(-70, -92); ctx.lineTo(-70, -58); ctx.lineTo(-42, -58); ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#c98f4e'; for (let i = 0; i < 5; i++) ctx.fillRect(28 + (i % 3) * 34, 22 - Math.floor(i / 3) * 30, 30, 28);
    ctx.strokeStyle = '#8a6844'; ctx.lineWidth = 3; for (let i = 0; i < 5; i++) ctx.strokeRect(28 + (i % 3) * 34, 22 - Math.floor(i / 3) * 30, 30, 28);
  } else if (l.id === 'market') {
    const cols = ['#e4572e', '#e8b64c', '#4c9a5f', '#c94f7c', '#4f6f8f'];
    for (let i = 0; i < 5; i++) {
      const sx = -150 + i * 76, sy = (i % 2) * 56 - 30;
      ctx.fillStyle = '#f3e5cf'; ctx.fillRect(sx - 32, sy, 64, 46);
      ctx.fillStyle = cols[i];
      ctx.beginPath(); ctx.moveTo(sx - 40, sy + 2); ctx.lineTo(sx, sy - 34); ctx.lineTo(sx + 40, sy + 2); ctx.closePath(); ctx.fill();
      ctx.fillStyle = 'rgba(255,255,255,.55)';
      ctx.beginPath(); ctx.moveTo(sx - 14, sy - 22); ctx.lineTo(sx, sy - 34); ctx.lineTo(sx + 14, sy - 22); ctx.lineTo(sx + 8, sy + 2); ctx.lineTo(sx - 8, sy + 2); ctx.closePath(); ctx.fill();
      circle(sx - 16, sy + 26, 8, '#f6d365'); circle(sx + 2, sy + 30, 8, '#e4572e'); circle(sx + 18, sy + 25, 8, '#7fb069');
    }
    ctx.strokeStyle = 'rgba(60,40,20,.7)'; ctx.lineWidth = 3;
    ctx.beginPath(); ctx.moveTo(-170, -86); ctx.quadraticCurveTo(0, -46, 170, -86); ctx.stroke();
    for (let i = 0; i < 9; i++) {
      const t = i / 8, lx = -170 + t * 340, ly = -86 + Math.sin(t * Math.PI) * 34;
      circle(lx, ly + 13, 10, cols[i % 5]); circle(lx - 3, ly + 9, 4, 'rgba(255,255,255,.7)');
    }
  } else if (l.id === 'windmill') {
    ctx.fillStyle = '#e8dcc8'; ctx.beginPath(); ctx.moveTo(-42, 56); ctx.lineTo(-26, -78); ctx.lineTo(26, -78); ctx.lineTo(42, 56); ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#b0552f'; ctx.beginPath(); ctx.moveTo(-36, -74); ctx.lineTo(0, -116); ctx.lineTo(36, -74); ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#6b4a2f'; rr2(-13, 14, 26, 42, 6); ctx.fill();
    ctx.fillStyle = '#ffe9a8'; rr2(-10, -48, 20, 20, 4); ctx.fill();
    ctx.save(); ctx.translate(0, -88); ctx.rotate(S.t * 0.55);
    for (let i = 0; i < 4; i++) {
      ctx.rotate(Math.PI / 2);
      ctx.fillStyle = '#fff6e0'; ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(14, -18); ctx.lineTo(20, -108); ctx.lineTo(-4, -108); ctx.closePath(); ctx.fill();
      ctx.strokeStyle = '#8a6844'; ctx.lineWidth = 3; ctx.stroke();
    }
    ctx.restore(); circle(0, -88, 10, '#6b4a2f');
  } else if (l.id === 'lighthouse') {
    for (let i = 0; i < 5; i++) { ctx.fillStyle = i % 2 ? '#f6f1e7' : '#d64533'; const wTop = 34 - i * 3, wBot = 37 - i * 3; ctx.beginPath(); ctx.moveTo(-wBot, 56 - i * 34); ctx.lineTo(-wTop, 22 - i * 34); ctx.lineTo(wTop, 22 - i * 34); ctx.lineTo(wBot, 56 - i * 34); ctx.closePath(); ctx.fill(); }
    ctx.fillStyle = '#374151'; ctx.fillRect(-24, -128, 48, 16);
    circle(0, -140, 17, '#ffd166');
    ctx.fillStyle = '#374151'; ctx.beginPath(); ctx.moveTo(-28, -150); ctx.lineTo(0, -182); ctx.lineTo(28, -150); ctx.closePath(); ctx.fill();
    const beam = 0.55 + Math.sin(S.t * 0.8) * 0.45;
    ctx.save(); ctx.rotate(beam); const bg = ctx.createLinearGradient(0, 0, 340, 0);
    bg.addColorStop(0, 'rgba(255,209,102,.5)'); bg.addColorStop(1, 'rgba(255,209,102,0)');
    ctx.fillStyle = bg; ctx.beginPath(); ctx.moveTo(0, -140); ctx.lineTo(340, -196); ctx.lineTo(340, -84); ctx.closePath(); ctx.fill(); ctx.restore();
  } else if (l.id === 'falls') {
    ctx.fillStyle = '#8b99b3'; ctx.beginPath(); ctx.moveTo(-150, 60); ctx.lineTo(-110, -120); ctx.lineTo(-30, -160); ctx.lineTo(60, -130); ctx.lineTo(130, 60); ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#a7b6cc'; ctx.beginPath(); ctx.moveTo(-110, -120); ctx.lineTo(-30, -160); ctx.lineTo(10, -90); ctx.lineTo(-60, -60); ctx.closePath(); ctx.fill();
    const wg = ctx.createLinearGradient(0, -150, 0, 70);
    wg.addColorStop(0, '#bfe9ff'); wg.addColorStop(1, '#4fa8c9');
    ctx.fillStyle = wg; rr2(-34, -152, 68, 212, 26); ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,.85)'; ctx.lineWidth = 5;
    for (let i = 0; i < 4; i++) { const fx = -22 + i * 15, off = (S.t * 130 + i * 47) % 200; ctx.beginPath(); ctx.moveTo(fx, -150 + off); ctx.lineTo(fx, -118 + off); ctx.stroke(); }
    ctx.fillStyle = 'rgba(255,255,255,.75)';
    for (let i = 0; i < 7; i++) circle(-44 + i * 15, 62 + Math.sin(S.t * 3 + i) * 4, 13, 'rgba(255,255,255,.65)');
    ctx.fillStyle = '#57a7c9'; ctx.beginPath(); ctx.ellipse(0, 84, 120, 30, 0, 0, 6.283); ctx.fill();
  } else if (l.id === 'observatory') {
    ctx.fillStyle = '#e8e2f2'; rr2(-78, -20, 156, 76, 10); ctx.fill();
    ctx.fillStyle = '#7b6fc9'; ctx.beginPath(); ctx.arc(0, -20, 82, Math.PI, 0); ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#5d51a8'; ctx.fillRect(-13, -108, 26, 92);
    ctx.save(); ctx.translate(24, -66); ctx.rotate(-0.7);
    ctx.fillStyle = '#d9a441'; rr2(-12, -86, 24, 96, 8); ctx.fill();
    ctx.fillStyle = '#374151'; rr2(-15, -96, 30, 18, 5); ctx.fill(); ctx.restore();
    ctx.fillStyle = '#6b4a2f'; rr2(-14, 12, 28, 44, 6); ctx.fill();
    ctx.fillStyle = '#ffe9a8'; rr2(-58, 2, 20, 20, 4); ctx.fill(); rr2(38, 2, 20, 20, 4); ctx.fill();
    for (let i = 0; i < 8; i++) { const a = i * 0.9 + S.t * 0.4; circle(Math.cos(a) * 118, -70 + Math.sin(a) * 42, 3.5, '#fff3b0'); }
  } else if (l.id === 'grove') {
    ctx.fillStyle = '#5b3a1e'; ctx.beginPath(); ctx.moveTo(-26, 60); ctx.quadraticCurveTo(-14, -30, -34, -92); ctx.lineTo(28, -96); ctx.quadraticCurveTo(16, -20, 30, 60); ctx.closePath(); ctx.fill();
    ctx.strokeStyle = '#5b3a1e'; ctx.lineWidth = 17; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(-8, -70); ctx.lineTo(-104, -128); ctx.moveTo(6, -84); ctx.lineTo(96, -146); ctx.moveTo(0, -92); ctx.lineTo(8, -176); ctx.stroke();
    const blobs = [[0, -190, 86], [-104, -140, 62], [104, -152, 66], [-52, -104, 54], [58, -100, 56]];
    for (const [bx, by, br] of blobs) circle(bx, by, br, '#2e7d4f');
    for (const [bx, by, br] of blobs) circle(bx - br * 0.3, by - br * 0.35, br * 0.42, '#57a773');
    for (let i = 0; i < 12; i++) circle(-120 + (i * 53) % 240, -210 + (i * 37) % 130, 6, '#ffd166');
    ctx.fillStyle = '#374151'; circle(-12, -34, 7, '#1f2937'); circle(14, -34, 7, '#1f2937');
    ctx.strokeStyle = '#1f2937'; ctx.lineWidth = 4; ctx.beginPath(); ctx.arc(1, -14, 15, 0.25, Math.PI - 0.25); ctx.stroke();
  } else if (l.id === 'summit') {
    ctx.fillStyle = '#8a5a44'; ctx.beginPath(); ctx.moveTo(-170, 70); ctx.lineTo(-40, -150); ctx.lineTo(50, -96); ctx.lineTo(170, 70); ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#a06a4e'; ctx.beginPath(); ctx.moveTo(-40, -150); ctx.lineTo(50, -96); ctx.lineTo(90, 70); ctx.lineTo(-10, 70); ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#fff6e0'; ctx.beginPath(); ctx.moveTo(-40, -150); ctx.lineTo(-8, -108); ctx.lineTo(-34, -96); ctx.lineTo(-58, -112); ctx.closePath(); ctx.fill();
    ctx.strokeStyle = '#5b3a1e'; ctx.lineWidth = 7; ctx.beginPath(); ctx.moveTo(-38, -146); ctx.lineTo(-38, -228); ctx.stroke();
    const wave = Math.sin(S.t * 5) * 7;
    ctx.fillStyle = S.finished ? '#ffb703' : '#c94f7c';
    ctx.beginPath(); ctx.moveTo(-38, -228); ctx.quadraticCurveTo(14, -238 + wave, 62, -220 + wave); ctx.quadraticCurveTo(14, -206 + wave, -38, -196); ctx.closePath(); ctx.fill();
    text('★', 6, -216 + wave * 0.6, 26, '#ffffff');
    circle(70, 30, 20, '#6b7280'); circle(-96, 44, 15, '#6b7280'); circle(118, 52, 13, '#9ca3af');
  }
  ctx.restore();
  // name plate
  ctx.font = '700 21px system-ui, sans-serif';
  const tw = ctx.measureText(l.icon + ' ' + l.name).width + 30;
  ctx.fillStyle = 'rgba(16,37,31,.82)'; rr2(x - tw / 2, y + 72, tw, 36, 18); ctx.fill();
  ctx.strokeStyle = l.color; ctx.lineWidth = 2.5; rr2(x - tw / 2, y + 72, tw, 36, 18); ctx.stroke();
  text(l.icon + ' ' + l.name, x, y + 91, 21, '#fff8e7');
}
function drawPerson(x, y, color, dir, walk, scale = 1, hat = '#e8b64c') {
  ctx.save(); ctx.translate(x, y); ctx.scale(scale, scale);
  ctx.fillStyle = 'rgba(0,0,0,.22)'; ctx.beginPath(); ctx.ellipse(2, 22, 17, 6, 0, 0, 6.283); ctx.fill();
  const sw = Math.sin(walk) * 9;
  ctx.strokeStyle = '#374151'; ctx.lineWidth = 7; ctx.lineCap = 'round';
  ctx.beginPath(); ctx.moveTo(0, 4); ctx.lineTo(sw * Math.cos(dir), 20); ctx.moveTo(0, 4); ctx.lineTo(-sw * Math.cos(dir), 20); ctx.stroke();
  ctx.fillStyle = color; rr2(-12, -20, 24, 28, 9); ctx.fill();
  ctx.fillStyle = '#f2c79b'; circle(0, -30, 11, '#f2c79b');
  ctx.fillStyle = hat; ctx.beginPath(); ctx.ellipse(0, -38, 17, 6, 0, 0, 6.283); ctx.fill();
  ctx.beginPath(); ctx.arc(0, -38, 11, Math.PI, 0); ctx.closePath(); ctx.fill();
  ctx.restore();
}
function drawBuggy(cam) {
  const b = S.buggy, x = b.x - cam.x, y = b.y - cam.y;
  ctx.save(); ctx.translate(x, y); ctx.rotate(b.a);
  ctx.fillStyle = 'rgba(0,0,0,.25)'; rr2(-40, -20, 86, 46, 16); ctx.fill();
  ctx.fillStyle = '#1f2937';
  for (const [wx, wy] of [[-26, -24], [26, -24], [-26, 16], [26, 16]]) { rr2(wx - 11, wy, 22, 11, 5); ctx.fill(); }
  const body = ctx.createLinearGradient(-44, 0, 46, 0);
  body.addColorStop(0, '#e4572e'); body.addColorStop(0.6, '#f28c28'); body.addColorStop(1, '#ffb703');
  ctx.fillStyle = body; rr2(-46, -23, 92, 46, 18); ctx.fill();
  ctx.fillStyle = '#fff6e0'; rr2(28, -18, 15, 36, 7); ctx.fill();
  ctx.fillStyle = '#8ecae6'; rr2(-16, -17, 34, 34, 10); ctx.fill();
  ctx.fillStyle = 'rgba(255,255,255,.65)'; rr2(-12, -14, 12, 28, 6); ctx.fill();
  if (b.occupied) { circle(-2, 0, 10, '#f2c79b'); ctx.fillStyle = '#e8b64c'; ctx.beginPath(); ctx.ellipse(-2, -3, 13, 5, 0, 0, 6.283); ctx.fill(); }
  ctx.fillStyle = '#6b4a2f'; rr2(-44, -14, 16, 28, 4); ctx.fill();   // parcel crate
  ctx.strokeStyle = '#f6d365'; ctx.lineWidth = 3; ctx.beginPath(); ctx.moveTo(-44, 0); ctx.lineTo(-28, 0); ctx.stroke();
  circle(44, -14, 5, '#fff3b0'); circle(44, 14, 5, '#fff3b0');
  ctx.restore();
  if (!b.occupied && S.mode === 'play') {
    const bob = Math.sin(S.t * 3) * 4;
    ctx.fillStyle = 'rgba(16,37,31,.85)'; rr2(x - 62, y - 78 + bob, 124, 32, 16); ctx.fill();
    text('🚗 Sunbuggy', x, y - 61 + bob, 18, '#ffe9a8');
  }
}

// ---------- HUD, minimap, map ----------
function fmtTime(s) { const m = Math.floor(s / 60), ss = Math.floor(s % 60); return m + ':' + String(ss).padStart(2, '0'); }
function drawMinimap() {
  const mw = 252, mh = 168, mx = W - mw - 18, my = H - mh - 18, sc = mw / WORLD.w;
  ctx.save();
  ctx.fillStyle = 'rgba(16,37,31,.88)'; rr2(mx - 8, my - 34, mw + 16, mh + 42, 16); ctx.fill();
  ctx.strokeStyle = 'rgba(255,233,168,.5)'; ctx.lineWidth = 2; rr2(mx - 8, my - 34, mw + 16, mh + 42, 16); ctx.stroke();
  text('🗺 AURELIA VALE · TAB full map', mx + mw / 2, my - 16, 15, '#ffe9a8');
  ctx.beginPath(); rr2(mx, my, mw, mh, 10); ctx.clip();
  ctx.fillStyle = '#7fb069'; ctx.fillRect(mx, my, mw, mh);
  ctx.fillStyle = '#2e7fa8'; ctx.fillRect(mx, my, 300 * sc, mh);
  ctx.strokeStyle = '#e0c793'; ctx.lineWidth = 3;
  for (const [a, b] of EDGES) { const A = node(a), B = node(b); ctx.beginPath(); ctx.moveTo(mx + A.x * sc, my + A.y * sc); ctx.lineTo(mx + B.x * sc, my + B.y * sc); ctx.stroke(); }
  drawRoute({ x: 0, y: 0 }, sc, mx, my);
  for (const l of LANDMARKS) { circle(mx + l.x * sc, my + l.y * sc, 5, l.color); ctx.strokeStyle = '#fff'; ctx.lineWidth = 1.6; ctx.beginPath(); ctx.arc(mx + l.x * sc, my + l.y * sc, 5, 0, 6.283); ctx.stroke(); }
  const f = focusPos();
  circle(mx + f.x * sc, my + f.y * sc, 6, '#ffffff');
  circle(mx + f.x * sc, my + f.y * sc, 4, '#e4572e');
  if (!S.buggy.occupied) text('🚗', mx + S.buggy.x * sc, my + S.buggy.y * sc, 13, '#fff');
  ctx.restore();
}
function drawHUD() {
  const task = currentTask();
  // objective banner
  ctx.fillStyle = 'rgba(16,37,31,.88)'; rr2(18, 16, 640, 76, 16); ctx.fill();
  ctx.strokeStyle = '#ffb703'; ctx.lineWidth = 2.5; rr2(18, 16, 640, 76, 16); ctx.stroke();
  if (task) {
    const l = lm(task.to), d = Math.round(dist(focusPos(), l) / 10);
    text('📦 TASK ' + (S.taskIdx + 1) + ' / ' + TASKS.length, 40, 40, 16, '#ffb703', 'left');
    text(task.verb + ' ' + l.name, 40, 70, 23, '#fff8e7', 'left');
    text(d + ' m →', 636, 40, 20, '#ffe9a8', 'right');
  } else text('🎉 All tasks complete — the festival banner flies!', 40, 54, 23, '#fff8e7', 'left');
  // stats pill
  ctx.fillStyle = 'rgba(16,37,31,.85)'; rr2(W - 330, 16, 312, 52, 26); ctx.fill();
  text('★ ' + S.starsGot + '/' + stars.length + '    ⏱ ' + fmtTime(S.playTime) + (S.best ? '    🏆 ' + fmtTime(S.best) : ''), W - 174, 43, 21, '#ffe9a8');
  // compass
  const f = focusPos(), task2 = currentTask();
  if (task2) {
    const l = lm(task2.to), ang = Math.atan2(l.y - f.y, l.x - f.x);
    const dirs = ['E', 'SE', 'S', 'SW', 'W', 'NW', 'N', 'NE'];
    const label = dirs[Math.round(((ang + Math.PI * 2) % (Math.PI * 2)) / (Math.PI / 4)) % 8];
    ctx.fillStyle = 'rgba(16,37,31,.85)'; circle(70, 150, 42, 'rgba(16,37,31,.85)');
    ctx.strokeStyle = 'rgba(255,233,168,.6)'; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(70, 150, 42, 0, 6.283); ctx.stroke();
    text('N', 70, 120, 15, '#ffe9a8');
    ctx.save(); ctx.translate(70, 150); ctx.rotate(ang);
    ctx.fillStyle = '#ffb703'; ctx.beginPath(); ctx.moveTo(30, 0); ctx.lineTo(8, -9); ctx.lineTo(8, 9); ctx.closePath(); ctx.fill(); ctx.restore();
    text(label, 70, 182, 16, '#fff8e7');
  }
  // speed / mode
  if (S.buggy.occupied) {
    ctx.fillStyle = 'rgba(16,37,31,.85)'; rr2(18, H - 92, 220, 74, 16); ctx.fill();
    text('🚗 ' + Math.abs(Math.round(S.buggy.speed / 5)) + ' km/h', 128, H - 66, 30, '#ffe9a8');
    text('W drive · A/D steer · E exit', 128, H - 36, 15, '#d8e6d0');
  } else {
    ctx.fillStyle = 'rgba(16,37,31,.75)'; rr2(18, H - 62, 392, 44, 22); ctx.fill();
    text('WASD walk · Shift run · E interact · TAB map', 214, H - 39, 16, '#e8f0e0');
  }
  // interact prompt
  const p = focusPos();
  let prompt = '';
  if (task && dist(p, lm(task.to)) < 130) prompt = 'E — complete task at ' + lm(task.to).name;
  else if (!S.buggy.occupied && dist(S.player, S.buggy) < 85) prompt = 'E — drive the Sunbuggy';
  else if (S.buggy.occupied && Math.abs(S.buggy.speed) < 30) prompt = 'E — get out and walk';
  if (prompt && S.mode === 'play') {
    ctx.font = '700 21px system-ui, sans-serif';
    const tw = ctx.measureText(prompt).width + 44;
    ctx.fillStyle = '#ffb703'; rr2(W / 2 - tw / 2, H - 118, tw, 48, 24); ctx.fill();
    text(prompt, W / 2, H - 93, 21, '#4a2c00');
  }
  if (S.toastT > 0 && S.toast) {
    ctx.font = '600 20px system-ui, sans-serif';
    const tw = Math.min(980, ctx.measureText(S.toast).width + 48);
    ctx.globalAlpha = clamp(S.toastT, 0, 1);
    ctx.fillStyle = 'rgba(16,37,31,.92)'; rr2(W / 2 - tw / 2, 108, tw, 50, 25); ctx.fill();
    ctx.strokeStyle = 'rgba(255,183,3,.7)'; ctx.lineWidth = 2; rr2(W / 2 - tw / 2, 108, tw, 50, 25); ctx.stroke();
    text(S.toast, W / 2, 134, 20, '#fff8e7');
    ctx.globalAlpha = 1;
  }
}
function drawFullMap() {
  ctx.fillStyle = 'rgba(10,26,22,.94)'; ctx.fillRect(0, 0, W, H);
  shadowText('🗺  AURELIA VALE', W / 2, 44, 40, '#ffe9a8');
  const mh = 540, sc = mh / WORLD.h, mw = WORLD.w * sc, mx = (W - mw) / 2, my = 86;
  ctx.save(); ctx.beginPath(); rr2(mx, my, mw, mh, 18); ctx.clip();
  const g = ctx.createLinearGradient(0, my, 0, my + mh);
  g.addColorStop(0, '#7fb069'); g.addColorStop(1, '#a9c46b');
  ctx.fillStyle = g; ctx.fillRect(mx, my, mw, mh);
  ctx.fillStyle = '#2e7fa8'; ctx.fillRect(mx, my, 300 * sc, mh);
  ctx.fillStyle = '#57a7c9'; ctx.beginPath(); ctx.ellipse(mx + 2620 * sc, my + 1050 * sc, 210 * sc, 120 * sc, 0.3, 0, 6.283); ctx.fill();
  for (const f of fields) { ctx.fillStyle = f.c; ctx.fillRect(mx + f.x * sc, my + f.y * sc, f.w * sc, f.h * sc); }
  ctx.strokeStyle = '#e0c793'; ctx.lineWidth = 9; ctx.lineCap = 'round';
  for (const [a, b] of EDGES) { const A = node(a), B = node(b); ctx.beginPath(); ctx.moveTo(mx + A.x * sc, my + A.y * sc); ctx.lineTo(mx + B.x * sc, my + B.y * sc); ctx.stroke(); }
  drawRoute({ x: 0, y: 0 }, sc, mx, my);
  for (const s of stars) if (!s.got) text('★', mx + s.x * sc, my + s.y * sc, 17, '#ffb703');
  for (const l of LANDMARKS) {
    circle(mx + l.x * sc, my + l.y * sc, 15, l.color);
    ctx.strokeStyle = '#fff'; ctx.lineWidth = 3; ctx.beginPath(); ctx.arc(mx + l.x * sc, my + l.y * sc, 15, 0, 6.283); ctx.stroke();
    text(l.icon, mx + l.x * sc, my + l.y * sc + 1, 17, '#fff');
  }
  const f = focusPos();
  circle(mx + f.x * sc, my + f.y * sc, 11, '#fff'); circle(mx + f.x * sc, my + f.y * sc, 7, '#e4572e');
  if (!S.buggy.occupied) text('🚗', mx + S.buggy.x * sc, my + S.buggy.y * sc, 22, '#fff');
  ctx.restore();
  ctx.strokeStyle = '#ffb703'; ctx.lineWidth = 3; rr2(mx, my, mw, mh, 18); ctx.stroke();
  for (const l of LANDMARKS) {
    ctx.font = '700 19px system-ui, sans-serif';
    const tw = ctx.measureText(l.name).width + 22;
    const lx = clamp(mx + l.x * sc, mx + tw / 2, mx + mw - tw / 2), ly = my + l.y * sc + 34;
    ctx.fillStyle = 'rgba(16,37,31,.88)'; rr2(lx - tw / 2, ly - 15, tw, 30, 15); ctx.fill();
    text(l.name, lx, ly + 1, 19, '#fff8e7');
  }
  const task = currentTask();
  text(task ? 'Gold route → ' + lm(task.to).name + '  ·  ★ star shards  ·  TAB / Esc close map' : 'TAB / Esc close map', W / 2, H - 38, 21, '#d8e6d0');
}
function drawTitle() {
  const g = ctx.createLinearGradient(0, 0, 0, H);
  g.addColorStop(0, 'rgba(10,26,22,.18)'); g.addColorStop(0.62, 'rgba(10,26,22,.42)'); g.addColorStop(1, 'rgba(10,26,22,.86)');
  ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
  shadowText('AURELIA VALE', W / 2, 128, 92, '#fff3d6', 'center', 900);
  shadowText('— Open World Courier —', W / 2, 192, 34, '#ffb703');
  shadowText('Cross a whole valley on foot or by Sunbuggy. Follow the gold route,', W / 2, 252, 24, '#ffffff', 'center', 600);
  shadowText('finish 6 courier tasks at 8 landmarks, and gather the star shards.', W / 2, 286, 24, '#ffffff', 'center', 600);
  const rows = [
    ['🚶 WASD / arrows', 'walk the vale (Shift to run)'],
    ['🚗 E near Sunbuggy', 'drive it — W go, A/D steer, S brake'],
    ['🗺 TAB', 'full map with route & landmarks'],
    ['📦 E at the gold ring', 'complete the current task'],
  ];
  ctx.fillStyle = 'rgba(16,37,31,.88)'; rr2(W / 2 - 330, 322, 660, 196, 20); ctx.fill();
  ctx.strokeStyle = 'rgba(255,183,3,.65)'; ctx.lineWidth = 2; rr2(W / 2 - 330, 322, 660, 196, 20); ctx.stroke();
  rows.forEach((r, i) => {
    text(r[0], W / 2 - 300, 356 + i * 44, 22, '#ffe9a8', 'left');
    text(r[1], W / 2 - 40, 356 + i * 44, 22, '#e8f0e0', 'left', 600);
  });
  const pulse = 1 + Math.sin(S.t * 3.2) * 0.03;
  ctx.save(); ctx.translate(W / 2, 592); ctx.scale(pulse, pulse);
  ctx.fillStyle = '#ffb703'; rr2(-190, -34, 380, 68, 34); ctx.fill();
  text('▶  START DELIVERING', 0, 2, 28, '#4a2c00', 'center', 900);
  ctx.restore();
  text('Enter / click to start · P pause · M mute' + (S.best ? ' · best ' + fmtTime(S.best) : ''), W / 2, 668, 19, '#d8e6d0', 'center', 600);
}
function drawWin() {
  ctx.fillStyle = 'rgba(10,26,22,.72)'; ctx.fillRect(0, 0, W, H);
  shadowText('🎉 FESTIVAL DAY SAVED!', W / 2, 170, 64, '#ffd166', 'center', 900);
  shadowText('The banner flies over Cinder Summit and the whole vale cheers.', W / 2, 232, 26, '#ffffff', 'center', 600);
  ctx.fillStyle = 'rgba(16,37,31,.92)'; rr2(W / 2 - 300, 282, 600, 210, 22); ctx.fill();
  ctx.strokeStyle = '#ffb703'; ctx.lineWidth = 2.5; rr2(W / 2 - 300, 282, 600, 210, 22); ctx.stroke();
  text('📦 Tasks completed', W / 2 - 260, 332, 24, '#ffe9a8', 'left');
  text(TASKS.length + ' / ' + TASKS.length, W / 2 + 260, 332, 24, '#fff', 'right');
  text('★ Star shards', W / 2 - 260, 382, 24, '#ffe9a8', 'left');
  text(S.starsGot + ' / ' + stars.length, W / 2 + 260, 382, 24, '#fff', 'right');
  text('⏱ Your time', W / 2 - 260, 432, 24, '#ffe9a8', 'left');
  text(fmtTime(S.playTime), W / 2 + 260, 432, 24, '#fff', 'right');
  ctx.fillStyle = '#ffb703'; rr2(W / 2 - 170, 540, 340, 62, 31); ctx.fill();
  text('↻  PLAY AGAIN', W / 2, 572, 26, '#4a2c00', 'center', 900);
}
function drawPause() {
  ctx.fillStyle = 'rgba(10,26,22,.66)'; ctx.fillRect(0, 0, W, H);
  shadowText('⏸ PAUSED', W / 2, 280, 58, '#fff3d6', 'center', 900);
  shadowText('P / Esc resume · TAB map · M mute', W / 2, 350, 24, '#ffffff', 'center', 600);
}

// ---------- render ----------
function render() {
  const f = focusPos();
  if (S.mode === 'title') { S.cam.x = clamp(760 - W / 2 + Math.sin(S.t * 0.11) * 260, 0, WORLD.w - W); S.cam.y = clamp(1500 - H / 2 + Math.cos(S.t * 0.09) * 160, 0, WORLD.h - H); }
  const cam = S.cam;
  drawTerrain(cam);
  drawRoads(cam);
  drawRoute(cam);
  for (const h of houses) drawHouse(h, cam);
  const sortedTrees = trees.filter(t => t.x > cam.x - 80 && t.x < cam.x + W + 80 && t.y > cam.y - 110 && t.y < cam.y + H + 80).sort((a, b) => a.y - b.y);
  for (const t of sortedTrees) if (t.y < f.y) drawTree(t, cam);
  for (const r of rocks) {
    const x = r.x - cam.x, y = r.y - cam.y;
    if (x < -40 || y < -40 || x > W + 40 || y > H + 40) continue;
    ctx.fillStyle = '#9ca3af'; ctx.beginPath(); ctx.ellipse(x, y, r.s, r.s * 0.66, r.a, 0, 6.283); ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,.4)'; ctx.beginPath(); ctx.ellipse(x - r.s * 0.3, y - r.s * 0.25, r.s * 0.45, r.s * 0.28, r.a, 0, 6.283); ctx.fill();
  }
  for (const l of LANDMARKS) drawLandmark(l, cam);
  for (const s of stars) {
    if (s.got) continue;
    const x = s.x - cam.x, y = s.y - cam.y + Math.sin(S.t * 2.6 + s.ph) * 7;
    if (x < -40 || y < -40 || x > W + 40 || y > H + 40) continue;
    ctx.save(); ctx.shadowColor = '#ffb703'; ctx.shadowBlur = 18;
    text('★', x, y, 40, '#ffd166'); ctx.restore();
  }
  for (const sh of sheep) {
    const x = sh.x - cam.x, y = sh.y - cam.y;
    if (x < -50 || y < -50 || x > W + 50 || y > H + 50) continue;
    ctx.strokeStyle = '#4b5563'; ctx.lineWidth = 4; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(x - 11, y + 10); ctx.lineTo(x - 11, y + 20); ctx.moveTo(x + 10, y + 10); ctx.lineTo(x + 10, y + 20); ctx.stroke();
    ctx.fillStyle = '#ffffff'; ctx.beginPath(); ctx.ellipse(x, y, 21, 15, 0, 0, 6.283); ctx.fill();
    circle(x - 10, y - 8, 11, '#ffffff'); circle(x + 8, y - 9, 12, '#ffffff');
    circle(x + 21, y - 1, 8, '#4b5563'); circle(x + 24, y - 3, 2.2, '#ffffff');
  }
  for (const n of npcs) {
    const x = n.x - cam.x, y = n.y - cam.y;
    if (x < -60 || y < -80 || x > W + 60 || y > H + 60) continue;
    drawPerson(x, y, n.c, 0, S.t * 6 + n.ph, 0.92, '#f3e5cf');
  }
  drawBuggy(cam);
  if (!S.buggy.occupied) {
    drawPerson(S.player.x - cam.x, S.player.y - cam.y, '#1d7a6f', S.player.dir, S.player.moving ? S.player.walk : 0, 1.12);
    // parcel on the courier's back
    ctx.fillStyle = '#c98f4e'; rr2(S.player.x - cam.x - 11, S.player.y - cam.y - 16, 22, 18, 4); ctx.fill();
    ctx.strokeStyle = '#8a6844'; ctx.lineWidth = 2.5; ctx.beginPath();
    ctx.moveTo(S.player.x - cam.x - 11, S.player.y - cam.y - 7); ctx.lineTo(S.player.x - cam.x + 11, S.player.y - cam.y - 7); ctx.stroke();
  }
  for (const t of sortedTrees) if (t.y >= f.y) drawTree(t, cam);
  for (const p of S.particles) { ctx.globalAlpha = clamp(p.life, 0, 1); circle(p.x - cam.x, p.y - cam.y, p.s, p.color); }
  ctx.globalAlpha = 1;
  // drifting cloud shadows + soft vignette
  for (const c of clouds) {
    const x = c.x - cam.x, y = c.y - cam.y;
    if (x < -c.s || y < -c.s || x > W + c.s || y > H + c.s) continue;
    ctx.fillStyle = 'rgba(30,60,50,.13)';
    ctx.beginPath(); ctx.ellipse(x, y, c.s, c.s * 0.36, 0, 0, 6.283); ctx.fill();
    ctx.beginPath(); ctx.ellipse(x + c.s * 0.4, y - c.s * 0.14, c.s * 0.6, c.s * 0.3, 0, 0, 6.283); ctx.fill();
  }
  const vg = ctx.createRadialGradient(W / 2, H / 2, H * 0.55, W / 2, H / 2, H * 1.05);
  vg.addColorStop(0, 'rgba(0,0,0,0)'); vg.addColorStop(1, 'rgba(8,30,24,.34)');
  ctx.fillStyle = vg; ctx.fillRect(0, 0, W, H);

  if (S.mode === 'play' || S.mode === 'pause') { drawHUD(); drawMinimap(); }
  if (S.mode === 'map') drawFullMap();
  if (S.mode === 'title') drawTitle();
  if (S.mode === 'win') { drawHUD(); drawMinimap(); drawWin(); }
  if (S.mode === 'pause') drawPause();
}

// ---------- input & loop ----------
function startGame() {
  if (S.mode === 'win') location.reload();
  S.mode = 'play'; beep(660, 0.14, 'triangle', 0.05);
  toast('📦 First delivery: the spice parcel goes to Lantern Market. Follow the gold route!');
}
addEventListener('keydown', e => {
  if (['Tab', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(e.code)) e.preventDefault();
  if (e.repeat) { keys[e.code] = true; return; }
  keys[e.code] = true;
  if (e.code === 'KeyM') { S.muted = !S.muted; toast(S.muted ? '🔇 Sound off' : '🔊 Sound on'); }
  if (S.mode === 'title' && (e.code === 'Enter' || e.code === 'Space')) startGame();
  else if (S.mode === 'win' && (e.code === 'Enter' || e.code === 'Space')) location.reload();
  else if (e.code === 'Tab') { if (S.mode === 'play') S.mode = 'map'; else if (S.mode === 'map') S.mode = 'play'; }
  else if (e.code === 'Escape') { if (S.mode === 'map' || S.mode === 'pause') S.mode = 'play'; else if (S.mode === 'play') S.mode = 'pause'; }
  else if (e.code === 'KeyP') { if (S.mode === 'play') S.mode = 'pause'; else if (S.mode === 'pause') S.mode = 'play'; }
  else if (e.code === 'KeyE' && S.mode === 'play') tryInteract();
});
addEventListener('keyup', e => { keys[e.code] = false; });
cv.addEventListener('pointerdown', () => {
  if (S.mode === 'title') startGame();
  else if (S.mode === 'win') location.reload();
  else if (S.mode === 'play') tryInteract();
});
function resize() {
  const dpr = Math.min(devicePixelRatio || 1, 2);
  cv.width = innerWidth * dpr; cv.height = innerHeight * dpr;
  const sc = Math.min(cv.width / W, cv.height / H);
  ctx.setTransform(sc, 0, 0, sc, (cv.width - W * sc) / 2, (cv.height - H * sc) / 2);
}
addEventListener('resize', resize); resize();

// deterministic screenshot poses
if (SHOT) {
  S.t = 2.4;
  if (SHOT === 'cover') {
    S.mode = 'play'; S.player.x = 615; S.player.y = 1912; S.player.dir = 0.5;
    S.buggy.x = 735; S.buggy.y = 1978; S.buggy.a = -0.3;
    S.cam.x = clamp(700 - W / 2, 0, WORLD.w - W); S.cam.y = clamp(1905 - H / 2, 0, WORLD.h - H);
    S.playTime = 74; S.starsGot = 2; stars[9].got = true; stars[0].got = true;
    toast('📦 Spice parcel aboard — Lantern Market, here we come!');
  } else if (SHOT === 'map') {
    S.mode = 'map'; S.player.x = 900; S.player.y = 1885; S.taskIdx = 0; S.playTime = 132;
  } else if (SHOT === 'vehicle') {
    S.mode = 'play'; S.buggy.occupied = true;
    S.buggy.x = 1620; S.buggy.y = 1768; S.buggy.a = 0.06; S.buggy.speed = 430;
    S.player.x = S.buggy.x; S.player.y = S.buggy.y;
    S.cam.x = clamp(S.buggy.x - W / 2, 0, WORLD.w - W); S.cam.y = clamp(S.buggy.y - H / 2, 0, WORLD.h - H);
    S.playTime = 205; S.starsGot = 4;
    toast('🚗 Full speed past Wheatwind Mill — the vale flies by!');
  } else if (SHOT === 'title') {
    S.mode = 'title';
  }
  window.__shotReady = true;
}
window.__aurelia = S;   // tiny handle for automated playtests
let last = performance.now();
function frame(now) {
  const dt = Math.min(0.05, (now - last) / 1000); last = now;
  if (!SHOT || S.mode === 'play') update(dt);
  render();
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
