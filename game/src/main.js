// The Clockwork Conservatory — a three-lock escape room.
// One room, one frame: every clue is hidden in plain sight. Static, offline,
// keyboard + mouse. Canvas 1280x720, all art drawn in code.
const cv = document.getElementById('game');
const ctx = cv.getContext('2d');
const W = 1280, H = 720;
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const lerp = (a, b, t) => a + (b - a) * t;

const ITEMS = {
  brass:  { name: 'Brass Key',  color: '#e8b34b', icon: 'key' },
  crank:  { name: 'Crank',      color: '#c97b4a', icon: 'crank' },
  silver: { name: 'Silver Key', color: '#dfe6f2', icon: 'key' },
  gear:   { name: 'Star Gear',  color: '#7fd4c1', icon: 'gear' },
  golden: { name: 'Golden Key', color: '#ffd94d', icon: 'key' },
  lens:   { name: 'Moon Lens',  color: '#a8c8ff', icon: 'lens' },
};
const BOOK_ORDER = ['red', 'gold', 'teal', 'violet'];
const BOOK_COLORS = { red: '#d64550', gold: '#e8b34b', teal: '#2a9d8f', violet: '#7b5ea7' };
const TIME_CODE = '0742';   // the stopped clock: 7:42
const DIAL_CODE = [3, 1, 4]; // revealed by the aligned orrery

function freshState() {
  return {
    t: 0, started: performance.now(), elapsed: 0, ended: false, endTime: 0,
    inv: [], selected: null, panel: null, message: '', messageT: 0,
    flags: {}, locks: { padlock: false, keypad: false, dial: false },
    bookSeq: [], dial: [0, 0, 0], crankTurns: 0, hints: 0, hintTier: 0,
    mistakes: 0, muted: false, doorOpen: 0, heroX: 600, heroTarget: null,
    pending: null, facing: 1, walkPhase: 0, hover: null, shake: 0, sparkles: [],
  };
}
let S = freshState();

function has(id) { return S.inv.includes(id); }
function give(id) { if (!has(id)) { S.inv.push(id); burst(heroScreenX(), 520, ITEMS[id].color); } }
function locksOpen() { return Object.values(S.locks).filter(Boolean).length; }
function heroScreenX() { return S.heroX; }
function say(msg) { S.message = msg; S.messageT = 5; }
function burst(x, y, color) {
  for (let i = 0; i < 26; i++) S.sparkles.push({ x, y, vx: (Math.random() - .5) * 220, vy: -Math.random() * 190 - 30, life: 1, color });
}

// ---- sound: soft WebAudio blips, no assets ----
let AC = null;
function beep(freq, dur = 0.12, type = 'sine', gain = 0.05) {
  if (S.muted) return;
  try {
    AC = AC || new (window.AudioContext || window.webkitAudioContext)();
    const o = AC.createOscillator(), g = AC.createGain();
    o.type = type; o.frequency.value = freq;
    g.gain.setValueAtTime(gain, AC.currentTime);
    g.gain.exponentialRampToValueAtTime(0.0001, AC.currentTime + dur);
    o.connect(g).connect(AC.destination); o.start(); o.stop(AC.currentTime + dur);
  } catch (e) { /* audio is optional */ }
}
const sfx = {
  pick: () => { beep(880, .12); setTimeout(() => beep(1320, .16), 70); },
  unlock: () => { beep(520, .1, 'triangle', .07); setTimeout(() => beep(1040, .22, 'triangle', .07), 110); },
  bad: () => beep(160, .2, 'square', .035),
  click: () => beep(660, .05, 'triangle', .03),
  win: () => [523, 659, 784, 1046].forEach((f, i) => setTimeout(() => beep(f, .35, 'triangle', .06), i * 140)),
};

function objective() {
  if (S.ended) return 'You escaped the Clockwork Conservatory!';
  if (locksOpen() > 0) {
    const left = [];
    if (!S.locks.padlock) left.push('PADLOCK (Silver Key)');
    if (!S.locks.keypad) left.push('KEYPAD (the stopped-clock time)');
    if (!S.locks.dial) left.push(has('golden') ? 'DIAL (3-1-4)' : 'DIAL (needs Golden Key from the orrery)');
    return 'Objective: ' + locksOpen() + '/3 locks open — still shut: ' + left.join('  ·  ');
  }
  if (!has('brass') && !S.flags.drawer) return 'Objective: read the note, then search where thirsty roots hide brass.';
  if (!S.flags.drawer) return 'Objective: use the Brass Key on the desk drawer.';
  if (!has('silver') && !S.locks.padlock) return 'Objective: the clock stopped at 7:42 — open the safe under the desk.';
  if (!has('gear') && !S.flags.orreryDone) return 'Objective: press the coloured books in the banner order.';
  if (!has('golden')) return 'Objective: fit Crank + Star Gear to the orrery and turn it.';
  const left = [];
  if (!S.locks.padlock) left.push('PADLOCK (Silver Key)');
  if (!S.locks.keypad) left.push('KEYPAD (time code)');
  if (!S.locks.dial) left.push('DIAL (Golden Key, then 3-1-4)');
  return 'Objective: open the 3 door locks — ' + left.join('  ·  ');
}
const HINTS = [
  ['The pinned note mentions thirsty roots.', 'Click the big potted plant by the bookshelf.', 'The Brass Key is buried in the plant pot.'],
  ['A brass key fits a brass drawer lock.', 'Click the desk drawer.', 'Select the Brass Key (key 1), then click the drawer.'],
  ['The wall clock stopped at 7:42.', 'Four digits, with a leading zero.', 'Safe code: 0 7 4 2. The Silver Key is inside.'],
  ['The banner over the shelf shows four colours.', 'Red, gold, teal, violet — left to right in the banner.', 'Click the tall RED, GOLD, TEAL, VIOLET books in that order.'],
  ['The orrery is missing a crank and a gear.', 'You carry both — click the orrery.', 'Click the orrery, then press TURN THE CRANK three times.'],
  ['Three locks, three answers you already earned.', 'Silver Key → padlock. 0742 → keypad. Golden Key → dial cover.', 'Dial wheels: 3, then 1, then 4, then press OPEN.'],
];
function hintStage() {
  if (!has('brass') && !S.flags.drawer) return 0;
  if (!S.flags.drawer) return 1;
  if (!has('silver') && !S.locks.padlock) return 2;
  if (!has('gear') && !S.flags.orreryDone) return 3;
  if (!has('golden')) return 4;
  return 5;
}
function useHint() {
  const stage = hintStage();
  const tier = clamp(S.hintTier, 0, 2);
  say('Hint: ' + HINTS[stage][tier]);
  S.hints++; S.hintTier = Math.min(2, S.hintTier + 1); sfx.click();
}

// ---- hotspots: everything clickable in the room ----
const BOOK_X = { red: 78, gold: 142, teal: 206, violet: 262 };
const HOTSPOTS = [
  { id: 'note',    x: 318, y: 300, w: 62,  h: 84,  walk: 360, label: 'NOTE' },
  { id: 'plant',   x: 292, y: 448, w: 104, h: 150, walk: 370, label: 'PLANT' },
  { id: 'drawer',  x: 452, y: 500, w: 150, h: 62,  walk: 520, label: 'DRAWER' },
  { id: 'safe',    x: 618, y: 486, w: 104, h: 104, walk: 650, label: 'SAFE' },
  { id: 'clock',   x: 726, y: 150, w: 96,  h: 96,  walk: 760, label: 'CLOCK 7:42' },
  { id: 'orrery',  x: 742, y: 392, w: 196, h: 168, walk: 820, label: 'ORRERY' },
  { id: 'padlock', x: 1012, y: 300, w: 76, h: 96,  walk: 960, label: 'PADLOCK' },
  { id: 'doorkey', x: 1102, y: 288, w: 84, h: 118, walk: 1040, label: 'KEYPAD' },
  { id: 'dial',    x: 1046, y: 452, w: 96, h: 96,  walk: 1000, label: 'DIAL' },
  { id: 'door',    x: 986, y: 150, w: 232, h: 446, walk: 960, label: 'DOOR · 3 LOCKS' },
  ...BOOK_ORDER.map(c => ({ id: 'book-' + c, x: BOOK_X[c] - 24, y: 196, w: 52, h: 132, walk: 180, label: c.toUpperCase() + ' BOOK' })),
];
function hotspotAt(x, y) {
  // small locks first, the big door last
  const sorted = [...HOTSPOTS].sort((a, b) => (a.w * a.h) - (b.w * b.h));
  return sorted.find(h => x >= h.x && x <= h.x + h.w && y >= h.y && y <= h.y + h.h) || null;
}

function wrong(msg) { S.mistakes++; S.shake = 0.35; say(msg); sfx.bad(); }
function checkWin() {
  if (locksOpen() === 3 && !S.ended) {
    S.ended = true; S.endTime = S.elapsed; S.panel = null;
    say('All three locks open — the conservatory door swings wide!');
    sfx.win(); burst(1100, 360, '#ffd94d'); burst(1100, 260, '#7fd4c1');
  }
}
function score() {
  return Math.max(0, 1000 + locksOpen() * 150 - Math.floor(S.elapsed) * 2 - S.hints * 30 - S.mistakes * 25);
}

function interact(id) {
  if (S.ended && id !== 'door') return;
  S.hintTier = 0;
  if (id === 'note') {
    S.panel = { type: 'note' }; sfx.click();
  } else if (id === 'plant') {
    if (!has('brass') && !S.flags.drawer) {
      give('brass'); say('Buried in the thirsty roots: the BRASS KEY!'); sfx.pick();
    } else say('The fern rustles. Nothing else hides in the pot.');
  } else if (id === 'drawer') {
    if (S.flags.drawer) say('The drawer holds seed packets and string. The crank was the prize.');
    else if (has('brass')) {
      S.flags.drawer = true; give('crank');
      S.panel = { type: 'note2' }; say('Drawer open: you take the CRANK HANDLE.'); sfx.unlock();
    } else wrong('Locked. The drawer lock is brass — a brass key would fit.');
  } else if (id === 'safe') {
    if (S.flags.safe) say('The safe is empty now. The Silver Key was inside.');
    else { S.panel = { type: 'keypad', target: 'safe', entry: '' }; sfx.click(); }
  } else if (id === 'clock') {
    say('The clock stopped at exactly 7:42. Someone wanted that time remembered.');
    sfx.click();
  } else if (id.startsWith('book-')) {
    pressBook(id.slice(5));
  } else if (id === 'orrery') {
    S.panel = { type: 'orrery' }; sfx.click();
  } else if (id === 'padlock') {
    if (S.locks.padlock) say('Padlock open. One lock down.');
    else if (has('silver')) {
      S.locks.padlock = true; say('The Silver Key turns — PADLOCK OPEN! (' + locksOpen() + '/3)'); sfx.unlock(); checkWin();
    } else wrong('A heavy padlock. It wants a silver key.');
  } else if (id === 'doorkey') {
    if (S.locks.keypad) say('Keypad lock open. The little lamp is green.');
    else { S.panel = { type: 'keypad', target: 'door', entry: '' }; sfx.click(); }
  } else if (id === 'dial') {
    if (S.locks.dial) say('Dial lock open. The wheels rest at 3-1-4.');
    else if (!has('golden')) wrong('A golden cover guards the dial. It wants a golden key.');
    else { S.panel = { type: 'dial' }; sfx.click(); }
  } else if (id === 'door') {
    if (S.ended) say('Fresh night air. You are free!');
    else say('Three locks guard this door: PADLOCK, KEYPAD and DIAL. ' + locksOpen() + ' of 3 open.');
  }
  S.selected = null;
}
function pressBook(color) {
  if (S.flags.books) { say('The secret panel is already open.'); return; }
  const expect = BOOK_ORDER[S.bookSeq.length];
  if (color === expect) {
    S.bookSeq.push(color); beep(500 + S.bookSeq.length * 140, .14, 'triangle', .06);
    if (S.bookSeq.length === 4) {
      S.flags.books = true; give('gear'); give('lens');
      say('Click! A secret panel opens: STAR GEAR and MOON LENS!'); sfx.unlock();
    } else say('The ' + color + ' book sinks in… ' + S.bookSeq.length + ' of 4.');
  } else {
    S.bookSeq = []; wrong('Clunk. The books spring back. The banner order matters.');
  }
}
function submitKeypad() {
  const p = S.panel; if (!p || p.type !== 'keypad') return;
  if (p.entry === TIME_CODE) {
    if (p.target === 'safe') {
      S.flags.safe = true; give('silver'); S.panel = null;
      say('Safe open: the SILVER KEY!'); sfx.unlock();
    } else {
      S.locks.keypad = true; S.panel = null;
      say('Keypad accepts 0742 — KEYPAD LOCK OPEN! (' + locksOpen() + '/3)'); sfx.unlock(); checkWin();
    }
  } else {
    p.entry = ''; wrong('Wrong code. A time in this room is the clue…');
  }
}
function turnCrank() {
  if (!has('crank') || !has('gear')) { wrong('The orrery needs a Crank and a Star Gear fitted first.'); return; }
  if (S.flags.orreryDone) { say('The planets already align: 3 · 1 · 4.'); return; }
  S.crankTurns++; beep(300 + S.crankTurns * 120, .2, 'triangle', .06);
  if (S.crankTurns >= 3) {
    S.flags.orreryDone = true; give('golden');
    say('Planets align — 3 · 1 · 4 — and a GOLDEN KEY drops from the orrery!'); sfx.unlock();
  } else say('The planets swing closer… turn ' + S.crankTurns + ' of 3.');
}
function submitDial() {
  if (S.dial.join('') === DIAL_CODE.join('')) {
    S.locks.dial = true; S.panel = null;
    say('3-1-4… DIAL LOCK OPEN! (' + locksOpen() + '/3)'); sfx.unlock(); checkWin();
  } else wrong('The dial refuses. The orrery showed the numbers.');
}

// ---- drawing helpers ----
let buttons = [];
function rr(x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath();
}
function fillRR(x, y, w, h, r, color) { rr(x, y, w, h, r); ctx.fillStyle = color; ctx.fill(); }
function text(str, x, y, size, color, align = 'center', weight = 'bold') {
  ctx.font = weight + ' ' + size + 'px Georgia, serif';
  ctx.textAlign = align; ctx.textBaseline = 'middle'; ctx.fillStyle = color;
  ctx.fillText(str, x, y);
}
function labelPill(str, x, y, color = '#ffe9b0') {
  ctx.font = 'bold 15px Georgia, serif';
  const w = ctx.measureText(str).width + 20;
  fillRR(x - w / 2, y - 13, w, 26, 13, 'rgba(10,14,38,0.82)');
  ctx.strokeStyle = 'rgba(255,233,176,0.55)'; ctx.lineWidth = 1.5; rr(x - w / 2, y - 13, w, 26, 13); ctx.stroke();
  text(str, x, y + 1, 15, color);
}
function button(x, y, w, h, str, fn, opts = {}) {
  const hover = S.mouse && S.mouse.x >= x && S.mouse.x <= x + w && S.mouse.y >= y && S.mouse.y <= y + h;
  fillRR(x, y, w, h, 12, opts.color || (hover ? '#3d5a80' : '#27355e'));
  ctx.strokeStyle = opts.stroke || '#ffe9b0'; ctx.lineWidth = 2; rr(x, y, w, h, 12); ctx.stroke();
  text(str, x + w / 2, y + h / 2 + 1, opts.size || 19, opts.fg || '#fff7dd');
  buttons.push({ x, y, w, h, fn });
}
function drawKeyIcon(x, y, s, color) {
  ctx.strokeStyle = color; ctx.lineWidth = 5 * s; ctx.lineCap = 'round';
  ctx.beginPath(); ctx.arc(x - 10 * s, y, 9 * s, 0, Math.PI * 2); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(x - 2 * s, y); ctx.lineTo(x + 20 * s, y);
  ctx.moveTo(x + 12 * s, y); ctx.lineTo(x + 12 * s, y + 9 * s);
  ctx.moveTo(x + 20 * s, y); ctx.lineTo(x + 20 * s, y + 11 * s); ctx.stroke();
}
function drawItemIcon(id, x, y, s = 1) {
  const it = ITEMS[id];
  if (it.icon === 'key') drawKeyIcon(x, y, s, it.color);
  else if (it.icon === 'gear') {
    ctx.fillStyle = it.color;
    for (let i = 0; i < 8; i++) {
      const a = i * Math.PI / 4 + S.t * 0.4;
      ctx.save(); ctx.translate(x, y); ctx.rotate(a); ctx.fillRect(10 * s, -4 * s, 9 * s, 8 * s); ctx.restore();
    }
    ctx.beginPath(); ctx.arc(x, y, 14 * s, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#1b2447'; ctx.beginPath(); ctx.arc(x, y, 6 * s, 0, Math.PI * 2); ctx.fill();
  } else if (it.icon === 'crank') {
    ctx.strokeStyle = it.color; ctx.lineWidth = 6 * s; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(x - 16 * s, y + 12 * s); ctx.lineTo(x - 16 * s, y - 8 * s);
    ctx.lineTo(x + 8 * s, y - 8 * s); ctx.lineTo(x + 8 * s, y + 6 * s); ctx.stroke();
    fillRR(x + 2 * s, y + 2 * s, 22 * s, 11 * s, 5 * s, '#8a4b2a');
  } else { // lens
    ctx.strokeStyle = it.color; ctx.lineWidth = 4 * s;
    ctx.beginPath(); ctx.arc(x - 4 * s, y - 4 * s, 14 * s, 0, Math.PI * 2); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(x + 6 * s, y + 6 * s); ctx.lineTo(x + 18 * s, y + 18 * s); ctx.stroke();
    ctx.fillStyle = 'rgba(168,200,255,0.35)';
    ctx.beginPath(); ctx.arc(x - 4 * s, y - 4 * s, 12 * s, 0, Math.PI * 2); ctx.fill();
  }
}

// ---- the room ----
function drawRoom() {
  // wall
  const wall = ctx.createLinearGradient(0, 100, 0, 640);
  wall.addColorStop(0, '#2c3a63'); wall.addColorStop(0.6, '#22304f'); wall.addColorStop(1, '#182440');
  ctx.fillStyle = wall; ctx.fillRect(0, 100, W, 532);
  // wallpaper diamonds
  ctx.fillStyle = 'rgba(255,233,176,0.05)';
  for (let x = 30; x < W; x += 64) for (let y = 140; y < 600; y += 64) {
    ctx.beginPath(); ctx.moveTo(x, y - 9); ctx.lineTo(x + 9, y); ctx.lineTo(x, y + 9); ctx.lineTo(x - 9, y); ctx.fill();
  }
  // floorboards
  const fl = ctx.createLinearGradient(0, 560, 0, 632);
  fl.addColorStop(0, '#6b4630'); fl.addColorStop(1, '#4a2f20');
  ctx.fillStyle = fl; ctx.fillRect(0, 560, W, 72);
  ctx.strokeStyle = 'rgba(0,0,0,0.35)'; ctx.lineWidth = 2;
  for (let x = -80; x < W + 80; x += 92) { ctx.beginPath(); ctx.moveTo(x, 560); ctx.lineTo(x - 34, 632); ctx.stroke(); }
  ctx.beginPath(); ctx.moveTo(0, 560); ctx.lineTo(W, 560); ctx.stroke();
  // rug with the book-order colours woven in
  fillRR(330, 572, 560, 52, 24, '#5b2a4a');
  ctx.strokeStyle = '#e8b34b'; ctx.lineWidth = 3; rr(342, 580, 536, 36, 18); ctx.stroke();
  BOOK_ORDER.forEach((c, i) => { ctx.fillStyle = BOOK_COLORS[c]; ctx.beginPath(); ctx.arc(520 + i * 62, 598, 13, 0, Math.PI * 2); ctx.fill(); });
  drawWindow(); drawBookshelf(); drawDesk(); drawClock(); drawOrreryTable(); drawDoor(); drawPlant(); drawNote();
  // hanging plants
  for (const hx of [356, 700, 940]) {
    ctx.strokeStyle = '#3f7d4e'; ctx.lineWidth = 3;
    ctx.beginPath(); ctx.moveTo(hx, 104); ctx.lineTo(hx, 138); ctx.stroke();
    fillRR(hx - 24, 136, 48, 26, 8, '#a85b3a');
    for (let i = 0; i < 9; i++) {
      const a = (i / 9) * Math.PI + Math.sin(S.t * 1.3 + i + hx) * 0.08;
      ctx.strokeStyle = i % 2 ? '#4caf6d' : '#35784a'; ctx.lineWidth = 4; ctx.lineCap = 'round';
      ctx.beginPath(); ctx.moveTo(hx, 140);
      ctx.quadraticCurveTo(hx + Math.cos(a) * 34, 140 + Math.sin(a) * 26, hx + Math.cos(a) * 44, 168 + Math.sin(a) * 34); ctx.stroke();
    }
  }
  // fireflies
  for (let i = 0; i < 22; i++) {
    const fx = (i * 173 + Math.sin(S.t * 0.7 + i * 2.1) * 36 + W) % W;
    const fy = 180 + ((i * 97) % 380) + Math.cos(S.t * 0.9 + i) * 18;
    const a = 0.35 + 0.35 * Math.sin(S.t * 2.4 + i * 1.7);
    ctx.fillStyle = 'rgba(255,230,140,' + a.toFixed(2) + ')';
    ctx.beginPath(); ctx.arc(fx, fy, 3, 0, Math.PI * 2); ctx.fill();
  }
}
function drawWindow() {
  // arched window, moon, stars, telescope silhouette
  ctx.save();
  ctx.beginPath();
  ctx.moveTo(404, 470); ctx.lineTo(404, 240); ctx.arc(540, 240, 136, Math.PI, 0); ctx.lineTo(676, 470); ctx.closePath();
  const sky = ctx.createLinearGradient(0, 104, 0, 470);
  sky.addColorStop(0, '#101c44'); sky.addColorStop(1, '#2a4a7a');
  ctx.fillStyle = sky; ctx.fill(); ctx.clip();
  for (let i = 0; i < 60; i++) {
    const sx = 410 + ((i * 137) % 260), sy = 120 + ((i * 89) % 330);
    ctx.fillStyle = 'rgba(255,255,255,' + (0.4 + 0.6 * Math.abs(Math.sin(S.t + i))).toFixed(2) + ')';
    ctx.fillRect(sx, sy, 2.4, 2.4);
  }
  ctx.fillStyle = '#f7ead0'; ctx.beginPath(); ctx.arc(596, 196, 38, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#e3d3ae'; ctx.beginPath(); ctx.arc(582, 184, 8, 0, Math.PI * 2); ctx.arc(610, 210, 6, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = 'rgba(16,28,68,0.55)';
  ctx.beginPath(); ctx.ellipse(480, 440, 190, 60, 0, Math.PI, 0); ctx.fill();
  ctx.restore();
  ctx.strokeStyle = '#8a6a3f'; ctx.lineWidth = 10;
  ctx.beginPath(); ctx.moveTo(404, 470); ctx.lineTo(404, 240); ctx.arc(540, 240, 136, Math.PI, 0); ctx.lineTo(676, 470); ctx.stroke();
  ctx.lineWidth = 6;
  ctx.beginPath(); ctx.moveTo(540, 108); ctx.lineTo(540, 470); ctx.moveTo(406, 320); ctx.lineTo(674, 320); ctx.stroke();
  labelPill('MOON WINDOW', 540, 492);
}
function drawBookshelf() {
  fillRR(36, 176, 272, 380, 10, '#4a2f20');
  fillRR(48, 188, 248, 356, 8, '#5d3b27');
  // banner: the book order, in plain sight
  fillRR(52, 128, 240, 44, 10, '#f3e2b8');
  text('BOOK ORDER', 172, 142, 15, '#5b2a4a');
  BOOK_ORDER.forEach((c, i) => {
    ctx.fillStyle = BOOK_COLORS[c];
    ctx.beginPath(); ctx.arc(112 + i * 40, 160, 11, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = '#5b2a4a'; ctx.lineWidth = 2; ctx.stroke();
  });
  const palette = ['#8a4b6d', '#3d5a80', '#6d8a4b', '#a85b3a', '#546e7a', '#7b5ea7', '#b08968', '#43615a'];
  for (let shelf = 0; shelf < 3; shelf++) {
    const yBase = 330 + shelf * 108;
    let x = 58;
    for (let i = 0; x < 272; i++) {
      const bw = 16 + ((i * 7 + shelf * 3) % 12), bh = 74 + ((i * 11) % 26);
      if (shelf === 0) break; // top shelf holds the four tall clue books
      fillRR(x, yBase - bh, bw, bh, 3, palette[(i + shelf * 3) % palette.length]);
      ctx.fillStyle = 'rgba(255,233,176,0.7)'; ctx.fillRect(x + 3, yBase - bh + 10, bw - 6, 3);
      x += bw + 4;
    }
    fillRR(48, yBase, 248, 12, 4, '#3c2618');
  }
  // the four tall clue books
  BOOK_ORDER.forEach((c, i) => {
    const x = BOOK_X[c], pressed = S.bookSeq.includes(c) || S.flags.books;
    const dy = pressed ? 14 : 0;
    fillRR(x - 24, 196 + dy, 50, 134 - dy, 6, BOOK_COLORS[c]);
    ctx.strokeStyle = pressed ? '#8dff9a' : '#ffe9b0'; ctx.lineWidth = pressed ? 4 : 2.5;
    rr(x - 24, 196 + dy, 50, 134 - dy, 6); ctx.stroke();
    ctx.fillStyle = 'rgba(255,247,221,0.92)';
    ctx.fillRect(x - 16, 214 + dy, 34, 5); ctx.fillRect(x - 16, 300, 34, 5);
    text(c[0].toUpperCase(), x + 1, 262 + dy / 2, 30, '#fff7dd');
    if (S.hover === 'book-' + c) labelPill(c.toUpperCase() + ' BOOK', x, 182);
  });
  if (S.flags.books) { // secret panel glow
    fillRR(96, 352, 150, 76, 8, 'rgba(127,212,193,0.22)');
    ctx.strokeStyle = '#7fd4c1'; ctx.lineWidth = 3; rr(96, 352, 150, 76, 8); ctx.stroke();
    text('SECRET PANEL', 171, 390, 16, '#bff5e8');
  }
  labelPill('BOOKS', 172, 578);
}
function drawDesk() {
  // desk, warm lamp, drawer, safe
  const glow = ctx.createRadialGradient(470, 420, 10, 470, 420, 190);
  glow.addColorStop(0, 'rgba(255,190,90,' + (0.34 + Math.sin(S.t * 7) * 0.03).toFixed(2) + ')');
  glow.addColorStop(1, 'rgba(255,190,90,0)');
  ctx.fillStyle = glow; ctx.fillRect(270, 230, 400, 380);
  fillRR(400, 470, 330, 26, 8, '#6b4630');
  fillRR(416, 496, 26, 104, 6, '#4a2f20'); fillRR(688, 496, 26, 104, 6, '#4a2f20');
  // drawer
  fillRR(452, 500, 150, 62, 8, S.flags.drawer ? '#7d5638' : '#5d3b27');
  ctx.strokeStyle = '#e8b34b'; ctx.lineWidth = 3; rr(452, 500, 150, 62, 8); ctx.stroke();
  ctx.fillStyle = '#e8b34b'; ctx.beginPath(); ctx.arc(527, 531, 10, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#4a2f20'; ctx.beginPath(); ctx.arc(527, 528, 4, 0, Math.PI * 2); ctx.fill();
  labelPill(S.flags.drawer ? 'DRAWER OPEN' : 'DRAWER · BRASS LOCK', 527, 584);
  // papers, ink, teapot on desk
  fillRR(520, 446, 92, 26, 4, '#f3e2b8');
  ctx.strokeStyle = '#8a7a5a'; ctx.lineWidth = 2;
  for (let i = 0; i < 3; i++) { ctx.beginPath(); ctx.moveTo(532, 454 + i * 7); ctx.lineTo(598, 454 + i * 7); ctx.stroke(); }
  fillRR(640, 438, 34, 32, 8, '#2a9d8f'); text('TEA', 657, 455, 13, '#eafff8');
  // lamp
  ctx.strokeStyle = '#2f2a26'; ctx.lineWidth = 7; ctx.lineCap = 'round';
  ctx.beginPath(); ctx.moveTo(452, 470); ctx.lineTo(452, 412); ctx.lineTo(478, 392); ctx.stroke();
  ctx.fillStyle = '#e8b34b';
  ctx.beginPath(); ctx.moveTo(452, 372); ctx.lineTo(504, 372); ctx.lineTo(518, 410); ctx.lineTo(438, 410); ctx.closePath(); ctx.fill();
  ctx.fillStyle = '#fff3c4'; ctx.beginPath(); ctx.arc(478, 406, 13, 0, Math.PI * 2); ctx.fill();
  // safe with its own keypad
  fillRR(618, 486, 104, 104, 12, '#33415e');
  ctx.strokeStyle = S.flags.safe ? '#8dff9a' : '#93a7c9'; ctx.lineWidth = 4; rr(618, 486, 104, 104, 12); ctx.stroke();
  ctx.strokeStyle = '#c9d6ee'; ctx.lineWidth = 5;
  ctx.beginPath(); ctx.arc(652, 538, 24, 0, Math.PI * 2); ctx.stroke();
  for (let i = 0; i < 4; i++) {
    const a = i * Math.PI / 2 + 0.4;
    ctx.beginPath(); ctx.moveTo(652, 538); ctx.lineTo(652 + Math.cos(a) * 24, 538 + Math.sin(a) * 24); ctx.stroke();
  }
  fillRR(690, 506, 22, 64, 5, '#141c33');
  for (let r = 0; r < 4; r++) for (let c = 0; c < 2; c++) {
    ctx.fillStyle = '#ffe9b0'; ctx.beginPath(); ctx.arc(696 + c * 10, 516 + r * 15, 3, 0, Math.PI * 2); ctx.fill();
  }
  labelPill(S.flags.safe ? 'SAFE OPEN' : 'SAFE · KEYPAD', 670, 612);
}
function drawClock() {
  ctx.fillStyle = '#f3e2b8'; ctx.beginPath(); ctx.arc(774, 198, 52, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = '#8a6a3f'; ctx.lineWidth = 8; ctx.stroke();
  for (let i = 0; i < 12; i++) {
    const a = i * Math.PI / 6;
    ctx.strokeStyle = '#5b4632'; ctx.lineWidth = i % 3 === 0 ? 5 : 2.5;
    ctx.beginPath();
    ctx.moveTo(774 + Math.sin(a) * 40, 198 - Math.cos(a) * 40);
    ctx.lineTo(774 + Math.sin(a) * 47, 198 - Math.cos(a) * 47); ctx.stroke();
  }
  const ha = ((7 + 42 / 60) / 12) * Math.PI * 2, ma = (42 / 60) * Math.PI * 2;
  ctx.strokeStyle = '#33241a'; ctx.lineCap = 'round';
  ctx.lineWidth = 8; ctx.beginPath(); ctx.moveTo(774, 198);
  ctx.lineTo(774 + Math.sin(ha) * 28, 198 - Math.cos(ha) * 28); ctx.stroke();
  ctx.lineWidth = 5; ctx.beginPath(); ctx.moveTo(774, 198);
  ctx.lineTo(774 + Math.sin(ma) * 40, 198 - Math.cos(ma) * 40); ctx.stroke();
  ctx.fillStyle = '#d64550'; ctx.beginPath(); ctx.arc(774, 198, 6, 0, Math.PI * 2); ctx.fill();
  labelPill('CLOCK STOPPED 7:42', 774, 272);
}
function drawOrreryTable() {
  fillRR(742, 512, 210, 22, 8, '#6b4630');
  fillRR(758, 534, 24, 66, 6, '#4a2f20'); fillRR(912, 534, 24, 66, 6, '#4a2f20');
  const cx = 847, cy = 452;
  ctx.strokeStyle = 'rgba(201,214,238,0.75)'; ctx.lineWidth = 2.5;
  [34, 58, 84].forEach(r => { ctx.beginPath(); ctx.ellipse(cx, cy, r, r * 0.42, 0, 0, Math.PI * 2); ctx.stroke(); });
  ctx.strokeStyle = '#8a6a3f'; ctx.lineWidth = 7;
  ctx.beginPath(); ctx.moveTo(cx, cy); ctx.lineTo(cx, 512); ctx.stroke();
  const sun = ctx.createRadialGradient(cx, cy, 2, cx, cy, 26);
  sun.addColorStop(0, '#fff3c4'); sun.addColorStop(1, '#e8873a');
  ctx.fillStyle = sun; ctx.beginPath(); ctx.arc(cx, cy, 21, 0, Math.PI * 2); ctx.fill();
  const spin = S.flags.orreryDone ? 0.9 : S.crankTurns * 0.9 + Math.sin(S.t * 0.6) * 0.05;
  const planets = [['#7fd4c1', 34, 0.4], ['#d64550', 58, 2.4], ['#a8c8ff', 84, 4.4]];
  planets.forEach(([col, r, off], i) => {
    const a = S.flags.orreryDone ? -0.5 : off + spin * (1.6 - i * 0.4);
    const px = cx + Math.cos(a) * r, py = cy + Math.sin(a) * r * 0.42;
    ctx.fillStyle = col; ctx.beginPath(); ctx.arc(px, py, 11 - i, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = 'rgba(255,247,221,0.8)'; ctx.lineWidth = 2; ctx.stroke();
    if (S.flags.orreryDone) text(String(DIAL_CODE[i]), px, py - 26, 22, '#ffe9b0');
  });
  if (has('crank') || S.flags.orreryDone) drawItemIcon('crank', 940, 500, 0.9);
  if (has('gear') || S.flags.orreryDone) drawItemIcon('gear', 756, 500, 0.9);
  labelPill(S.flags.orreryDone ? 'ORRERY · 3-1-4' : 'ORRERY', cx, 566);
}
function lockBadge(x, y, open, glyph) {
  ctx.fillStyle = open ? '#2e9e57' : '#8a2f3a';
  ctx.beginPath(); ctx.arc(x, y, 17, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = '#fff7dd'; ctx.lineWidth = 2.5; ctx.stroke();
  text(open ? '✓' : glyph, x, y + 1, 18, '#ffffff');
}
function drawDoor() {
  const x = 986, y = 150, w = 232, h = 446;
  // light spilling out as it opens
  if (S.doorOpen > 0) {
    const g = ctx.createLinearGradient(x, 0, x + w, 0);
    g.addColorStop(0, 'rgba(255,240,180,' + (0.95 * S.doorOpen).toFixed(2) + ')');
    g.addColorStop(1, 'rgba(255,200,90,' + (0.75 * S.doorOpen).toFixed(2) + ')');
    ctx.fillStyle = g; ctx.fillRect(x + 14, y + 14, w - 28, h - 28);
    ctx.fillStyle = 'rgba(255,255,240,' + (0.5 * S.doorOpen).toFixed(2) + ')';
    ctx.beginPath(); ctx.moveTo(x + 20, y + h); ctx.lineTo(x - 190, 632); ctx.lineTo(x + w, 632); ctx.lineTo(x + w - 20, y + h); ctx.fill();
    text('✦', x + 72, y + 150, 54, 'rgba(255,255,255,0.9)');
  }
  const slide = S.doorOpen * 150; // door slab slides aside
  ctx.save(); ctx.beginPath(); ctx.rect(x, y, w, h); ctx.clip();
  ctx.translate(slide, 0);
  const dg = ctx.createLinearGradient(x, y, x + w, y);
  dg.addColorStop(0, '#5d3b27'); dg.addColorStop(0.5, '#7d5638'); dg.addColorStop(1, '#54341f');
  ctx.fillStyle = dg; ctx.fillRect(x, y, w, h);
  ctx.strokeStyle = 'rgba(0,0,0,0.35)'; ctx.lineWidth = 3;
  for (let i = 1; i < 5; i++) { ctx.beginPath(); ctx.moveTo(x + i * w / 5, y); ctx.lineTo(x + i * w / 5, y + h); ctx.stroke(); }
  fillRR(x + 26, y + 30, w - 52, 120, 14, 'rgba(0,0,0,0.18)');
  ctx.strokeStyle = '#e8b34b'; ctx.lineWidth = 3; rr(x + 26, y + 30, w - 52, 120, 14); ctx.stroke();
  text('✿', x + w / 2, y + 90, 52, '#e8b34b');
  ctx.restore();
  ctx.strokeStyle = '#2c1c10'; ctx.lineWidth = 10; ctx.strokeRect(x, y, w, h);
  if (S.doorOpen > 0.6) text('FREEDOM!', x + 84, y + 215, 23, '#7a4b12');
  labelPill('DOOR · 3 LOCKS', x + w / 2, y - 18);
  if (S.doorOpen > 0.6) return;
  // 1) padlock — big and brass
  const px = 1050, py = 348;
  ctx.strokeStyle = S.locks.padlock ? '#8dff9a' : '#c9d6ee'; ctx.lineWidth = 11;
  ctx.beginPath(); ctx.arc(px, py - 26, 26, Math.PI, S.locks.padlock ? Math.PI * 1.7 : 0); ctx.stroke();
  fillRR(px - 38, py - 28, 76, 68, 12, S.locks.padlock ? '#3f9e63' : '#c9962e');
  ctx.strokeStyle = '#6d4c10'; ctx.lineWidth = 3; rr(px - 38, py - 28, 76, 68, 12); ctx.stroke();
  ctx.fillStyle = '#33241a'; ctx.beginPath(); ctx.arc(px, py + 2, 9, 0, Math.PI * 2); ctx.fill();
  ctx.fillRect(px - 4, py + 2, 8, 18);
  lockBadge(px - 46, py - 34, S.locks.padlock, '1');
  labelPill('PADLOCK', px, py + 62);
  // 2) keypad
  const kx = 1144, ky = 348;
  fillRR(kx - 42, ky - 60, 84, 118, 12, '#1b2447');
  ctx.strokeStyle = S.locks.keypad ? '#8dff9a' : '#93a7c9'; ctx.lineWidth = 4; rr(kx - 42, ky - 60, 84, 118, 12); ctx.stroke();
  fillRR(kx - 30, ky - 48, 60, 26, 6, S.locks.keypad ? '#2e9e57' : '#0e3a2e');
  text(S.locks.keypad ? 'OPEN' : '••••', kx, ky - 34, 17, '#bff5e8');
  for (let r = 0; r < 3; r++) for (let c = 0; c < 3; c++) {
    fillRR(kx - 30 + c * 22, ky - 12 + r * 22, 18, 18, 5, '#3d5a80');
    text(String(r * 3 + c + 1), kx - 21 + c * 22, ky - 2 + r * 22, 13, '#fff7dd');
  }
  lockBadge(kx + 48, ky - 66, S.locks.keypad, '2');
  labelPill('KEYPAD', kx, ky + 74);
  // 3) dial
  const dx = 1094, dy = 500;
  ctx.fillStyle = '#1b2447'; ctx.beginPath(); ctx.arc(dx, dy, 50, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = S.locks.dial ? '#8dff9a' : '#ffd94d'; ctx.lineWidth = 5; ctx.stroke();
  for (let i = 0; i < 10; i++) {
    const a = i * Math.PI / 5 - Math.PI / 2;
    text(String(i), dx + Math.cos(a) * 36, dy + Math.sin(a) * 36, 15, '#ffe9b0');
  }
  const da = (S.locks.dial ? 3 : S.dial[0]) * Math.PI / 5 - Math.PI / 2;
  ctx.strokeStyle = '#ffd94d'; ctx.lineWidth = 6; ctx.lineCap = 'round';
  ctx.beginPath(); ctx.moveTo(dx, dy); ctx.lineTo(dx + Math.cos(da) * 30, dy + Math.sin(da) * 30); ctx.stroke();
  ctx.fillStyle = '#ffd94d'; ctx.beginPath(); ctx.arc(dx, dy, 8, 0, Math.PI * 2); ctx.fill();
  lockBadge(dx + 54, dy - 44, S.locks.dial, '3');
  labelPill('DIAL', dx, dy + 68);
}
function drawPlant() {
  const x = 344;
  for (let i = 0; i < 11; i++) {
    const a = -Math.PI / 2 + (i - 5) * 0.24 + Math.sin(S.t * 1.4 + i) * 0.04;
    const len = 92 + (i % 4) * 22;
    ctx.strokeStyle = i % 2 ? '#4caf6d' : '#35784a'; ctx.lineWidth = 7; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(x, 520);
    ctx.quadraticCurveTo(x + Math.cos(a) * len * 0.6, 520 + Math.sin(a) * len * 0.7,
      x + Math.cos(a) * len, 520 + Math.sin(a) * len + 26); ctx.stroke();
    ctx.fillStyle = i % 2 ? '#66c07e' : '#478f5a';
    ctx.beginPath(); ctx.ellipse(x + Math.cos(a) * len, 520 + Math.sin(a) * len + 26, 15, 8, a, 0, Math.PI * 2); ctx.fill();
  }
  fillRR(x - 46, 516, 92, 72, 10, '#a85b3a');
  fillRR(x - 54, 506, 108, 24, 9, '#c06a42');
  ctx.fillStyle = '#3a2618'; ctx.beginPath(); ctx.ellipse(x, 512, 44, 9, 0, 0, Math.PI * 2); ctx.fill();
  if (!has('brass') && !S.flags.drawer) { // a glint in the soil
    const a = 0.5 + 0.5 * Math.sin(S.t * 3);
    text('✦', x + 24, 502, 22, 'rgba(255,217,77,' + a.toFixed(2) + ')');
  }
  labelPill('THIRSTY PLANT', x, 612);
}
function drawNote() {
  ctx.save(); ctx.translate(349, 342); ctx.rotate(-0.06);
  fillRR(-31, -42, 62, 84, 5, '#f7ead0');
  ctx.strokeStyle = '#b09a6d'; ctx.lineWidth = 2; rr(-31, -42, 62, 84, 5); ctx.stroke();
  ctx.fillStyle = '#d64550'; ctx.beginPath(); ctx.arc(0, -34, 6, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = '#6d5a3f'; ctx.lineWidth = 2.5;
  for (let i = 0; i < 5; i++) { ctx.beginPath(); ctx.moveTo(-20, -16 + i * 13); ctx.lineTo(20 - (i % 2) * 9, -16 + i * 13); ctx.stroke(); }
  ctx.restore();
  labelPill('NOTE', 349, 282);
}
function drawHero() {
  const x = S.heroX, moving = S.heroTarget !== null;
  const bob = moving ? Math.abs(Math.sin(S.walkPhase)) * 6 : Math.sin(S.t * 2) * 2;
  const y = 596 - bob;
  ctx.fillStyle = 'rgba(0,0,0,0.35)';
  ctx.beginPath(); ctx.ellipse(x, 618, 34, 9, 0, 0, Math.PI * 2); ctx.fill();
  // little robot gardener
  const legSwing = moving ? Math.sin(S.walkPhase) * 14 : 0;
  ctx.strokeStyle = '#546e7a'; ctx.lineWidth = 9; ctx.lineCap = 'round';
  ctx.beginPath(); ctx.moveTo(x - 10, y - 6); ctx.lineTo(x - 10 + legSwing, 614); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(x + 12, y - 6); ctx.lineTo(x + 12 - legSwing, 614); ctx.stroke();
  fillRR(x - 27, y - 62, 54, 60, 16, '#2a9d8f');
  ctx.strokeStyle = '#175e54'; ctx.lineWidth = 3; rr(x - 27, y - 62, 54, 60, 16); ctx.stroke();
  ctx.fillStyle = '#ffd94d'; ctx.beginPath(); ctx.arc(x, y - 38, 9, 0, Math.PI * 2); ctx.fill();
  text('✿', x, y - 14, 20, '#eafff8');
  ctx.strokeStyle = '#546e7a'; ctx.lineWidth = 8;
  ctx.beginPath(); ctx.moveTo(x + 26, y - 48); ctx.lineTo(x + 26 + S.facing * 20, y - 26); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(x - 26, y - 48); ctx.lineTo(x - 26 - S.facing * 14, y - 28); ctx.stroke();
  // head with leaf sprout + big eyes
  fillRR(x - 26, y - 112, 52, 52, 18, '#dfe6f2');
  ctx.strokeStyle = '#546e7a'; ctx.lineWidth = 3; rr(x - 26, y - 112, 52, 52, 18); ctx.stroke();
  ctx.strokeStyle = '#35784a'; ctx.lineWidth = 4;
  ctx.beginPath(); ctx.moveTo(x, y - 112); ctx.quadraticCurveTo(x + 2, y - 128, x + 10, y - 134); ctx.stroke();
  ctx.fillStyle = '#4caf6d';
  ctx.beginPath(); ctx.ellipse(x + 16, y - 136, 13, 7, -0.6, 0, Math.PI * 2); ctx.fill();
  ctx.beginPath(); ctx.ellipse(x - 8, y - 130, 11, 6, 0.7, 0, Math.PI * 2); ctx.fill();
  const blink = (S.t % 3.4) > 3.25;
  ctx.fillStyle = '#1b2447';
  if (blink) { ctx.fillRect(x - 16, y - 88, 11, 3); ctx.fillRect(x + 6, y - 88, 11, 3); }
  else {
    ctx.beginPath(); ctx.arc(x - 11 + S.facing * 3, y - 88, 6.5, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.arc(x + 11 + S.facing * 3, y - 88, 6.5, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#fff';
    ctx.beginPath(); ctx.arc(x - 13 + S.facing * 3, y - 91, 2.2, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.arc(x + 9 + S.facing * 3, y - 91, 2.2, 0, Math.PI * 2); ctx.fill();
  }
  ctx.strokeStyle = '#546e7a'; ctx.lineWidth = 3;
  ctx.beginPath(); ctx.arc(x, y - 76, 8, 0.15 * Math.PI, 0.85 * Math.PI); ctx.stroke();
  ctx.fillStyle = 'rgba(255,150,150,0.55)';
  ctx.beginPath(); ctx.arc(x - 19, y - 78, 6, 0, Math.PI * 2); ctx.fill();
  ctx.beginPath(); ctx.arc(x + 19, y - 78, 6, 0, Math.PI * 2); ctx.fill();
  // sleeping cat on the rug
  const cx = 760, cy = 604, breathe = Math.sin(S.t * 1.8) * 2;
  ctx.fillStyle = '#3a3f5c';
  ctx.beginPath(); ctx.ellipse(cx, cy, 42, 17 + breathe * 0.4, 0, 0, Math.PI * 2); ctx.fill();
  ctx.beginPath(); ctx.arc(cx - 38, cy - 8, 16, 0, Math.PI * 2); ctx.fill();
  ctx.beginPath(); ctx.moveTo(cx - 50, cy - 18); ctx.lineTo(cx - 46, cy - 32); ctx.lineTo(cx - 38, cy - 20); ctx.fill();
  ctx.beginPath(); ctx.moveTo(cx - 36, cy - 20); ctx.lineTo(cx - 30, cy - 33); ctx.lineTo(cx - 24, cy - 18); ctx.fill();
  ctx.strokeStyle = '#3a3f5c'; ctx.lineWidth = 7; ctx.lineCap = 'round';
  ctx.beginPath(); ctx.moveTo(cx + 40, cy);
  ctx.quadraticCurveTo(cx + 66, cy - 4, cx + 62, cy - 22 + Math.sin(S.t * 2.2) * 5); ctx.stroke();
  text('z', cx - 58, cy - 34 + Math.sin(S.t * 1.8) * 3, 18, 'rgba(220,230,255,0.85)');
  text('z', cx - 70, cy - 52 + Math.sin(S.t * 1.8 + 1) * 3, 24, 'rgba(220,230,255,0.6)');
}
function fmtTime(s) {
  s = Math.floor(s);
  return String(Math.floor(s / 60)).padStart(2, '0') + ':' + String(s % 60).padStart(2, '0');
}
function drawHUD() {
  fillRR(0, 0, W, 62, 0, '#101736');
  ctx.fillStyle = '#e8b34b'; ctx.fillRect(0, 62, W, 3);
  text('✿ The Clockwork Conservatory', 18, 32, 27, '#ffe9b0', 'left');
  text('⏱ ' + fmtTime(S.elapsed), 512, 32, 24, '#dfe6f2');
  // locks indicator
  text('LOCKS', 612, 32, 18, '#93a7c9');
  ['padlock', 'keypad', 'dial'].forEach((k, i) => {
    const x = 678 + i * 44;
    ctx.fillStyle = S.locks[k] ? '#2e9e57' : '#3a2a3a';
    ctx.beginPath(); ctx.arc(x, 31, 17, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = S.locks[k] ? '#8dff9a' : '#e8b34b'; ctx.lineWidth = 2.5; ctx.stroke();
    text(S.locks[k] ? '✓' : String(i + 1), x, 32, 18, '#fff');
  });
  text(locksOpen() + '/3', 812, 32, 22, '#ffe9b0');
  text('SCORE ' + score(), 922, 32, 20, '#7fd4c1');
  button(1016, 10, 78, 42, '💡 Hint', useHint, { size: 18 });
  button(1102, 10, 78, 42, S.muted ? '🔇 Off' : '🔊 On', () => { S.muted = !S.muted; }, { size: 18 });
  button(1188, 10, 80, 42, '↻ Restart', restart, { size: 17 });
  // objective banner
  fillRR(14, 70, W - 28, 36, 18, 'rgba(16,23,54,0.92)');
  ctx.strokeStyle = 'rgba(232,179,75,0.7)'; ctx.lineWidth = 2; rr(14, 70, W - 28, 36, 18); ctx.stroke();
  text(objective(), W / 2, 89, objective().length > 92 ? 19 : 22, '#fff7dd');
}
function drawInventory() {
  fillRR(0, 632, W, 88, 0, '#101736');
  ctx.fillStyle = '#e8b34b'; ctx.fillRect(0, 632, W, 3);
  text('INVENTORY', 18, 676, 19, '#93a7c9', 'left');
  text('click hotspot · A/D walk', 1262, 662, 16, '#7d8db3', 'right', 'normal');
  text('E use · H hint · R restart', 1262, 690, 16, '#7d8db3', 'right', 'normal');
  const slots = 6, sw = 118, gap = 12, x0 = 158;
  for (let i = 0; i < slots; i++) {
    const x = x0 + i * (sw + gap), y = 640;
    const id = S.inv[i];
    fillRR(x, y, sw, 72, 12, id ? '#22304f' : 'rgba(34,48,79,0.45)');
    ctx.strokeStyle = S.selected === id && id ? '#ffd94d' : 'rgba(147,167,201,0.5)';
    ctx.lineWidth = S.selected === id && id ? 4 : 2; rr(x, y, sw, 72, 12); ctx.stroke();
    text(String(i + 1), x + 13, y + 14, 14, '#7d8db3');
    if (id) {
      drawItemIcon(id, x + sw / 2, y + 30, 1.05);
      text(ITEMS[id].name, x + sw / 2, y + 58, 16, '#fff7dd');
    } else text('·', x + sw / 2, y + 38, 22, '#546e7a');
  }
}
function panelBox(x, y, w, h, title) {
  ctx.fillStyle = 'rgba(5,8,24,0.26)'; ctx.fillRect(0, 106, W, 526);
  fillRR(x, y, w, h, 20, '#1b2447');
  ctx.strokeStyle = '#e8b34b'; ctx.lineWidth = 4; rr(x, y, w, h, 20); ctx.stroke();
  text(title, x + w / 2 - 14, y + 34, w < 340 ? 24 : 27, '#ffe9b0');
  button(x + w - 52, y + 12, 40, 40, '✕', () => { S.panel = null; }, { size: 20, color: '#5b2a4a' });
}
function drawPanel() {
  const p = S.panel; if (!p) return;
  if (p.type === 'note' || p.type === 'note2') {
    panelBox(430, 190, 420, 330, p.type === 'note' ? '✉ The Gardener’s Note' : '✉ Note in the Drawer');
    const lines = p.type === 'note'
      ? ['“Thirsty roots hide brass.”', '', 'The clock stopped at 7:42 —', 'remember the time, little robot.', '', '— The Gardener']
      : ['“The orrery remembers the sky:', 'crank + star gear, three turns,', 'and the planets will spell', 'the dial’s three numbers.”', '', '— The Gardener'];
    lines.forEach((l, i) => text(l, 640, 268 + i * 36, 23, '#f3e2b8', 'center', i === 0 ? 'bold' : 'normal'));
    button(545, 462, 190, 46, 'Got it', () => { S.panel = null; });
  } else if (p.type === 'keypad') {
    const x = p.target === 'door' ? 700 : 470, y = 150;
    panelBox(x, y, 280, 400, p.target === 'door' ? 'Door Keypad' : 'Safe Keypad');
    fillRR(x + 40, y + 62, 200, 54, 10, '#0e3a2e');
    text((p.entry + '••••').slice(0, 4).split('').join(' '), x + 140, y + 90, 34, '#bff5e8');
    text('clue: a stopped clock…', x + 140, y + 138, 17, '#93a7c9', 'center', 'normal');
    const keys = ['1', '2', '3', '4', '5', '6', '7', '8', '9', 'C', '0', '⌫'];
    keys.forEach((k, i) => {
      const kx = x + 40 + (i % 3) * 70, ky = y + 158 + Math.floor(i / 3) * 52;
      button(kx, ky, 60, 44, k, () => {
        if (k === 'C') p.entry = '';
        else if (k === '⌫') p.entry = p.entry.slice(0, -1);
        else if (p.entry.length < 4) { p.entry += k; beep(700 + Number(k) * 40, .07, 'triangle', .04); }
        if (p.entry.length === 4) setTimeout(submitKeypad, 180);
      }, { size: 22 });
    });
  } else if (p.type === 'dial') {
    panelBox(430, 190, 420, 340, '◎ The Golden Dial');
    text('Click a wheel to turn it. The orrery spelled the code.', 640, 252, 19, '#93a7c9', 'center', 'normal');
    S.dial.forEach((d, i) => {
      const x = 530 + i * 110, y = 330;
      ctx.fillStyle = '#27355e'; ctx.beginPath(); ctx.arc(x, y, 46, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = '#ffd94d'; ctx.lineWidth = 4; ctx.stroke();
      text(String(d), x, y + 2, 46, '#ffe9b0');
      text('▲', x, y - 62, 20, '#7fd4c1');
      buttons.push({ x: x - 48, y: y - 70, w: 96, h: 140, fn: () => { S.dial[i] = (S.dial[i] + 1) % 10; beep(500 + S.dial[i] * 50, .08, 'triangle', .04); } });
    });
    button(540, 442, 200, 52, 'OPEN THE DIAL', submitDial, { color: '#2e7d4f', size: 21 });
  } else if (p.type === 'orrery') {
    panelBox(360, 150, 560, 420, '✦ The Orrery');
    const cx = 640, cy = 322;
    ctx.strokeStyle = 'rgba(201,214,238,0.8)'; ctx.lineWidth = 3;
    [68, 112, 156].forEach(r => { ctx.beginPath(); ctx.ellipse(cx, cy, r, r * 0.45, 0, 0, Math.PI * 2); ctx.stroke(); });
    const sun = ctx.createRadialGradient(cx, cy, 2, cx, cy, 40);
    sun.addColorStop(0, '#fff3c4'); sun.addColorStop(1, '#e8873a');
    ctx.fillStyle = sun; ctx.beginPath(); ctx.arc(cx, cy, 34, 0, Math.PI * 2); ctx.fill();
    const planets = [['#7fd4c1', 68, 0.4], ['#d64550', 112, 2.4], ['#a8c8ff', 156, 4.4]];
    planets.forEach(([col, r, off], i) => {
      const a = S.flags.orreryDone ? -0.5 : off + S.crankTurns * 0.9 * (1.6 - i * 0.4);
      const px = cx + Math.cos(a) * r, py = cy + Math.sin(a) * r * 0.45;
      ctx.fillStyle = col; ctx.beginPath(); ctx.arc(px, py, 16 - i * 2, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = '#fff7dd'; ctx.lineWidth = 2.5; ctx.stroke();
      if (S.flags.orreryDone) text(String(DIAL_CODE[i]), px, py - 34, 32, '#ffd94d');
    });
    const status = S.flags.orreryDone
      ? 'Planets aligned: 3 · 1 · 4 — the dial code!'
      : (!has('crank') || !has('gear'))
        ? 'Missing: ' + [!has('crank') && 'Crank', !has('gear') && 'Star Gear'].filter(Boolean).join(' + ')
        : 'Crank + Star Gear fitted. Turns: ' + S.crankTurns + ' / 3';
    text(status, 640, 472, 22, '#fff7dd');
    if (!S.flags.orreryDone)
      button(490, 496, 300, 54, '⟳  TURN THE CRANK', turnCrank, { color: '#2e7d4f', size: 22 });
    else button(540, 496, 200, 54, 'Beautiful!', () => { S.panel = null; }, { color: '#2e7d4f', size: 21 });
  }
}
function drawEnding() {
  if (!S.ended) return;
  fillRR(330, 170, 520, 380, 24, 'rgba(16,23,54,0.94)');
  ctx.strokeStyle = '#ffd94d'; ctx.lineWidth = 4; rr(330, 170, 520, 380, 24); ctx.stroke();
  text('🎉 YOU ESCAPED!', 590, 232, 46, '#ffe9b0');
  text('The Clockwork Conservatory', 590, 282, 24, '#93a7c9', 'center', 'normal');
  text('All 3 locks open  ✓ ✓ ✓', 590, 332, 27, '#8dff9a');
  text('Time  ' + fmtTime(S.endTime) + '      Hints  ' + S.hints + '      Mistakes  ' + S.mistakes, 590, 384, 24, '#fff7dd');
  text('SCORE  ' + score(), 590, 436, 40, '#7fd4c1');
  button(470, 472, 240, 56, '▶  Play Again', restart, { color: '#2e7d4f', size: 24 });
}
function drawMessage() {
  if (S.messageT <= 0 || !S.message) return;
  ctx.font = 'bold 21px Georgia, serif';
  const w = Math.min(1080, ctx.measureText(S.message).width + 44);
  fillRR(W / 2 - w / 2, 584, w, 42, 21, 'rgba(16,23,54,0.94)');
  ctx.strokeStyle = '#7fd4c1'; ctx.lineWidth = 2.5; rr(W / 2 - w / 2, 584, w, 42, 21); ctx.stroke();
  text(S.message, W / 2, 606, 21, '#eafff8');
}
function restart() {
  const muted = S.muted;
  S = freshState(); S.muted = muted;
  say('Locked in at dusk. Three locks, one room, every clue in plain sight.');
}
function applyShot(name) {
  // Preset states for screenshots — real renders of real mid/end-game states.
  if (name === 'cover') {
    S.inv = ['brass', 'crank', 'silver'];
    S.flags.drawer = true; S.flags.safe = true;
    S.locks.padlock = true; S.elapsed = 187; S.heroX = 612;
    S.panel = { type: 'keypad', target: 'door', entry: '07' };
    say('Padlock open (1/3) — now the door keypad. What time did the clock stop?');
    S.messageT = 999;
  } else if (name === 'puzzle') {
    S.inv = ['brass', 'crank', 'silver', 'gear', 'lens'];
    S.flags.drawer = true; S.flags.safe = true; S.flags.books = true;
    S.bookSeq = [...BOOK_ORDER]; S.locks.padlock = true;
    S.crankTurns = 2; S.elapsed = 264; S.heroX = 318;
    S.panel = { type: 'orrery' };
    say('Books in banner order opened the panel — now turn the orrery!');
    S.messageT = 999;
  } else if (name === 'keypad') {
    S.inv = ['brass', 'crank'];
    S.flags.drawer = true; S.elapsed = 121; S.heroX = 392;
    S.panel = { type: 'keypad', target: 'safe', entry: '074' };
    say('The clock stopped at 7:42 — so the safe code is 074…');
    S.messageT = 999;
  } else if (name === 'ending') {
    S.inv = ['brass', 'crank', 'silver', 'gear', 'lens', 'golden'];
    S.flags = { drawer: true, safe: true, books: true, orreryDone: true };
    S.bookSeq = [...BOOK_ORDER]; S.crankTurns = 3;
    S.locks = { padlock: true, keypad: true, dial: true };
    S.dial = [...DIAL_CODE];
    S.elapsed = 342; S.ended = true; S.endTime = 342; S.doorOpen = 1;
    S.heroX = 920; S.hints = 1; S.mistakes = 1;
  }
}

let last = performance.now();
function frame(now) {
  const dt = Math.min(0.05, (now - last) / 1000); last = now;
  S.t += dt;
  if (!S.ended) S.elapsed += dt;
  if (S.messageT > 0 && S.messageT < 900) S.messageT -= dt;
  if (S.shake > 0) S.shake -= dt;
  if (S.ended && S.doorOpen < 1) S.doorOpen = Math.min(1, S.doorOpen + dt * 0.55);
  // walking
  const keys = S.keys || {};
  let dir = 0;
  if (keys['a'] || keys['arrowleft']) dir -= 1;
  if (keys['d'] || keys['arrowright']) dir += 1;
  if (dir !== 0 && !S.panel) {
    S.heroTarget = null; S.pending = null; S.facing = dir;
    S.heroX = clamp(S.heroX + dir * 300 * dt, 90, 960);
    S.walkPhase += dt * 11;
  } else if (S.heroTarget !== null) {
    const dx = S.heroTarget - S.heroX;
    if (Math.abs(dx) < 8) {
      S.heroTarget = null;
      if (S.pending) { const id = S.pending; S.pending = null; interact(id); }
    } else {
      S.facing = Math.sign(dx);
      S.heroX += Math.sign(dx) * Math.min(Math.abs(dx), 330 * dt);
      S.walkPhase += dt * 11;
    }
  }
  S.sparkles = S.sparkles.filter(p => (p.life -= dt * 0.9) > 0);
  S.sparkles.forEach(p => { p.x += p.vx * dt; p.y += p.vy * dt; p.vy += 260 * dt; });

  buttons = [];
  ctx.save();
  if (S.shake > 0) ctx.translate((Math.random() - .5) * 8 * S.shake * 3, 0);
  drawRoom();
  // hover highlight
  if (S.hover && !S.panel) {
    const h = HOTSPOTS.find(h => h.id === S.hover);
    if (h) {
      ctx.strokeStyle = 'rgba(255,217,77,0.9)'; ctx.lineWidth = 3;
      ctx.setLineDash([8, 6]); rr(h.x, h.y, h.w, h.h, 12); ctx.stroke(); ctx.setLineDash([]);
    }
  }
  drawHero();
  S.sparkles.forEach(p => {
    ctx.fillStyle = p.color; ctx.globalAlpha = Math.max(0, p.life);
    ctx.beginPath(); ctx.arc(p.x, p.y, 4, 0, Math.PI * 2); ctx.fill(); ctx.globalAlpha = 1;
  });
  drawHUD();
  drawInventory();
  drawMessage();
  drawPanel();
  drawEnding();
  ctx.restore();
  requestAnimationFrame(frame);
}

function canvasPos(e) {
  const r = cv.getBoundingClientRect();
  return { x: (e.clientX - r.left) * W / r.width, y: (e.clientY - r.top) * H / r.height };
}
cv.addEventListener('mousemove', e => {
  S.mouse = canvasPos(e);
  const h = S.panel ? null : hotspotAt(S.mouse.x, S.mouse.y);
  S.hover = h ? h.id : null;
  cv.style.cursor = (h || buttons.some(b => S.mouse.x >= b.x && S.mouse.x <= b.x + b.w && S.mouse.y >= b.y && S.mouse.y <= b.y + b.h)) ? 'pointer' : 'default';
});
cv.addEventListener('click', e => {
  const p = canvasPos(e); S.mouse = p;
  for (let i = buttons.length - 1; i >= 0; i--) {
    const b = buttons[i];
    if (p.x >= b.x && p.x <= b.x + b.w && p.y >= b.y && p.y <= b.y + b.h) { b.fn(); return; }
  }
  if (S.panel) return;
  // inventory selection
  if (p.y >= 640 && p.y <= 712) {
    const i = Math.floor((p.x - 158) / 130);
    if (i >= 0 && i < S.inv.length && p.x < 158 + i * 130 + 118) {
      S.selected = S.selected === S.inv[i] ? null : S.inv[i];
      if (S.selected) say('Selected: ' + ITEMS[S.selected].name + ' — now click where to use it.');
      sfx.click();
    }
    return;
  }
  const h = hotspotAt(p.x, p.y);
  if (h) {
    S.heroTarget = clamp(h.walk, 90, 960);
    S.pending = h.id;
    if (Math.abs(S.heroX - S.heroTarget) < 10) { S.heroTarget = null; S.pending = null; interact(h.id); }
  } else if (p.y > 420 && p.y < 632) {
    S.heroTarget = clamp(p.x, 90, 960); S.pending = null;
  }
});
window.addEventListener('keydown', e => {
  const k = e.key.toLowerCase();
  S.keys = S.keys || {}; S.keys[k] = true;
  if (S.panel && S.panel.type === 'keypad' && /^[0-9]$/.test(k)) {
    if (S.panel.entry.length < 4) S.panel.entry += k;
    if (S.panel.entry.length === 4) setTimeout(submitKeypad, 180);
    return;
  }
  if (k === 'escape') S.panel = null;
  else if (k === 'h') useHint();
  else if (k === 'r') restart();
  else if (k === 'm') S.muted = !S.muted;
  else if (/^[1-6]$/.test(k)) {
    const id = S.inv[Number(k) - 1];
    if (id) { S.selected = id; say('Selected: ' + ITEMS[id].name); }
  } else if (k === 'e' || k === ' ') {
    e.preventDefault();
    let best = null, bd = 1e9;
    HOTSPOTS.forEach(h => {
      const d = Math.abs((h.x + h.w / 2) - S.heroX);
      if (d < bd && h.id !== 'door') { bd = d; best = h; }
    });
    if (best) interact(best.id);
  }
});
window.addEventListener('keyup', e => { if (S.keys) S.keys[e.key.toLowerCase()] = false; });

// boot
const shot = new URLSearchParams(location.search).get('shot');
if (shot) applyShot(shot);
else say('Locked in at dusk. Three locks, one room, every clue in plain sight.');
// small API for automated play-testing (same actions a player can take)
window.ESCAPE = {
  get state() { return S; },
  interact, turnCrank, submitDial, restart, useHint,
  typeCode(code) { if (S.panel && S.panel.type === 'keypad') { S.panel.entry = code; submitKeypad(); } },
  setDial(d) { S.dial = [...d]; },
};
requestAnimationFrame(frame);
