// flesh: the page. It holds every control as one list of numbers (core.js), sends what changes to the engine, and draws what the engine reports.
// In a browser the engine is engine.js in an AudioWorklet; inside the plugin it is C++ (bridge.js) and takes the same messages.
(function () {
'use strict';
const $ = id => document.getElementById(id), clamp = (v, a, b) => v < a ? a : v > b ? b : v, esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const NATIVE = !!window.fleshNative, NOTE = ['C', 'C♯', 'D', 'D♯', 'E', 'F', 'F♯', 'G', 'G♯', 'A', 'A♯', 'B'], noteName = n => NOTE[((n % 12) + 12) % 12] + (Math.floor(n / 12) - 1);
const AX = [['← thicken', 'widen →', '↑ bend up · bite', '↓ bend down'], ['← strum', 'strum →', '↑ shimmer', '↓ mute'], ['← lean: complex', 'lean: plain →', '↑ brighter', '↓ squash'], ['← lower', 'higher →', '↑ bow', '↓ roll']], AXN = ['bend', 'strum', 'squash', 'blade'], SPRING = [1, 1, 0, 0], NTOOL = 4;
const ICON = ['<path d="M10 17V6M10 6l-3.5 3.5M10 6l3.5 3.5"/><circle cx="10" cy="17" r="1.6"/>', '<path d="M4.5 9a5.5 5.5 0 0 1 10-2.5M15.5 11a5.5 5.5 0 0 1-10 2.5"/><path d="M14.8 3.2v3.5h-3.5M5.2 16.8v-3.5h3.5"/>', '<path d="M3 10h14M10 2v5M10 7 7.8 4.8M10 7l2.2-2.2M10 18v-5M10 13l-2.2 2.2M10 13l2.2 2.2"/>', '<path d="M4 16 15.5 4.5c1 1.6.6 3.4-.7 4.7L8 16z"/><path d="M4 16l-1.5 1.5"/>'];
let P = pDefaults(), dots = DOTS0(), motion = [null, null, null, null], node = null, synced = !NATIVE, page = 0, tool = 0, down = false, armed = false, take = null, hold = false, kbase = 36, selBar = 0, stale = true;
let viz = { rms: 0, act: 0, stress: 0, fires: 0, pops: 0, T: 0, th: 0, lq: 0, gr: 0, tx: [0, 0, 0, 0], ty: [0, 0, 0, 0], mon: [0, 0, 0, 0], mt: [0, 0, 0, 0], vn: [], va: [], sis: null, sb: 0, sc: 0, si: -1, sstep: 0, run: 0, ph: null, on: null, bands: null }, got = false, lastFires = 0, lastPops = 0;
let presetName = 'Flesh', userPresets = [], CC = {}, midi = null, learnOn = 0, learnId = '', learnMsg = '', VERSION = '', SCALE = 1, menuOpen = false;
const dirty = new Set(), PAINT = [], held = new Set();
const post = m => { if (node && synced) node.port.postMessage(m); };
const val = id => P[PIDX[id]];
function setP(id, v, fromUi) { const i = PIDX[id]; if (i === undefined) return; const d = PDEF[i]; v = clamp(d[4] === 2 ? Math.round(v) : v, d[2], d[3]); if (P[i] === v) return; P[i] = v; dirty.add(id); stale = true; if (fromUi && learnOn === 1) learnPick(id); }
const set01 = (id, t, ui) => setP(id, pFrom01(id, clamp(t, 0, 1)), ui);
function flush() { if (!node || !synced) return; for (const id of dirty) node.port.postMessage({ type: 'set', id, v: P[PIDX[id]] }); dirty.clear(); }
const sendDots = b => post({ type: 'dots', bar: b, cells: dots[b] });
const sendMotion = t => { if (t === 3) { cutI = 0; cutT = 0; } const m = motion[t]; post({ type: 'motion', tool: t, len: m ? m.len : 0, pts: m ? m.pts : [] }); };

// ---------- controls ----------
const fmt100 = id => String(Math.round(p01(id, val(id)) * 100));
const FMT = { 'sw.rate': v => v < 1 ? v.toFixed(2).slice(1) : v < 10 ? v.toFixed(1) : String(Math.round(v)), 'cry.time': v => v < 1 ? String(Math.round(v * 1000)) : v.toFixed(2), 'cry.pitch': v => (v > 0 ? '+' : v < 0 ? '−' : '') + Math.abs(v), 'sis.freq': v => v < 1000 ? String(Math.round(v)) : (v / 1000).toFixed(1) + 'k', 'sis.q': v => (v > 0.005 ? '+' : v < -0.005 ? '−' : '') + Math.round(Math.abs(v) * 100), 'comb.tune': v => v < 1000 ? String(Math.round(v)) : (v / 1000).toFixed(1) + 'k',
  'voc.source': v => v < 0.25 ? 'bone' : v < 0.75 ? 'bn·gt' : v < 1.25 ? 'gut' : v < 1.75 ? 'gt·gl' : 'glas', 'voc.shift': v => (v > 0.005 ? '+' : v < -0.005 ? '−' : '') + Math.round(Math.abs(v) * 100), 'seq.center': v => (v > 0 ? '+' : v < 0 ? '−' : '') + Math.abs(v) };
function slider(parent, id, label) { const el = document.createElement('div'); el.className = 'sl'; el.innerHTML = '<div class="t">' + label + '</div><div class="hit"><div class="tr"><s></s></div></div><div class="v"></div>'; parent.appendChild(el);
  const hit = el.querySelector('.hit'), cap = el.querySelector('s'), v = el.querySelector('.v'); let last = NaN, t0 = 0, x0 = 0, drag = false;
  const at = e => { const r = hit.getBoundingClientRect(); return (e.clientX - r.left - 8 * r.width / hit.offsetWidth) / (r.width - 16 * r.width / hit.offsetWidth); };
  hit.addEventListener('pointerdown', e => { hit.setPointerCapture(e.pointerId); drag = true; t0 = e.shiftKey ? p01(id, val(id)) : at(e); x0 = e.clientX; if (!e.shiftKey) set01(id, t0, true); else if (learnOn === 1) learnPick(id); });
  hit.addEventListener('pointermove', e => { if (!drag) return; if (e.shiftKey) { const r = hit.getBoundingClientRect(); set01(id, t0 + (e.clientX - x0) / r.width * 0.25, true); } else set01(id, at(e), true); });
  const up = () => { drag = false; }; hit.addEventListener('pointerup', up); hit.addEventListener('pointercancel', up);
  hit.addEventListener('dblclick', () => setP(id, PDEF[PIDX[id]][5], true));
  hit.addEventListener('wheel', e => { e.preventDefault(); set01(id, p01(id, val(id)) - Math.sign(e.deltaY) * (e.shiftKey ? 0.002 : 0.02), true); }, { passive: false });
  PAINT.push(() => { const x = val(id); el.classList.toggle('learn', learnId === id && learnOn === 2); if (x === last) return; last = x; cap.style.left = 'calc(8px + (100% - 16px) * ' + p01(id, x).toFixed(4) + ')'; v.textContent = FMT[id] ? FMT[id](x) : fmt100(id); }); }
function seg(elId, id, names) { const el = $(elId); el.innerHTML = names.map((n, i) => '<button data-i="' + i + '">' + n + '</button>').join(''); el.addEventListener('click', e => { const b = e.target.closest('button'); if (b) setP(id, +b.dataset.i, true); });
  let last = -1; PAINT.push(() => { const x = Math.round(val(id)); if (x === last) return; last = x; el.querySelectorAll('button').forEach((b, i) => b.setAttribute('aria-pressed', i === x)); }); }
function toggle(el, id) { el.addEventListener('click', () => setP(id, val(id) >= 0.5 ? 0 : 1, true)); let last = -1; PAINT.push(() => { const x = val(id) >= 0.5 ? 1 : 0; if (x === last) return; last = x; el.setAttribute('aria-pressed', !!x); }); }
function rep(el, fn) { let t = 0, n = 0; const stop = () => { clearTimeout(t); t = 0; }; const go = e => { fn(e); n++; t = setTimeout(() => go(e), n < 2 ? 380 : 70); }; el.addEventListener('pointerdown', e => { n = 0; go(e); }); ['pointerup', 'pointerleave', 'pointercancel'].forEach(k => el.addEventListener(k, stop)); }

// tissue list
$('mats').innerHTML = TISSUES.map((m, i) => '<button class="mat" data-i="' + i + '"><b></b>' + m[0] + '<span>' + m[1] + '</span></button>').join('');
$('mats').addEventListener('click', e => { const b = e.target.closest('.mat'); if (b) setP('tissue', +b.dataset.i, true); });
{ let last = -1; PAINT.push(() => { const x = Math.round(val('tissue')); if (x === last) return; last = x; document.querySelectorAll('.mat').forEach((b, i) => b.setAttribute('aria-pressed', i === x)); }); }
[['fold', 'fold'], ['sub', 'sub'], ['colour', 'colour'], ['ring', 'ring'], ['drift', 'drift'], ['spread', 'spread']].forEach(a => slider($('vs'), a[0], a[1]));
slider($('vol'), 'volume', 'volume');
seg('sisMode', 'sis.mode', ['low', 'formant', 'high']);
[['freq', 'freq'], ['span', 'span'], ['q', 'quality'], ['fm', 'centre fm'], ['mix', 'amount']].forEach(a => slider($('sss'), 'sis.' + a[0], a[1]));
[['ring', 'ring'], ['level', 'level']].forEach(a => slider($('rbs'), 'strum.' + a[0], a[1])); ['flow', 'bow', 'mallet', 'level'].forEach(n => slider($('bns'), 'bone.' + n, n)); [['pressure', 'bend'], ['viscous', 'length'], ['pulp', 'drive'], ['level', 'level']].forEach(a => slider($('vcs'), 'ves.' + a[0], a[1]));

// dials: the dot inside moves two things, the ring of ticks a third
const DIALS = [['snap', 'Snap', 'x  strike', 'y  length', 'ring  snap to swell'], ['body', 'Body', 'x  ratio', 'y  bite', 'ring  form'], ['throb', 'Throb', 'x  rate', 'y  reach', 'ring  unrest']];
$('dials').innerHTML = DIALS.map(d => { let t = ''; for (let i = 0; i <= 40; i++) { const a = (-225 + i * 270 / 40) * Math.PI / 180, r1 = i % 5 ? 50 : 53; t += '<line x1="' + (55 + Math.cos(a) * 46).toFixed(2) + '" y1="' + (55 + Math.sin(a) * 46).toFixed(2) + '" x2="' + (55 + Math.cos(a) * r1).toFixed(2) + '" y2="' + (55 + Math.sin(a) * r1).toFixed(2) + '" stroke-linecap="round"/>'; }
  return '<div class="dial" id="d_' + d[0] + '"><svg width="110" height="110" viewBox="0 0 110 110"><defs><radialGradient id="f' + d[0] + '" cx="38%" cy="30%"><stop offset="0" stop-color="#ddd7cd"/><stop offset="1" stop-color="#a69d93"/></radialGradient></defs><g class="tk">' + t + '</g><circle cx="55" cy="58" r="39" fill="rgba(0,0,0,.28)"/><circle cx="55" cy="55" r="39" fill="url(#f' + d[0] + ')" stroke="rgba(0,0,0,.35)" stroke-width="1"/><ellipse cx="44" cy="40" rx="16" ry="9" fill="rgba(255,255,255,.16)" transform="rotate(-28 44 40)"/><circle class="dot" cx="55" cy="55" r="5" fill="#6a1f2a"/></svg><div><div class="n">' + d[1] + '</div><small>' + d[2] + '<br>' + d[3] + '<br>' + d[4] + '</small></div></div>'; }).join('');
DIALS.forEach(d => { const id = d[0], el = $('d_' + id), svg = el.querySelector('svg'), dot = el.querySelector('.dot'), tk = el.querySelectorAll('.tk line'); let mode = 0, lx = NaN, ly = NaN, lr = NaN, y0 = 0, r0 = 0;
  const pos = e => { const r = svg.getBoundingClientRect(), k = 110 / r.width; return [(e.clientX - r.left) * k - 55, (e.clientY - r.top) * k - 55]; };
  const xy = e => { let [x, y] = pos(e); x /= 30; y /= 30; const m = Math.hypot(x, y); if (m > 1) { x /= m; y /= m; } setP(id + '.x', x, true); setP(id + '.y', -y, true); };
  const ring = e => { const [x, y] = pos(e); let a = Math.atan2(y, x) * 180 / Math.PI + 225; a = ((a % 360) + 360) % 360; if (a > 315) a = 0; setP(id + '.r', clamp(a / 270, 0, 1), true); };
  svg.addEventListener('pointerdown', e => { svg.setPointerCapture(e.pointerId); const [x, y] = pos(e); if (e.shiftKey || e.button === 2) { mode = 3; y0 = e.clientY; r0 = val(id + '.r'); } else if (Math.hypot(x, y) > 41) { mode = 2; ring(e); } else { mode = 1; xy(e); } });
  svg.addEventListener('pointermove', e => { if (mode === 1) xy(e); else if (mode === 2) ring(e); else if (mode === 3) setP(id + '.r', r0 + (y0 - e.clientY) / 160, true); });
  const up = () => { mode = 0; }; svg.addEventListener('pointerup', up); svg.addEventListener('pointercancel', up); svg.addEventListener('contextmenu', e => e.preventDefault());
  svg.addEventListener('dblclick', () => { setP(id + '.x', 0, true); setP(id + '.y', 0, true); });
  svg.addEventListener('wheel', e => { e.preventDefault(); setP(id + '.r', val(id + '.r') - Math.sign(e.deltaY) * 0.025, true); }, { passive: false });
  PAINT.push(() => { const x = val(id + '.x'), y = val(id + '.y'), r = val(id + '.r'); if (x !== lx || y !== ly) { lx = x; ly = y; dot.setAttribute('cx', (55 + x * 30).toFixed(2)); dot.setAttribute('cy', (55 - y * 30).toFixed(2)); }
    if (r !== lr) { lr = r; tk.forEach((l, i) => { const on = i / 40 <= r + 1e-6 && r > 0.001; l.setAttribute('stroke', on ? '#e0414f' : 'rgba(233,230,234,.5)'); l.setAttribute('stroke-width', on ? 1.8 : 1.1); }); } }); });

// ---------- the body: tools, the hand, recorded motion ----------
const model = new FleshModel($('cv')), scr = $('screen'); let hx = 0, hy = 0, d0 = [0, 0], v0 = [0, 0], over = false, brokeAt = 0, sliced = false, held1 = -1, g0 = [0, 0];
$('tools').innerHTML = TOOLS.map((t, i) => '<button data-i="' + i + '" title="' + t + ' (' + (i + 1) + ')" aria-label="' + t + '"><svg viewBox="0 0 20 20">' + ICON[i] + '</svg><i></i></button>').join('');
$('tools').addEventListener('pointerdown', e => e.stopPropagation()); $('tools').addEventListener('dblclick', e => e.stopPropagation());
$('tools').addEventListener('click', e => { const b = e.target.closest('button'); if (b) pickTool(+b.dataset.i); });
function pickTool(i) { if (take) endTake(); tool = clamp(i, 0, NTOOL - 1); model.state.target = null; paintTool(); }
function paintTool() { document.querySelectorAll('#tools button').forEach((b, i) => { b.setAttribute('aria-pressed', i === tool); b.classList.toggle('mo', !!motion[i]); }); $('rTool').textContent = TOOLS[tool]; $('rAx').textContent = AXN[tool]; $('cx0').textContent = AX[tool][0]; $('cx1').textContent = AX[tool][1]; $('cy1').textContent = AX[tool][2]; $('cy0').textContent = AX[tool][3];
  $('bRec').setAttribute('aria-pressed', armed); $('bRec').textContent = take ? 'stop ' + recLeft().toFixed(1) + ' s' : armed ? 'touch to start' : 'rec motion'; const m = motion[tool]; $('cst').textContent = take ? 'recording ' + TOOLS[tool] + ' · ' + recLeft().toFixed(1) + ' s left' : armed ? 'ten seconds of ' + TOOLS[tool] + ' are kept from the first touch, and loop' : m ? TOOLS[tool] + ' loops every ' + m.len.toFixed(1) + ' s' : tool === 3 ? 'click a rib to break it · drag its handle · slice an organ' : ''; }
const handAt = e => { const r = scr.getBoundingClientRect(); return [clamp((e.clientX - r.left) / r.width * 2 - 1, -1, 1), clamp(1 - (e.clientY - r.top) / r.height * 2, -1, 1)]; };
// what is broken and what is cut: kept by the page, told to the engine, saved with the sound
function sendBody(quiet) { const m = model.masks(); post({ type: 'ribs', mask: m.ribs, u: m.ribU, bx: m.bx, by: m.by, quiet: quiet ? 1 : 0 }); $('rRibs').textContent = m.ribs.reduce((a, b) => a + b, 0) + ' broken'; }
// the four tools. Pull and twist are measured from where the body was taken hold of and spring back; press is pushed further from where it
// was left and stays; cut is the blade: its ring finds a rib to break, and drawn through an organ it opens it.
function moveHand(e) { [hx, hy] = handAt(e); const T = TOOLS[tool]; let x = hx, y = hy;
  if (tool === 3 && held1 >= 0) { model.pullRib(held1, g0[0] + (hx - d0[0]) * 4.5, g0[1] + (hy - d0[1]) * 2.8); sendBody(true); if (take) { const t = recT(), mk = model.masks(); if (t - take.last > 0.024 && take.pts.length < 1000) { take.last = t; take.pts.push([t, CODE(held1), +mk.bx[held1].toFixed(4)], [t, CODE(24 + held1), +mk.by[held1].toFixed(4)]); } } return; }
  if (tool === 0 || tool === 1) { x = clamp((hx - d0[0]) * 1.6, -1, 1); y = clamp((hy - d0[1]) * 1.6, -1, 1); } else if (tool === 2) { x = clamp(v0[0] + (hx - d0[0]), -1, 1); y = clamp(v0[1] - (hy - d0[1]) * 1.3, -1, 1); }
  if (tool === 3) { const p = model.hand(hx, hy), tr = model.state.trail; tr.push(p); if (tr.length > 40) tr.shift(); const oi = model.pickOrg(p[0], p[1]); if (oi >= 0 && tr.length > 3 && model.sliceOrg(oi)) { sliced = true; post({ type: 'slice', i: oi }); if (take && take.pts.length < 1024) take.pts.push([recT(), CODE(48 + oi), 0]); } }
  setP(T + '.x', x, true); setP(T + '.y', y, true); }
scr.addEventListener('pointerdown', e => { scr.setPointerCapture(e.pointerId); down = true; sliced = false; [hx, hy] = handAt(e); d0 = [hx, hy]; v0 = [val(TOOLS[tool] + '.x'), val(TOOLS[tool] + '.y')]; const p = model.hand(hx, hy); if (tool === 0) model.grabAt(p[0], p[1]); model.state.trail = []; held1 = -1; if (tool === 3) { const hit = model.pick(p[0], p[1]); if (hit && hit.kind === 'rib' && hit.broken) { held1 = hit.rib; const mk = model.masks(); g0 = [mk.bx[held1], mk.by[held1]]; } }
    if (armed && !take) { armed = false; take = { tool, t0: performance.now(), pts: [], last: -1 }; if (motion[tool]) { motion[tool] = null; sendMotion(tool); } } if (motion[tool]) post({ type: 'hold', tool, on: 1 }); moveHand(e); paintTool(); });
scr.addEventListener('pointermove', e => { over = true; if (down) moveHand(e); else { [hx, hy] = handAt(e); } if (tool === 3) { const p = model.hand(hx, hy); model.state.target = model.pick(p[0], p[1]); } });
scr.addEventListener('pointerleave', () => { over = false; model.state.target = null; });
function lift() { if (!down) return; down = false; if (held1 >= 0) { held1 = -1; sendBody(true); } else if (tool === 3 && !sliced && Math.hypot(hx - d0[0], hy - d0[1]) < 0.03) { const p = model.hand(hx, hy), hit = model.pick(p[0], p[1]); if (hit && hit.kind === 'rib' && !hit.broken && model.breakRib(hit.rib, hit.u)) { brokeAt = performance.now(); sendBody(); } } model.state.trail = []; if (motion[tool]) post({ type: 'hold', tool, on: 0 }); paintTool(); }
scr.addEventListener('pointerup', lift); scr.addEventListener('pointercancel', lift);
scr.addEventListener('dblclick', e => { if (tool === 3) { [hx, hy] = handAt(e); const p = model.hand(hx, hy), hit = model.pick(p[0], p[1]); if (hit && hit.kind === 'rib' && hit.broken && performance.now() - brokeAt > 450 && !sliced) { if (model.mendRib(hit.rib)) sendBody(); } return; } setP(TOOLS[tool] + '.x', 0, true); setP(TOOLS[tool] + '.y', 0, true); });
$('bRec').addEventListener('click', () => { if (take) endTake(); else armed = !armed; paintTool(); });
// ---------- motion: ten seconds of one tool, kept from the first touch, then looped. Each tool keeps its own. Pull, twist and press keep where
// the hand was, lifts and the spring back included; the blade keeps what it did: every pull on a handle and every organ it opened.
const REC = 10, CODE = c => +((c + 0.5) / 64).toFixed(4), recT = () => +((performance.now() - take.t0) / 1000).toFixed(3), recLeft = () => take ? Math.max(0, REC - (performance.now() - take.t0) / 1000) : REC;
function endTake() { if (!take) return; const t = take.tool, len = Math.min(REC, (performance.now() - take.t0) / 1000), pts = take.pts; take = null; armed = false;
  if (t === 3 && pts.length) while (pts.length < 4) pts.unshift([0, CODE(63), 0]);
  if (pts.length > 3 && len > 0.25) { motion[t] = { len: +len.toFixed(3), pts }; sendMotion(t); if (down && tool === t) post({ type: 'hold', tool: t, on: 1 }); cutI = 0; cutT = 0; } paintTool(); }
function recTick() { if (!take) return; const t = recT(); if (t >= REC) { endTake(); return; } if (take.tool < 3 && t - take.last >= 0.02 && take.pts.length < 1024) { take.last = t; const T = TOOLS[take.tool]; take.pts.push([t, +val(T + '.x').toFixed(4), +val(T + '.y').toFixed(4)]); }
  $('bRec').textContent = 'stop ' + recLeft().toFixed(1) + ' s'; $('cst').textContent = 'recording ' + TOOLS[take.tool] + ' · ' + recLeft().toFixed(1) + ' s left'; }
// the blade's loop is played by the engine; the picture follows it from the engine's clock
let cutI = 0, cutT = 0;
function cutShow() { const m = motion[3]; if (!m || !got || !viz.mon || !viz.mon[3] || (down && tool === 3)) return; const t = viz.mt[3], n = m.pts.length; let mk = null;
  const go = lim => { while (cutI < n && m.pts[cutI][0] <= lim) { const c = Math.floor(m.pts[cutI][1] * 64), v = m.pts[cutI][2]; if (!mk) mk = model.masks(); if (c < 24) { if (mk.ribs[c]) { mk.bx[c] = v; model.pullRib(c, v, mk.by[c]); } } else if (c < 48) { if (mk.ribs[c - 24]) { mk.by[c - 24] = v; model.pullRib(c - 24, mk.bx[c - 24], v); } } else if (c < 52) model.sliceOrg(c - 48); cutI++; } };
  if (t < cutT) { go(1e9); cutI = 0; } go(t); cutT = t; }
$('bClr').addEventListener('click', () => { if (take) { take.pts = []; endTake(); } if (motion[tool]) { motion[tool] = null; sendMotion(tool); } armed = false; paintTool(); });
function recoil(dt) { for (let t = 0; t < NTOOL; t++) { if (!SPRING[t] || (down && tool === t) || motion[t]) continue; for (const ax of ['.x', '.y']) { const id = TOOLS[t] + ax, v = val(id); if (v !== 0) setP(id, Math.abs(v) < 0.004 ? 0 : v * Math.exp(-dt * 9)); } } }
$('bMend').addEventListener('click', () => { let any = false; for (let i = 0; i < 24; i++) if (model.mendRib(i)) any = true; if (any) sendBody(true); });
// reset: every control back to where it starts, the body whole again. It asks once more first.
{ const b = $('bReset'); let t = 0; b.addEventListener('click', () => { if (!t) { b.textContent = 'sure?'; b.setAttribute('aria-pressed', true); t = setTimeout(() => { t = 0; b.textContent = 'reset'; b.setAttribute('aria-pressed', false); }, 2500); return; } clearTimeout(t); t = 0; b.textContent = 'reset'; b.setAttribute('aria-pressed', false); post({ type: 'panic' }); held.clear(); paintKeys(); const p = {}; PDEF.forEach(d => { p[d[0]] = d[5]; }); restore({ p, dots: DOTS0(), motion: [], body: null }); presetName = 'init'; namePreset(); }); }
// the corner grip: drag it and the window follows (in the plugin and the app; a browser window has its own edge)
{ const gr = $('grip'); if (!NATIVE) gr.style.display = 'none'; let on = false, x0 = 0, y0 = 0, s0 = 1, tl = 0; gr.addEventListener('pointerdown', e => { gr.setPointerCapture(e.pointerId); on = true; x0 = e.screenX; y0 = e.screenY; s0 = SCALE; e.stopPropagation(); });
  gr.addEventListener('pointermove', e => { if (!on) return; const v = clamp(s0 + Math.max((e.screenX - x0) / 1280, (e.screenY - y0) / 830), 0.5, 3), now = performance.now(); if (Math.abs(v - SCALE) > 0.004 && now - tl > 50) { tl = now; SCALE = +v.toFixed(3); post({ type: 'scale', v: SCALE }); } });
  const up = () => { if (on) { on = false; paintMenu(); } }; gr.addEventListener('pointerup', up); gr.addEventListener('pointercancel', up); }

// ---------- keys: four octaves and a C, sliding with Z and X ----------
const keys = $('keys'), WHITE = [0, 2, 4, 5, 7, 9, 11], KEYMAP = { a: 0, w: 1, s: 2, e: 3, d: 4, f: 5, t: 6, g: 7, y: 8, h: 9, u: 10, j: 11, k: 12, o: 13, l: 14, p: 15, ';': 16 }; let kEls = [];
function buildKeys() { const W = 100 / 29; let h = ''; kEls = []; for (let i = 0; i < 29; i++) { const n = kbase + Math.floor(i / 7) * 12 + WHITE[i % 7]; h += '<i data-n="' + n + '" style="left:' + (i * W) + '%;width:' + W + '%"></i>'; if (i % 7 === 0) h += '<em style="left:calc(' + (i * W) + '% + 4px)">' + noteName(n) + '</em>'; }
  for (let i = 0; i < 28; i++) if ([0, 1, 3, 4, 5].includes(i % 7)) { const n = kbase + Math.floor(i / 7) * 12 + WHITE[i % 7] + 1; h += '<b data-n="' + n + '" style="left:' + ((i + 1) * W - W * 0.3) + '%;width:' + (W * 0.6) + '%"></b>'; } keys.innerHTML = h; paintKeys(); }
function paintKeys() { keys.querySelectorAll('i,b').forEach(k => k.classList.toggle('d', held.has(+k.dataset.n))); }
function noteOn(n, v) { if (!node) return; if (val('seq.run') >= 0.5) { post({ type: 'tr', n: n - 48 }); held.clear(); held.add(n); paintKeys(); return; } if (hold && held.has(n)) { noteOff(n, true); return; } post({ type: 'on', n, v: v === undefined ? 0.8 : v }); held.add(n); paintKeys(); }
function noteOff(n, force) { if (!node || val('seq.run') >= 0.5 || (hold && !force)) return; post({ type: 'off', n }); held.delete(n); paintKeys(); }
{ let cur = -1; const at = e => { const el = document.elementFromPoint(e.clientX, e.clientY); return el && el.dataset && el.dataset.n !== undefined && keys.contains(el) ? +el.dataset.n : -1; }, vel = e => { const r = keys.getBoundingClientRect(); return clamp(0.35 + 0.65 * (e.clientY - r.top) / r.height, 0.2, 1); };
  keys.addEventListener('pointerdown', e => { keys.setPointerCapture(e.pointerId); cur = at(e); if (cur >= 0) noteOn(cur, vel(e)); });
  keys.addEventListener('pointermove', e => { if (cur < 0 || !e.buttons) return; const n = at(e); if (n >= 0 && n !== cur) { if (!hold) noteOff(cur); cur = n; noteOn(n, vel(e)); } });
  const up = () => { if (cur >= 0) noteOff(cur); cur = -1; }; keys.addEventListener('pointerup', up); keys.addEventListener('pointercancel', up); }
const kd = {};
window.addEventListener('keydown', e => { if (e.target && e.target.tagName === 'INPUT') return; if (e.repeat || e.ctrlKey || e.metaKey || e.altKey) return; const k = e.key.toLowerCase();
  if (k === 'z' || k === 'x') { const nb = clamp(kbase + (k === 'z' ? -12 : 12), 12, 72); if (nb !== kbase) { kbase = nb; buildKeys(); } return; }
  if (k >= '1' && k <= '4' && page === 0) { pickTool(+k - 1); return; } if (k === ' ') { e.preventDefault(); setRun(val('seq.run') < 0.5); return; } if (k === 'escape') { if (menuOpen) toggleMenu(false); return; }
  if (KEYMAP[k] !== undefined && kd[k] === undefined) { e.preventDefault(); kd[k] = kbase + 12 + KEYMAP[k]; noteOn(kd[k], 0.8); } });
window.addEventListener('keyup', e => { const k = e.key.toLowerCase(); if (kd[k] !== undefined) { noteOff(kd[k]); delete kd[k]; } });
$('bHold').addEventListener('click', () => { hold = !hold; $('bHold').setAttribute('aria-pressed', hold); if (!hold) { for (const n of Array.from(held)) noteOff(n, true); } });
// quiet: everything stops. Notes, the sequence, the hold, and whatever is still ringing in the filters and delays.
$('bQuiet').addEventListener('click', () => { if (val('seq.run') >= 0.5) setP('seq.run', 0, true); if (typeof hold !== 'undefined' && hold) { hold = false; $('bHold').setAttribute('aria-pressed', false); } post({ type: 'panic' }); held.clear(); paintKeys(); });

// a button that was clicked does not keep the keyboard: the keys go on playing notes, and Space runs the sequence
document.addEventListener('pointerup', () => { const el = document.activeElement; if (el && el.tagName === 'BUTTON') el.blur(); });

// ---------- pages ----------
const PAGES = ['body', 'seq', 'fx'], TABS = ['tBody', 'tSeq', 'tFx'];
function showPage(i) { page = i; PAGES.forEach((p, k) => $(p).classList.toggle('on', k === i)); TABS.forEach((t, k) => $(t).setAttribute('aria-pressed', k === i)); sizeAll(); stale = true; }
TABS.forEach((t, i) => $(t).addEventListener('click', () => showPage(i)));

// ---------- sequence: a black chart, four bars, a dot is a note ----------
[['dens', 'density'], ['range', 'range'], ['drift', 'drift'], ['memory', 'memory'], ['center', 'centre'], ['gate', 'gate'], ['accent', 'accent'], ['ratchet', 'ratchet'], ['jitter', 'jitter']].forEach(a => slider($('chs'), 'seq.' + a[0], a[1]));
seg('feel', 'seq.feel', FEELN); seg('lock', 'seq.lock', LOCKN); seg('autoSeg', 'seq.auto', ['manual', 'auto']); seg('clockSeg', 'seq.clock', ['own', 'host']); if (!NATIVE) $('clockSeg').style.visibility = 'hidden';
function setRun(on) { setP('seq.run', on ? 1 : 0, true); post({ type: 'tr', n: 0 }); if (!on) post({ type: 'panic' }); held.clear(); paintKeys(); }
$('bRun').addEventListener('click', () => setRun(val('seq.run') < 0.5));
rep($('tpDn'), e => setP('seq.tempo', val('seq.tempo') - (e.shiftKey ? 10 : 1), true)); rep($('tpUp'), e => setP('seq.tempo', val('seq.tempo') + (e.shiftKey ? 10 : 1), true));
rep($('rtDn'), e => setP('seq.root', val('seq.root') - (e.shiftKey ? 12 : 1), true)); rep($('rtUp'), e => setP('seq.root', val('seq.root') + (e.shiftKey ? 12 : 1), true));
$('bScale').addEventListener('click', e => setP('seq.scale', (Math.round(val('seq.scale')) + (e.shiftKey ? 6 : 1)) % 7, true));
$('bNew').addEventListener('click', () => post({ type: 'seqNew' })); $('bMut').addEventListener('click', () => post({ type: 'seqMut' }));
$('bWipe').addEventListener('click', () => { dots[selBar] = []; sendDots(selBar); });
$('bars').innerHTML = [0, 1, 2, 3].map(b => '<div class="bar" data-b="' + b + '">' + (b ? '<div class="r"><span>bar ' + (b + 1) + '</span><button class="sw" data-k="on" id="bO' + b + '">on</button></div>' : '') + '<div class="r"><span>rate</span><button data-k="rate" data-d="-1">−</button><b id="bR' + b + '"></b><button data-k="rate" data-d="1">+</button></div><div class="r"><span>length</span><button data-k="len" data-d="-1">−</button><b id="bL' + b + '"></b><button data-k="len" data-d="1">+</button></div></div>').join('');
$('bars').addEventListener('pointerdown', e => e.stopPropagation());
$('bars').addEventListener('click', e => { const bt = e.target.closest('button'), bar = e.target.closest('.bar'); if (!bar) return; selBar = +bar.dataset.b; if (bt) { const id = 'bar' + (selBar + 1) + '.' + bt.dataset.k; if (bt.dataset.k === 'on') setP(id, val(id) >= 0.5 ? 0 : 1, true); else setP(id, val(id) + +bt.dataset.d, true); } });
{ let last = ''; PAINT.push(() => { const s = [val('seq.run'), val('seq.tempo'), val('seq.root'), val('seq.scale'), 0, 1, 2, 3].join() + [1, 2, 3, 4].map(b => val('bar' + b + '.rate') + '/' + val('bar' + b + '.len')).join() + [2, 3, 4].map(b => val('bar' + b + '.on')).join(); if (s === last) return; last = s;
  $('bRun').setAttribute('aria-pressed', val('seq.run') >= 0.5); $('bRun').textContent = val('seq.run') >= 0.5 ? 'stop' : 'run'; $('rTempo').textContent = Math.round(val('seq.tempo')); $('rRoot').textContent = noteName(Math.round(val('seq.root'))); $('bScale').textContent = SCALEN[Math.round(val('seq.scale'))];
  for (let b = 0; b < 4; b++) { $('bR' + b).textContent = RATEN[Math.round(val('bar' + (b + 1) + '.rate'))]; $('bL' + b).textContent = Math.round(val('bar' + (b + 1) + '.len')); if (b) { const on = val('bar' + (b + 1) + '.on') >= 0.5; $('bO' + b).setAttribute('aria-pressed', on); $('bO' + b).textContent = on ? 'on' : 'off'; $('bO' + b).closest('.bar').classList.toggle('off', !on); } } }); }
const sc = $('sc'), sg = sc.getContext('2d'), chart = $('chart'); let sW = 2, sH = 2, sD = 1, hov = null, grab = null;
const cg = () => { const x0 = 44 * sD, x1 = sW - 176 * sD; return { x0, x1, rh: sH / 4, cx: c => x0 + (x1 - x0) * c / 256 }; };
function chartAt(e) { const r = sc.getBoundingClientRect(), x = (e.clientX - r.left) / r.width * sW, y = (e.clientY - r.top) / r.height * sH, G = cg(), bar = clamp(Math.floor(y / G.rh), 0, 3); let cell = Math.round((x - G.x0) / (G.x1 - G.x0) * 256); if (e.shiftKey) cell = Math.round(cell / 16) * 16; return { bar, cell: clamp(cell, 0, 255), inside: x > G.x0 - 8 * sD && x < G.x1 + 8 * sD }; }
const nearDot = (bar, cell) => { let bi = -1, bd = 4; dots[bar].forEach((c, i) => { const d = Math.abs(c - cell); if (d < bd) { bd = d; bi = i; } }); return bi; };
chart.addEventListener('pointerdown', e => { const a = chartAt(e); if (!a.inside) return; chart.setPointerCapture(e.pointerId); selBar = a.bar; let i = nearDot(a.bar, a.cell), fresh = false; if (i < 0) { if (dots[a.bar].length >= 64 || dots[a.bar].indexOf(a.cell) >= 0) return; dots[a.bar].push(a.cell); fresh = true; } const cell = fresh ? a.cell : dots[a.bar][i]; grab = { bar: a.bar, cell, moved: fresh, fresh }; dots[a.bar].sort((p, q) => p - q); sendDots(a.bar); });
chart.addEventListener('pointermove', e => { const a = chartAt(e); hov = a.inside ? a : null; if (!grab) return; const c = a.cell, d = dots[grab.bar]; if (c === grab.cell || d.indexOf(c) >= 0) return; const i = d.indexOf(grab.cell); if (i < 0) return; d[i] = c; grab.cell = c; grab.moved = true; d.sort((p, q) => p - q); sendDots(grab.bar); });
function chartUp() { if (grab && !grab.moved) { const d = dots[grab.bar], i = d.indexOf(grab.cell); if (i >= 0) { d.splice(i, 1); sendDots(grab.bar); } } grab = null; }
chart.addEventListener('pointerup', chartUp); chart.addEventListener('pointercancel', chartUp); chart.addEventListener('pointerleave', () => { hov = null; });
function drawChart() { const g = sg, G = cg(), D = sD, auto = val('seq.auto') >= 0.5, run = viz.run || val('seq.run') >= 0.5; g.setTransform(1, 0, 0, 1, 0, 0); g.fillStyle = '#060607'; g.fillRect(0, 0, sW, sH); g.lineCap = 'round';
  for (let b = 0; b < 4; b++) { const y0 = b * G.rh, mid = y0 + G.rh / 2, len = Math.round(val('bar' + (b + 1) + '.len')), end = len * 16, st = G.rh * 0.34 / 14, live = run && viz.sb === b, off = b > 0 && val('bar' + (b + 1) + '.on') < 0.5; g.globalAlpha = off ? 0.28 : 1;
    g.fillStyle = b === selBar ? '#f1f1f3' : '#77777e'; g.font = 'italic ' + Math.round(26 * D) + 'px Newsreader, serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(String(b + 1), 20 * D, mid);
    g.strokeStyle = '#2c2c31'; g.lineWidth = D; g.beginPath(); for (let k = -2; k <= 2; k++) { const y = Math.round(mid + k * G.rh * 0.15) + 0.5; g.moveTo(G.x0, y); g.lineTo(G.cx(end), y); } g.stroke();
    g.strokeStyle = '#19191c'; g.beginPath(); for (let k = -2; k <= 2; k++) { const y = Math.round(mid + k * G.rh * 0.15) + 0.5; g.moveTo(G.cx(end), y); g.lineTo(G.x1, y); } g.stroke();
    for (let q = 0; q <= 16; q++) { const x = Math.round(G.cx(q * 16)) + 0.5, beat = q % 4 === 0; g.strokeStyle = q * 16 > end ? '#1c1c20' : beat ? '#5c5c63' : '#34343a'; g.lineWidth = D; g.beginPath(); g.moveTo(x, mid - G.rh * (beat ? 0.36 : 0.3)); g.lineTo(x, mid + G.rh * (beat ? 0.36 : 0.3)); g.stroke(); }
    if (b < 3) { g.strokeStyle = '#1e1e22'; g.beginPath(); g.moveTo(0, Math.round(y0 + G.rh) + 0.5); g.lineTo(sW, Math.round(y0 + G.rh) + 0.5); g.stroke(); }
    if (hov && hov.bar === b && !auto) { g.strokeStyle = '#8f8f97'; g.lineWidth = D; g.beginPath(); for (let c = Math.max(0, hov.cell - 14); c <= Math.min(255, hov.cell + 14); c++) { const x = Math.round(G.cx(c)) + 0.5, k = 1 - Math.abs(c - hov.cell) / 15; g.moveTo(x, mid + G.rh * 0.4); g.lineTo(x, mid + G.rh * 0.4 - (c % 16 === 0 ? 9 : c % 4 === 0 ? 6 : 3.5) * D * k); } g.stroke();
      g.strokeStyle = '#f1f1f3'; g.globalAlpha = 0.5; g.beginPath(); g.arc(G.cx(hov.cell), mid, 6 * D, 0, 6.2832); g.stroke(); g.globalAlpha = 1; }
    const n = auto ? 16 : dots[b].length; for (let i = 0; i < n; i++) { const c = auto ? i * 16 : dots[b][i], mi = b * 64 + i, deg = viz.ph ? viz.ph[mi] : -100, known = deg > -99, on = auto ? (viz.on ? viz.on[mi] : 0) : 1, x = G.cx(c), y = known ? mid - clamp(deg, -15, 15) * st : mid, now = live && viz.si === mi, past = c >= end;
      if (known && !past) { g.strokeStyle = '#4a4a51'; g.lineWidth = D; g.beginPath(); g.moveTo(x, mid); g.lineTo(x, y); g.stroke(); }
      if (now) { g.save(); g.filter = 'blur(' + (5 * D).toFixed(1) + 'px)'; g.fillStyle = '#e0414f'; g.beginPath(); g.arc(x, y, 10 * D, 0, 6.2832); g.fill(); g.restore(); }
      g.globalAlpha = past ? 0.22 : auto && !on && known ? 0.3 : 1; g.fillStyle = now ? '#ff5d6a' : '#f4f4f6'; g.strokeStyle = '#f4f4f6'; g.lineWidth = 1.3 * D; g.beginPath(); g.arc(x, y, (now ? 5.6 : known ? 4.4 : 3.6) * D, 0, 6.2832); if (known && (on || !auto)) g.fill(); else g.stroke(); g.globalAlpha = 1; }
    if (auto) { g.globalAlpha = 0.25; g.fillStyle = '#f4f4f6'; for (const c of dots[b]) { g.beginPath(); g.arc(G.cx(c), mid + G.rh * 0.4, 1.6 * D, 0, 6.2832); g.fill(); } g.globalAlpha = 1; }
    if (live) { const x = G.cx(viz.sc); g.strokeStyle = '#e0414f'; g.lineWidth = 1.5 * D; g.beginPath(); g.moveTo(x, y0 + 8 * D); g.lineTo(x, y0 + G.rh - 8 * D); g.stroke(); } } }

// ---------- fx: three thin layers ----------
const FX = [['voc', 'Material', 'A vocoder with the tone as its carrier. Forty-eight bands take the tone\u2019s own colour off and put a material\u2019s on: bone, gut or glass.', [['source', 'material'], ['depth', 'depth'], ['shift', 'formant'], ['rate', 'motion'], ['mix', 'amount']]],
  ['cry', 'Crystal', 'Grains cut from a delay and replayed at another pitch, through a narrow band, a coarse clock and a worn echo chip.', [['time', 'time'], ['pitch', 'pitch'], ['fb', 'feedback'], ['crush', 'crush'], ['band', 'band'], ['mix', 'amount']]],
  ['comb', 'Skin', 'One short tuned echo: a taut surface the sound rings against.', [['tune', 'tune'], ['fb', 'ring'], ['damp', 'damp'], ['mix', 'amount']]]];
$('fx').innerHTML = FX.map(f => '<div class="fxb"><div class="hd"><div class="lab">' + f[1] + '</div><button class="tog" id="on_' + f[0] + '" aria-label="' + f[1] + ' on"></button></div><canvas id="c_' + f[0] + '"></canvas><p>' + f[2] + '</p><div class="box" id="b_' + f[0] + '"></div></div>').join('');
$('fx').insertAdjacentHTML('beforeend', '<div class="fxb room"><div class="hd"><div class="lab">cavity</div></div><div class="box"><div class="seg" id="cavMode" style="margin-bottom:5px"></div><div id="cvs"></div></div><div class="hd"><div class="lab">swell</div><button class="tog" id="swOn" aria-label="swell on"></button></div><div class="box"><div id="sws"></div></div><div class="hd"><div class="lab">squish</div><div class="lab" id="rGr" style="width:70px;text-align:right;color:var(--dim);white-space:nowrap;margin-left:auto;margin-right:8px"></div><button class="tog" id="cpOn" aria-label="squish on"></button></div><div class="box"><div id="cps"></div></div></div>');
seg('cavMode', 'cav.mode', ['note', 'scale', 'fixed']); ['amount', 'ring', 'tilt', 'membrane', 'tube', 'air', 'dampen'].forEach(n => slider($('cvs'), 'cav.' + n, n));
toggle($('swOn'), 'sw.on'); [['rate', 'rate'], ['depth', 'depth'], ['colour', 'colour'], ['glass', 'glass'], ['motion', 'motion'], ['mix', 'amount']].forEach(a => slider($('sws'), 'sw.' + a[0], a[1]));
toggle($('cpOn'), 'comp.on'); [['squish', 'squish'], ['rel', 'release'], ['mix', 'amount']].forEach(a => slider($('cps'), 'comp.' + a[0], a[1]));
FX.forEach(f => { toggle($('on_' + f[0]), f[0] + '.on'); f[3].forEach(a => slider($('b_' + f[0]), f[0] + '.' + a[0], a[1])); });
const fxC = FX.map(f => $('c_' + f[0])); let fxT = 0; const grains = [];
// the three materials' spectra, as the engine holds them, for the picture
const MAT = [0, 1, 2].map(k => { const MF = [[240, 662, 1296, 2143], [700, 1220, 2600, 3400], [520, 827, 1113, 1378, 1643, 1898, 2158, 2740, 3328, 4212, 5356, 7020]][k], MA = [[1, 0.8, 0.55, 0.35], [1, 0.7, 0.45, 0.2], [0.7, 0.8, 0.9, 1, 0.9, 1, 0.8, 0.9, 0.7, 0.8, 0.6, 0.6]][k], sg = [0.24, 0.14, 0.085][k], a = new Float64Array(80); let sq = 0;
  for (let i = 0; i < 80; i++) { const f = 90 * Math.pow(100, (i - 16) / 47); let g = [0.05, 0.04, 0.03][k]; MF.forEach((m, j) => { const d = Math.log2(f / m) / sg; g += MA[j] * Math.exp(-0.5 * d * d); }); g *= k === 0 ? 1 / (1 + (f / 2500) ** 2) : k === 1 ? 1 / (1 + (f / 4500) ** 2) : f / (f + 300); a[i] = g; if (i >= 16 && i < 64) sq += g * g; } const nm = 1 / Math.sqrt(sq / 48); return a.map(v => v * nm); });
function drawFx(dt) { fxT += dt; const D = sD;
  { const c = fxC[0], g = c.getContext('2d'), W = c.width, H = c.height, on = val('voc.on') >= 0.5, src = val('voc.source'), sh = val('voc.shift') * 12, dep = val('voc.depth'), mo = Math.min(1, val('voc.rate') * 4) * 1.6, vt = fxT * 0.05 * Math.pow(40, val('voc.rate')), w0 = clamp(1 - src, 0, 1), w1 = clamp(1 - Math.abs(src - 1), 0, 1), w2 = clamp(src - 1, 0, 1); g.clearRect(0, 0, W, H);
    for (let i = 0; i < 48; i++) { const q = clamp(i - sh + mo * (Math.sin(6.2832 * vt * 0.13 + i * 0.21) + 0.55 * Math.sin(6.2832 * vt * 0.31 - i * 0.47)) + 16, 0, 78.99), i0 = Math.floor(q), f = q - i0, M = w0 * (MAT[0][i0] + (MAT[0][i0 + 1] - MAT[0][i0]) * f) + w1 * (MAT[1][i0] + (MAT[1][i0 + 1] - MAT[1][i0]) * f) + w2 * (MAT[2][i0] + (MAT[2][i0 + 1] - MAT[2][i0]) * f);
      const e = clamp(0.62 + 0.13 * dep * Math.log2(M), 0.03, 1), lit = viz.bands && on ? clamp(0.3 + 0.14 * Math.log2(viz.bands[i] + 0.01), 0, 1) : 0;
      const x = (10 + i * (W / D - 20) / 48) * D, h = (8 + e * (H / D - 40)) * D; g.fillStyle = on ? (i % 2 ? '#a9b4c8' : '#c9d2e2') : '#3d3a47'; g.globalAlpha = on ? 0.3 + 0.7 * lit : 1; g.fillRect(x, H - 14 * D - h, Math.max(1, (W / D - 20) / 48 - 2) * D, h); } g.globalAlpha = 1; }
  { const c = fxC[1], g = c.getContext('2d'), W = c.width, H = c.height, on = val('cry.on') >= 0.5, time = val('cry.time'), pit = val('cry.pitch'), fb = val('cry.fb'), cr = val('cry.crush'); g.clearRect(0, 0, W, H); g.strokeStyle = '#33303c'; g.lineWidth = D; g.beginPath(); g.moveTo(14 * D, H / 2); g.lineTo(W - 14 * D, H / 2); g.stroke();
    if (on && Math.random() < dt * (2 + 6 / (0.2 + time))) grains.push({ x: 0, y: (Math.random() - 0.5) * 0.25, gen: 0 }); for (let i = grains.length - 1; i >= 0; i--) { const q = grains[i]; q.x += dt / (0.6 + time * 1.6); if (q.x > 1) { if (q.gen < 5 && Math.random() < fb) { q.x = 0; q.gen++; q.y -= pit / 12 * 0.16; } else grains.splice(i, 1); } } if (grains.length > 80) grains.splice(0, grains.length - 80);
    const step = 2 + Math.round(cr * 16); for (const q of grains) { let x = 14 + q.x * (W / D - 28); x = Math.round(x / step) * step; const y = H / D / 2 + clamp(q.y, -0.42, 0.42) * (H / D), a = Math.sin(Math.PI * q.x) * Math.pow(0.75, q.gen); g.fillStyle = q.gen ? '#e0414f' : '#eef0f4'; g.globalAlpha = a; g.beginPath(); g.moveTo(x * D, (y - 6) * D); g.lineTo((x + 4) * D, y * D); g.lineTo(x * D, (y + 6) * D); g.lineTo((x - 4) * D, y * D); g.fill(); } g.globalAlpha = 1; }
  { const c = fxC[2], g = c.getContext('2d'), W = c.width, H = c.height, on = val('comb.on') >= 0.5, f0 = val('comb.tune'), fb = val('comb.fb'), dm = val('comb.damp'); g.clearRect(0, 0, W, H); g.strokeStyle = on ? '#d8404a' : '#4a4553'; g.lineWidth = 1.4 * D; g.beginPath();
    for (let x = 0; x <= W; x += 2) { const f = 30 * Math.pow(600, x / W), ph = 6.2832 * f / f0, r = fb * (1 - dm * 0.7 * clamp(Math.log2(f / 30) / 9, 0, 1)), m = 1 / Math.sqrt(1 + r * r - 2 * r * Math.cos(ph)), y = H - 16 * D - clamp(Math.log10(m + 1e-6) * 0.62 + 0.3, 0, 1) * (H - 34 * D); if (x) g.lineTo(x, y); else g.moveTo(x, y); } g.stroke(); } }

// the filter's small screen: the three linked filters as the curve they make together
const fd = $('fd'), fg = fd.getContext('2d'); let fdKey = '';
function drawFilter() { const f = viz.sis ? viz.sis[0] : val('sis.freq'), sp = viz.sis ? viz.sis[1] : val('sis.span'), q = val('sis.q'), md = Math.round(val('sis.mode')), mix = val('sis.mix'), key = [f.toFixed(0), sp.toFixed(2), q, md, mix, fd.width].join(); if (key === fdKey) return; fdKey = key;
  const W = fd.width, H = fd.height, D = W / fd.clientWidth || 1, g = fg, Q = q > 0 ? 0.7 + q * q * 22 : 0.7, k = Math.pow(2, sp * 3), X = hz => (Math.log2(hz / 30) / Math.log2(16000 / 30)) * W;
  const lp = (x, c) => 1 / Math.sqrt(Math.pow(1 - x * x / (c * c), 2) + Math.pow(x / (c * Q), 2)), bp = (x, c) => (x / (c * Q)) * lp(x, c) * Math.min(Q, 3), hp = (x, c) => (x * x / (c * c)) * lp(x, c);
  g.clearRect(0, 0, W, H); g.strokeStyle = '#33303c'; g.lineWidth = D; g.beginPath(); for (const hz of [100, 1000, 10000]) { g.moveTo(X(hz), 6 * D); g.lineTo(X(hz), H - 6 * D); } g.stroke();
  g.fillStyle = 'rgba(216,64,74,.8)'; for (const c of md === 1 ? [f / k, f, f * k] : md === 0 ? [f, f * k] : [f / k, f]) g.fillRect(X(clamp(c, 30, 16000)) - D, H - 9 * D, 2 * D, 5 * D);
  g.strokeStyle = mix > 0.02 ? '#e9e6ea' : '#5a5664'; g.lineWidth = 1.4 * D; g.beginPath(); for (let x = 0; x <= W; x += 2) { const hz = 30 * Math.pow(16000 / 30, x / W); let m = md === 0 ? lp(hz, f) * lp(hz, f * k) : md === 2 ? hp(hz, f / k) * hp(hz, f) : bp(hz, f / k) + bp(hz, f) + bp(hz, f * k); if (q < 0) m = m * (1 + q) - q; m = 1 - mix + mix * m;
    const y = H - 12 * D - clamp((20 * Math.log10(m + 1e-5) + 36) / 60, 0, 1) * (H - 20 * D); if (x) g.lineTo(x, y); else g.moveTo(x, y); } g.stroke(); }

// ---------- presets, MIDI, window ----------
const FAC = (name, o, d, body) => ({ name, o, d, body }), RB = (...i) => { const m = new Array(24).fill(0), by = new Array(24).fill(0); i.forEach(k => { const r = Math.abs(k); m[r] = 1; by[r] = k < 0 ? -0.7 : 0.6; }); return { ribs: m, by }; }, FACTORY = [FAC('Flesh', {}),
  FAC('Knuckle', { tissue: 4, 'snap.r': 0.05, 'snap.x': 0.6, 'snap.y': -0.3, 'body.r': 0.1, 'body.y': 0.25, fold: 0.35, 'bone.mallet': 0.8, 'bone.flow': 0.6, 'sis.mode': 1, 'sis.freq': 1800, 'sis.q': 0.5, 'sw.on': 0, 'comp.on': 1, 'comp.squish': 0.6 }, null, RB(-6, -9, -13)),
  FAC('Sinew', { tissue: 1, 'sis.mix': 0.25, 'cav.amount': 0.1, 'sw.on': 0 }),
  FAC('Cello Break', { tissue: 2, 'snap.r': 0.85, 'body.r': 0.45, sub: 0.5, 'bone.flow': 0.35, 'bone.bow': 0.6, 'cav.amount': 0.45, 'cav.ring': 0.6 }, null, RB(16, 19, 21)),
  FAC('Marrow Drone', { tissue: 2, 'snap.r': 1, 'snap.y': 0.6, 'body.r': 0.5, 'body.y': -0.35, sub: 0.6, 'throb.r': 0.45, 'throb.x': -0.6, 'sis.freq': 700, 'sis.span': 0.7, 'sis.q': 0.3, 'sis.fm': 0.25, 'cav.amount': 0.6, 'cav.ring': 0.7, 'cav.tube': 0.5, 'sw.rate': 0.05, 'sw.depth': 0.8, 'sw.mix': 0.6, drift: 0.45 }),
  FAC('Throat', { tissue: 0, 'snap.r': 0.8, 'body.r': 0.5, 'body.y': 0.1, 'body.x': -0.3, 'sis.mode': 1, 'sis.freq': 900, 'sis.span': 0.6, 'sis.q': 0.6, 'sis.mix': 0.8, 'throb.r': 0.4, 'throb.y': 0.4, 'cav.mode': 1, 'cav.amount': 0.5, drift: 0.35 }),
  FAC('Blister Pop', { tissue: 5, 'snap.r': 0.2, 'body.r': 0.5, 'body.y': 0.4, 'ves.pressure': 0.85, 'ves.viscous': 0.35, 'ves.pulp': 0.7, 'cav.membrane': 0.6, 'voc.on': 1, 'voc.source': 1, 'voc.mix': 0.4 }),
  FAC('Glass Rib', { tissue: 3, 'snap.r': 0.5, 'body.r': 0, 'body.x': 0.85, 'body.y': 0.15, fold: 0.1, colour: 0.8, ring: 0.6, 'sis.mode': 2, 'sis.freq': 500, 'sis.mix': 0.5, 'sw.glass': 0.9, 'sw.colour': 0.75, 'sw.motion': 0.8, 'sw.rate': 0.4, 'cry.on': 1, 'cry.pitch': 12, 'cry.time': 0.38, 'cry.fb': 0.6, 'cry.mix': 0.35 }),
  FAC('Offal Choir', { tissue: 6, 'snap.r': 0.9, 'snap.y': 0.5, 'body.r': 0.55, 'throb.r': 0.6, 'throb.y': 0.5, 'sis.mode': 1, 'sis.span': 0.8, 'sis.q': 0.45, 'cav.mode': 1, 'cav.amount': 0.8, 'cav.ring': 0.65, drift: 0.6, spread: 0.9, 'comb.on': 1, 'comb.tune': 110, 'comb.fb': 0.7, 'comb.mix': 0.25 }),
  FAC('Paper Lung', { tissue: 7, 'snap.r': 0.75, 'body.r': 1, 'body.y': -0.2, sub: 0.5, 'cav.air': 0.7, 'cav.membrane': 0.8, 'cav.dampen': 0.5, 'throb.x': -0.7, 'throb.r': 0.5, 'sis.freq': 1100, 'sis.q': -0.5, 'sw.rate': 0.08, 'sw.mix': 0.6 }),
  FAC('Bone Saw', { tissue: 4, 'snap.r': 0.6, 'body.r': 1, 'body.y': 0.6, fold: 0.7, colour: 0.75, 'sis.freq': 1500, 'sis.q': 0.7, 'sis.fm': 0.5, 'sis.span': 0.3, 'comp.on': 1, 'comp.squish': 0.75, 'comp.rel': 0.3 }),
  FAC('Marrow', { tissue: 4, 'snap.r': 0.45, 'body.r': 0.2, 'voc.on': 1, 'voc.source': 0, 'voc.depth': 0.9, 'voc.rate': 0.7, 'voc.mix': 0.6, 'cry.on': 1, 'cry.pitch': 7, 'cry.time': 0.5, 'cry.crush': 0.55, 'cry.mix': 0.3 }, null, RB(4, 11)),
  FAC('Cartilage Bounce', { tissue: 3, 'snap.r': 0.15, 'snap.x': 0.4, 'body.r': 0.3, 'body.y': 0.1, 'bone.flow': 0.7, 'seq.tempo': 112, 'seq.scale': 3, 'seq.root': 43, 'seq.range': 0.5, 'seq.gate': 0.35, 'seq.accent': 0.6, 'bar2.rate': 4, 'bar4.rate': 2, 'bar4.len': 12, 'comp.on': 1 }, [[0, 48, 96, 128, 176, 224], [0, 32, 64, 96, 128, 160, 192, 224], [0, 48, 96, 128, 176, 224], [0, 24, 48, 96, 144, 168]], RB(-8, -15)),
  FAC('Splinter Run', { tissue: 4, 'snap.r': 0.1, 'body.r': 0.15, 'body.y': 0.3, 'seq.auto': 1, 'seq.tempo': 132, 'seq.dens': 0.75, 'seq.range': 0.65, 'seq.drift': 0.5, 'seq.memory': 0.6, 'seq.feel': 2, 'seq.ratchet': 0.35, 'seq.gate': 0.3, 'bone.bow': 0.7, 'cry.on': 1, 'cry.pitch': -12, 'cry.time': 0.23, 'cry.mix': 0.3, 'bar3.rate': 5 }, null, RB(-2, 7, -12, 17)),
  FAC('Glass Skin', { tissue: 5, 'snap.r': 0.95, 'body.r': 0.6, 'voc.on': 1, 'voc.source': 2, 'voc.depth': 0.8, 'voc.shift': 0.25, 'voc.mix': 0.7, 'comb.on': 1, 'comb.tune': 330, 'comb.fb': 0.5, 'comb.mix': 0.25, 'ves.pulp': 0.75 })];
const KEEP = { 'seq.run': 1, 'seq.clock': 1 };
function snapshot() { const p = {}; PDEF.forEach((d, i) => { if (!KEEP[d[0]]) p[d[0]] = +P[i].toFixed(5); }); return JSON.stringify({ flesh: 2, p, dots, motion, body: model.masks() }); }
function restore(json) { let o; try { o = typeof json === 'string' ? JSON.parse(json) : json; } catch (e) { return; } if (!o || !o.p) return; PDEF.forEach(d => { if (!KEEP[d[0]]) setP(d[0], o.p[d[0]] === undefined ? d[5] : +o.p[d[0]]); });
  for (let b = 0; b < 4; b++) { dots[b] = Array.isArray(o.dots && o.dots[b]) ? o.dots[b].map(x => x | 0).filter(x => x >= 0 && x < 256).slice(0, 64).sort((p, q) => p - q) : DOTS0()[b]; sendDots(b); }
  for (let t = 0; t < NTOOL; t++) { const m = o.flesh !== 1 && o.motion && o.motion[t]; motion[t] = m && m.pts && m.pts.length > 3 ? { len: +m.len, pts: m.pts.slice(0, 1024) } : null; sendMotion(t); } model.setMasks(o.body); sendBody(true); post({ type: 'seqNew' }); paintTool(); stale = true; }
function loadFactory(i) { const f = FACTORY[i], p = {}; PDEF.forEach(d => { p[d[0]] = f.o[d[0]] === undefined ? d[5] : f.o[d[0]]; }); restore({ p, dots: f.d || DOTS0(), motion: [], body: f.body }); presetName = f.name; namePreset(); }
const namePreset = () => { $('pnm').textContent = presetName || '—'; if (NATIVE) post({ type: 'name', name: presetName }); };
const local = { get(k) { try { return JSON.parse(localStorage.getItem(k) || '{}') || {}; } catch (e) { return {}; } }, put(k, o) { try { localStorage.setItem(k, JSON.stringify(o)); } catch (e) {} } };
if (!NATIVE) { userPresets = Object.keys(local.get('flesh.presets')).sort(); CC = local.get('flesh.cc'); }
function presetSave(name) { name = name.trim().slice(0, 60); if (!name) return; presetName = name; if (NATIVE) post({ type: 'presetSave', name, json: snapshot() }); else { const o = local.get('flesh.presets'); o[name] = snapshot(); local.put('flesh.presets', o); userPresets = Object.keys(o).sort(); } namePreset(); paintMenu(); }
function presetLoad(name) { if (NATIVE) { post({ type: 'presetLoad', name }); return; } const o = local.get('flesh.presets'); if (o[name]) { restore(o[name]); presetName = name; namePreset(); paintMenu(); } }
async function midiOn() { try { midi = await navigator.requestMIDIAccess(); const hook = () => { for (const inp of midi.inputs.values()) inp.onmidimessage = onMidi; }; hook(); midi.onstatechange = hook; learnMsg = midi.inputs.size ? midi.inputs.size + ' MIDI input' + (midi.inputs.size > 1 ? 's' : '') + ' found' : 'no MIDI input found yet'; } catch (e) { learnMsg = 'MIDI is not available here'; } paintMenu(); }
function onMidi(e) { const d = e.data, st = d[0] & 0xf0; if (st === 0x90 && d[2] > 0) noteOn(d[1], d[2] / 127); else if (st === 0x80 || (st === 0x90 && d[2] === 0)) noteOff(d[1]);
  else if (st === 0xb0 && d[1] < 120) { if (learnOn === 2 && learnId) { for (const k in CC) if (CC[k] === d[1]) delete CC[k]; CC[learnId] = d[1]; local.put('flesh.cc', CC); learnMsg = 'cc ' + d[1] + ' now moves ' + learnId; learnOn = 0; learnId = ''; stale = true; paintMenu(); } else for (const id in CC) if (CC[id] === d[1]) set01(id, d[2] / 127); } }
function learnPick(id) { learnOn = 2; learnId = id; learnMsg = 'now move a MIDI control for ' + id; if (NATIVE) post({ type: 'learn', id }); stale = true; $('pnm').textContent = presetName || '—'; toggleMenu(true); }
function toggleMenu(on) { menuOpen = on === undefined ? !menuOpen : on; $('menu').classList.toggle('on', menuOpen); $('bMenu').setAttribute('aria-pressed', menuOpen); if (menuOpen) paintMenu(); }
$('bMenu').addEventListener('click', () => toggleMenu());
function paintMenu() { if (!menuOpen) return; const ids = Object.keys(CC).sort(), cur = document.activeElement && document.activeElement.id === 'pname' ? document.activeElement.value : null;
  $('menu').innerHTML = '<div class="lab">save this sound</div><div style="display:flex;gap:6px;margin:6px 0 10px"><input id="pname" maxlength="60" placeholder="name" value="' + esc(cur === null ? presetName : cur) + '"><button class="chip sm" id="pSave" style="height:30px">save</button></div>' +
    (userPresets.length ? '<div class="lab">yours</div>' + userPresets.map(n => '<div class="it"><button class="it pl" data-u="' + esc(n) + '" style="border:0">' + esc(n) + '</button><button class="px lab" data-n="' + esc(n) + '" style="margin-left:auto;padding:0 6px" aria-label="delete ' + esc(n) + '">×</button></div>').join('') : '') +
    '<div class="lab" style="margin-top:10px">factory</div>' + FACTORY.map((f, i) => '<button class="it" data-f="' + i + '">' + f.name + '<span>' + TISSUES[f.o.tissue === undefined ? PDEF[PIDX.tissue][5] : f.o.tissue][0] + '</span></button>').join('') +
    (NATIVE ? '<button class="chip sm" id="pFolder" style="margin-top:10px;width:100%">show the preset folder</button><div class="lab" style="margin-top:12px">window</div><div class="seg" style="margin-top:6px">' + [0.75, 1, 1.25, 1.5, 2].map(v => '<button data-v="' + v + '" aria-pressed="' + (Math.abs(SCALE - v) < 0.01) + '">' + Math.round(v * 100) + '</button>').join('') + '</div>' : '') +
    '<div class="lab" style="margin-top:12px">midi controls</div>' + (NATIVE || midi ? '<button class="chip sm" id="mLearn" aria-pressed="' + !!learnOn + '" style="margin-top:6px;width:100%;height:30px">' + (learnOn === 1 ? 'move something on screen…' : learnOn === 2 ? 'move a MIDI control…' : 'learn a control') + '</button>' : '<button class="chip sm" id="mOn" style="margin-top:6px;width:100%;height:30px">turn MIDI on</button>') +
    '<div style="font:500 10.5px Inter Tight;color:var(--hot);min-height:14px;margin:6px 0">' + esc(learnMsg) + '</div>' + ids.map(id => '<div class="it" style="font-size:14px">' + esc(id) + '<span>cc ' + CC[id] + '</span><button class="px lab" data-id="' + esc(id) + '" style="padding:0 6px" aria-label="forget">×</button></div>').join('') + (ids.length ? '<button class="chip sm" id="mForget" style="margin-top:8px;width:100%">forget all controls</button>' : '') +
    '<div style="font:500 10px Inter Tight;color:var(--dim);margin-top:10px;line-height:1.5">Z and X slide the keys an octave. 1 to 4 pick a tool. Space runs the sequence. Shift is fine control; double-click returns a control to where it started.' + (VERSION ? '<br>flesh ' + esc(VERSION) : '') + '</div>'; }
$('menu').addEventListener('keydown', e => { if (e.target.id === 'pname' && e.key === 'Enter') presetSave(e.target.value); e.stopPropagation(); });
$('menu').addEventListener('click', e => { const t = e.target.closest('button'); if (!t) return;
  if (t.id === 'pSave') presetSave($('pname').value); else if (t.dataset.f !== undefined) { loadFactory(+t.dataset.f); paintMenu(); } else if (t.dataset.u !== undefined) presetLoad(t.dataset.u);
  else if (t.dataset.n !== undefined) { if (NATIVE) post({ type: 'presetDelete', name: t.dataset.n }); else { const o = local.get('flesh.presets'); delete o[t.dataset.n]; local.put('flesh.presets', o); userPresets = Object.keys(o).sort(); paintMenu(); } }
  else if (t.dataset.id !== undefined) { if (NATIVE) post({ type: 'forget', id: t.dataset.id }); else { delete CC[t.dataset.id]; local.put('flesh.cc', CC); paintMenu(); } }
  else if (t.id === 'pFolder') post({ type: 'presetFolder' }); else if (t.dataset.v) { SCALE = +t.dataset.v; post({ type: 'scale', v: SCALE }); paintMenu(); }
  else if (t.id === 'mOn') midiOn(); else if (t.id === 'mLearn') { learnOn = learnOn ? 0 : 1; learnMsg = ''; learnId = ''; if (NATIVE && !learnOn) post({ type: 'learn', id: '' }); stale = true; if (learnOn) { toggleMenu(false); $('pnm').textContent = 'touch a control…'; } else paintMenu(); }
  else if (t.id === 'mForget') { if (NATIVE) post({ type: 'forget', id: '' }); else { CC = {}; local.put('flesh.cc', CC); paintMenu(); } } });

// ---------- what the plugin tells the page ----------
window.fleshHost = d => {
  if (d.type === 'state') { for (const id in d.params) { const i = PIDX[id]; if (i !== undefined) P[i] = d.params[id]; } if (Array.isArray(d.dots)) for (let b = 0; b < 4; b++) dots[b] = Array.isArray(d.dots[b]) ? d.dots[b].slice(0, 64) : [];
    for (let t = 0; t < NTOOL; t++) { const m = d.motion && d.motion[t]; motion[t] = m && m.pts && m.pts.length > 3 ? m : null; } model.setMasks(d.body); sendBody(true); CC = d.cc || {}; VERSION = d.version || ''; SCALE = d.scale || 1; presetName = d.name || ''; $('pnm').textContent = presetName || '—'; dirty.clear(); synced = true; stale = true; paintTool(); paintMenu(); }
  else if (d.type === 'params') { for (const id in d.v) { const i = PIDX[id]; if (i !== undefined && !(down && id.slice(0, id.indexOf('.')) === TOOLS[tool])) { P[i] = d.v[id]; dirty.delete(id); } } stale = true; }
  else if (d.type === 'cc') { CC = d.cc || {}; if (d.learned) { learnOn = 0; learnId = ''; learnMsg = 'cc ' + CC[d.learned] + ' now moves ' + d.learned; } stale = true; paintMenu(); }
  else if (d.type === 'presets') { userPresets = d.names || []; paintMenu(); }
  else if (d.type === 'preset') { restore(d.json); presetName = d.name; namePreset(); paintMenu(); } };

// ---------- audio ----------
const onEngine = e => { const d = e.data; if (d.type !== 'viz') return; if (d.ph === undefined) { d.ph = viz.ph; d.on = viz.on; } viz = d; got = true; };
async function srcOf(id, file) { const el = document.getElementById(id); return el ? el.textContent : await (await fetch(file)).text(); }
function everything() { node.port.postMessage({ type: 'all', p: Array.from(P) }); dirty.clear(); for (let b = 0; b < 4; b++) sendDots(b); for (let t = 0; t < NTOOL; t++) if (motion[t]) sendMotion(t); sendBody(true); }
async function wake() { if (NATIVE) { node = window.fleshNative.node; node.port.onmessage = onEngine; $('wake').classList.add('off'); node.port.postMessage({ type: 'ready' }); return; }
  if (window.fleshEngine) { node = window.fleshEngine.node; node.port.onmessage = onEngine; everything(); $('wake').classList.add('off'); return; }   // the page's own engine run from outside it (the demo film)
  $('bWake').textContent = 'starting…';
  try { const ctx = new (window.AudioContext || window.webkitAudioContext)({ latencyHint: 'interactive' });
    await ctx.audioWorklet.addModule(URL.createObjectURL(new Blob([await srcOf('srcCore', 'core.js'), '\n', document.getElementById('srcEngine') ? await srcOf('srcEngine', 'engine.js') : (await srcOf('', 'old_core.js')) + '\n' + (await srcOf('', 'old_engine.js')) + '\n' + (await srcOf('', 'engine.js'))], { type: 'application/javascript' })));
    node = new AudioWorkletNode(ctx, 'flesh', { numberOfInputs: 0, numberOfOutputs: 1, outputChannelCount: [2] }); node.connect(ctx.destination); node.port.onmessage = onEngine; everything(); await ctx.resume(); $('wake').classList.add('off');
  } catch (err) {
    // some places a page is shown (a preview pane, a locked-down frame) will not load an audio worklet. The same engine then runs on the page itself.
    try { const ctx = new (window.AudioContext || window.webkitAudioContext)({ latencyHint: 'interactive' }), C = window.FleshCore, e = new window.FleshEngine.Flesh(ctx.sampleRate, (Math.random() * 4294967295) >>> 0), p = C.pDefaults(); C.DOTS0().forEach((d, b) => e.setDots(b, d));
      const sp = ctx.createScriptProcessor(1024, 0, 2), L = new Float64Array(1024), R = new Float64Array(1024), port = { onmessage: null, postMessage(d) { if (d.type === 'set') { const i = C.PIDX[d.id]; if (i !== undefined) p[i] = d.v; } else if (d.type === 'all') { for (let i = 0; i < d.p.length && i < p.length; i++) p[i] = d.p[i]; }
        else if (d.type === 'on') e.noteOn(d.n, d.v, p, 0); else if (d.type === 'off') e.noteOff(d.n); else if (d.type === 'panic') e.hush(); else if (d.type === 'tr') e.transpose(d.n); else if (d.type === 'dots') e.setDots(d.bar, d.cells);
        else if (d.type === 'motion') { const a = []; for (const q of d.pts) a.push(q[0], q[1], q[2]); e.setMotion(d.tool, d.len, a); } else if (d.type === 'hold') e.setHold(d.tool, d.on); else if (d.type === 'seqNew') e.seqNew(); else if (d.type === 'seqMut') e.seqMutate(p); else if (d.type === 'rs') e.seqReset();
        else if (d.type === 'ribs') e.setRibs(d.mask, d.bx, d.by, d.quiet ? null : p); else if (d.type === 'slice') e.slice(d.i); } };
      sp.onaudioprocess = ev => { const o = ev.outputBuffer, l = o.getChannelData(0), r = o.getChannelData(1), n = l.length; e.process(p, L, R, n); for (let i = 0; i < n; i++) { l[i] = L[i]; r[i] = R[i]; } const v = e.viz(); v.type = 'viz'; if (port.onmessage) port.onmessage({ data: v }); };
      sp.connect(ctx.destination); node = { port }; port.onmessage = onEngine; everything(); await ctx.resume(); $('wake').classList.add('off');
    } catch (err2) { $('bWake').textContent = 'audio could not start: ' + (err2 && err2.message ? err2.message : err2); } } }
$('bWake').addEventListener('click', wake);

// ---------- the panel's surface: cast, not striped. A faint mottle, fine grain, a few shallow pits and hairline cracks ----------
(function () { const c = $('tex'), g = c.getContext('2d'), W = c.width, H = c.height; let s = 0x2545F491; const r = () => { s ^= s << 13; s >>>= 0; s ^= s >>> 17; s ^= s << 5; s >>>= 0; return s / 4294967296; };
  const cloud = (w, h, lo, hi) => { const t = document.createElement('canvas'); t.width = w; t.height = h; const tg = t.getContext('2d'), d = tg.createImageData(w, h); for (let i = 0; i < w * h; i++) { const v = r() * 2 - 1; d.data[i * 4] = d.data[i * 4 + 1] = d.data[i * 4 + 2] = v > 0 ? 255 : 0; d.data[i * 4 + 3] = Math.round(255 * Math.abs(v) * (v > 0 ? hi : lo)); } tg.putImageData(d, 0, 0); return t; };
  g.imageSmoothingEnabled = true; g.imageSmoothingQuality = 'high'; g.drawImage(cloud(14, 9, 0.04, 0.022), -W * 0.05, -H * 0.05, W * 1.1, H * 1.1); g.drawImage(cloud(52, 34, 0.028, 0.016), -20, -20, W + 40, H + 40); g.drawImage(cloud(210, 136, 0.02, 0.011), 0, 0, W, H); g.drawImage(cloud(1280, 830, 0.022, 0.012), 0, 0, W, H);
  for (let i = 0; i < 11; i++) { const x = r() * W, y = r() * H, R = 5 + r() * 13, e = 0.7 + r() * 0.5; g.save(); g.translate(x, y); g.scale(1, e); let q = g.createRadialGradient(0, 0, 0, 0, 0, R); q.addColorStop(0, 'rgba(0,0,0,.085)'); q.addColorStop(0.6, 'rgba(0,0,0,.04)'); q.addColorStop(1, 'rgba(0,0,0,0)'); g.fillStyle = q; g.beginPath(); g.arc(0, 0, R, 0, 6.2832); g.fill();
    g.strokeStyle = 'rgba(255,255,255,.035)'; g.lineWidth = 1.4; g.beginPath(); g.arc(0, 0, R * 0.8, 0.3, 1.9); g.stroke(); g.restore(); }
  g.lineCap = 'round'; g.lineJoin = 'round'; for (let i = 0; i < 5; i++) { let x = r() * W, y = r() * H, a = r() * 6.2832; const n = 10 + Math.floor(r() * 16), pts = [[x, y]]; for (let k = 0; k < n; k++) { a += (r() - 0.5) * 1.1; const l = 8 + r() * 20; x += Math.cos(a) * l; y += Math.sin(a) * l; pts.push([x, y]); }
    for (const [dx, dy, col, lw] of [[1.2, 1.4, 'rgba(255,255,255,.03)', 1.2], [0, 0, 'rgba(0,0,0,.085)', 1.1]]) { g.strokeStyle = col; g.lineWidth = lw; g.beginPath(); pts.forEach((p, k) => k ? g.lineTo(p[0] + dx, p[1] + dy) : g.moveTo(p[0] + dx, p[1] + dy)); g.stroke(); } } })();

// ---------- size, and the frame ----------
function sizeAll() { const st = $('stage'), k = Math.min(window.innerWidth / 1280, window.innerHeight / 830); st.style.transform = 'scale(' + k + ')'; st.style.left = Math.max(0, (window.innerWidth - 1280 * k) / 2) + 'px'; st.style.top = Math.max(0, (window.innerHeight - 830 * k) / 2) + 'px';
  const d = Math.min(2.5, (window.devicePixelRatio || 1) * Math.max(1, k)); window.FLESH_SCALE = Math.max(1, k); if (page === 0) { model.resize(); fd.width = Math.max(2, Math.round(fd.clientWidth * d)); fd.height = Math.max(2, Math.round(fd.clientHeight * d)); fdKey = ''; } if (page === 1) { sD = d; sW = sc.width = Math.max(2, Math.round(chart.clientWidth * d)); sH = sc.height = Math.max(2, Math.round(chart.clientHeight * d)); }
  if (page === 2) { sD = d; fxC.forEach(c => { c.width = Math.max(2, Math.round(c.clientWidth * d)); c.height = Math.max(2, Math.round(c.clientHeight * d)); }); } }
window.addEventListener('resize', sizeAll);
let tPrev = performance.now(), lastTxt = {}; const txt = (id, s) => { if (lastTxt[id] !== s) { lastTxt[id] = s; $(id).textContent = s; } };
function frame() { const now = performance.now(), dt = Math.min(0.1, (now - tPrev) / 1000); tPrev = now; recoil(dt); recTick(); cutShow(); flush(); if (stale) { stale = false; for (const p of PAINT) p(); }
  txt('rVoices', String(viz.act | 0)); txt('rOut', viz.rms > 1e-4 ? (20 * Math.log10(viz.rms)).toFixed(1).replace('-', '−') : '−∞');
  if (page === 0) { const s = model.state, ty = TOOLS.map((t, i) => got && motion[i] && !(down && tool === i) ? viz.ty[i] : val(t + '.y')), tx = TOOLS.map((t, i) => got && motion[i] && !(down && tool === i) ? viz.tx[i] : val(t + '.x'));
    s.T = got ? viz.T : ty[0]; s.th = viz.th || 0; s.stress = viz.stress || 0; s.rms = Math.min(0.25, viz.rms || 0); s.lq = viz.lq || 0; s.sp = viz.sp === undefined ? 6 : viz.sp; s.ab = viz.ab || []; s.og = viz.og || []; s.vn = viz.vn || []; s.va = viz.va || []; s.tool = tool; s.tx = tx; s.ty = ty; s.down = down ? 1 : 0; s.over = over ? 1 : 0; s.hx = hx; s.hy = hy;
    model.draw(now / 1000); drawFilter(); txt('rVal', String(Math.round((ty[tool] + 1) * 50))); txt('rStress', String(Math.round((viz.stress || 0) * 100))); }
  else if (page === 1) { drawChart(); txt('rBar', String(((viz.run ? viz.sb : selBar) | 0) + 1)); txt('rDots', String(dots[selBar].length)); } else { drawFx(dt); txt('rGr', val('comp.on') >= 0.5 && viz.gr > 0.05 ? '−' + viz.gr.toFixed(1) + ' dB' : ''); }
  requestAnimationFrame(frame); }
buildKeys(); paintTool(); namePreset(); showPage(0); if (document.fonts && document.fonts.ready) document.fonts.ready.then(() => { stale = true; }); frame();
window.fleshPage = { showPage, setP, restore, snapshot, loadFactory, pickTool, noteOn, noteOff, get P() { return P; }, get viz() { return viz; }, get motion() { return motion; }, model };
if (NATIVE) wake();
})();
