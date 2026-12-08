// The C++ engine against the page's engine, sample by sample.
//   node tools/engine_check.js write DIR    writes the scenes as text files the C++ check reads (DIR/scene_N.txt)
//   ./flesh_engine_check DIR                renders each scene with the C++ engine (DIR/scene_N.cpp.f32)
//   node tools/engine_check.js compare DIR  renders them with the page's engine and compares the two
// Both engines draw their random numbers from the same generator in the same order, so the outputs should be the same signal to
// within rounding. Where a branch decided on a hair's difference sends one down another path the samples part ways; the levels,
// measured in short windows, must still agree.
const fs = require('fs'), path = require('path'), C = require('../ui/core.js'), { Flesh } = require('../ui/engine.js'), K = C.K;
const SR = 48000, BLOCK = 128, SEED = 12345;
const chord = (ev, at, off, notes) => { for (const n of notes) { ev.push([at, 'on', n, 0.9]); ev.push([off, 'off', n, 0]); } };
const S = (name, mod, play, extra) => ({ name, mod, play, extra: extra || {} });
const SCENES = [
  S('patch at rest, a chord', p => {}, ev => chord(ev, 2, 700, [45, 52, 57, 60])),
  ...C.TISSUES.map((t, i) => S('tissue ' + t[0], p => { p[K.tissue] = i; p[K.snap_y] = 0.4; }, ev => chord(ev, 2, 500, [40 + i * 3, 52 + i]))),
  S('hard snaps, brittle, splintering', p => { p[K.tissue] = 4; p[K.snap_r] = 1; p[K.bone_brittle] = 0.9; p[K.bone_splinter] = 1; p[K.bone_rebound] = 0.9; p[K.marrow_r] = 0.1; }, ev => { for (let i = 0; i < 10; i++) { ev.push([2 + i * 100, 'on', 48 + i * 2, 1]); ev.push([50 + i * 100, 'off', 48 + i * 2, 0]); } }),
  S('vesicles: pressure, pulp, bursts', p => { p[K.tissue] = 5; p[K.marrow_r] = 1; p[K.ves_pressure] = 1; p[K.ves_pulp] = 0.9; p[K.ves_viscous] = 0.3; p[K.crush_y] = 0.8; }, ev => chord(ev, 2, 600, [50, 57, 62])),
  S('marrow dense, dark', p => { p[K.marrow_y] = 1; p[K.marrow_x] = -0.8; p[K.cav_amount] = 1; p[K.cav_ring] = 0.9; }, ev => chord(ev, 2, 700, [38, 45, 50])),
  S('marrow thin, fixed throat', p => { p[K.marrow_y] = -0.8; p[K.marrow_x] = 0.7; p[K.cav_mode] = 2; p[K.cav_tube] = 0.9; p[K.cav_air] = 1; p[K.cav_membrane] = 1; }, ev => chord(ev, 2, 700, [57, 64])),
  S('throb and bow', p => { p[K.throb_r] = 1; p[K.throb_x] = 0.6; p[K.throb_y] = 1; p[K.snap_y] = 1; p[K.snap_x] = 0.8; p[K.drift] = 1; }, ev => chord(ev, 2, 900, [45, 52])),
  S('swell: wave, glass', p => { p[K.sw_rate] = 2; p[K.sw_depth] = 1; p[K.sw_glass] = 1; p[K.sw_mix] = 1; p[K.sw_motion] = 0; }, ev => chord(ev, 2, 700, [48, 55, 60])),
  S('swell: wander and ping', p => { p[K.sw_rate] = 8; p[K.sw_motion] = 0.8; p[K.sw_colour] = 0.9; p[K.sw_mix] = 1; }, ev => { for (let i = 0; i < 6; i++) { ev.push([2 + i * 150, 'on', 52 + i, 0.9]); ev.push([60 + i * 150, 'off', 52 + i, 0]); } }),
  S('wet: rain', p => { p[K.voc_on] = 1; p[K.voc_source] = 0; p[K.voc_depth] = 1; p[K.voc_mix] = 1; p[K.voc_rate] = 0.8; p[K.snap_y] = 0.8; }, ev => chord(ev, 2, 900, [45, 52, 57])),
  S('wet: bubbles', p => { p[K.voc_on] = 1; p[K.voc_source] = 1; p[K.voc_depth] = 1; p[K.voc_mix] = 1; p[K.voc_shift] = 0.5; p[K.snap_y] = 0.8; }, ev => chord(ev, 2, 900, [45, 52, 57])),
  S('wet: stream', p => { p[K.voc_on] = 1; p[K.voc_source] = 2; p[K.voc_depth] = 0.8; p[K.voc_mix] = 0.8; p[K.voc_shift] = -0.6; p[K.snap_y] = 0.8; }, ev => chord(ev, 2, 900, [45, 52, 57])),
  S('crystal up an octave, crushed', p => { p[K.cry_on] = 1; p[K.cry_pitch] = 12; p[K.cry_fb] = 0.8; p[K.cry_crush] = 0.8; p[K.cry_mix] = 0.8; p[K.cry_time] = 0.2; }, ev => chord(ev, 2, 300, [60, 67])),
  S('crystal down a fifth, long', p => { p[K.cry_on] = 1; p[K.cry_pitch] = -7; p[K.cry_fb] = 0.9; p[K.cry_time] = 0.9; p[K.cry_band] = 0.9; p[K.cry_mix] = 1; }, ev => chord(ev, 2, 300, [60, 67])),
  S('skin', p => { p[K.comb_on] = 1; p[K.comb_tune] = 110; p[K.comb_fb] = 0.95; p[K.comb_damp] = 0.2; p[K.comb_mix] = 1; }, ev => chord(ev, 2, 400, [45, 57])),
  S('recorded motion: tug and twist re-snap', p => {}, ev => chord(ev, 2, 1000, [50, 57]), { motion: [[0, 1.5, [0, 0, -1, 0.75, 0, 1, 1.5, 0, -1]], [2, 1.1, [0, -1, 0, 0.55, 1, 0, 1.1, -1, 0]], [3, 0.9, [0, -1, -1, 0.45, 1, 1, 0.9, -1, -1]]] }),
  S('sequence, drawn dots', p => { p[K.seq_run] = 1; p[K.seq_tempo] = 124; p[K.bar2_rate] = 4; p[K.bar3_len] = 9; p[K.bar4_rate] = 1; p[K.seq_ratchet] = 0.6; p[K.seq_jitter] = 0.5; }, ev => { ev.push([500, 'tr', 5, 0]); ev.push([900, 'rs', 0, 0]); }, { dots: C.DOTS0(), blocks: 4500 }),
  S('sequence, auto, drifting', p => { p[K.seq_run] = 1; p[K.seq_auto] = 1; p[K.seq_tempo] = 150; p[K.seq_memory] = 0.3; p[K.seq_drift] = 0.8; p[K.seq_range] = 1; p[K.seq_feel] = 2; p[K.seq_scale] = 3; p[K.seq_center] = 4; }, ev => { ev.push([1500, 'mut', 0, 0]); ev.push([2500, 'new', 0, 0]); }, { blocks: 4500 }),
  S('sequence held on its notes, on the host clock', p => { p[K.seq_run] = 1; p[K.seq_clock] = 1; p[K.seq_lock] = 3; p[K.seq_dens] = 1; }, ev => { ev.push([100, 'host', 132, 1]); ev.push([2500, 'host', 132, 0]); }, { dots: C.DOTS0(), blocks: 3000 }),
  S('everything up', p => { p[K.voc_on] = 1; p[K.cry_on] = 1; p[K.comb_on] = 1; p[K.cry_fb] = 0.95; p[K.comb_fb] = 0.95; p[K.sw_glass] = 1; p[K.sw_mix] = 1; p[K.cav_ring] = 1; p[K.cav_amount] = 1; p[K.cav_tube] = 1; p[K.marrow_y] = 1; p[K.volume] = 1; }, ev => { for (let i = 0; i < 12; i++) ev.push([2 + i * 90, 'on', 36 + i * 3, 1]); })];
function scene(i) { const s = SCENES[i], p = C.pDefaults(), ev = []; s.mod(p); s.play(ev); ev.sort((a, b) => a[0] - b[0]); return { name: s.name, p, ev, dots: s.extra.dots, motion: s.extra.motion || [], blocks: s.extra.blocks || Math.round(3 * SR / BLOCK) }; }
function render(sc) { const e = new Flesh(SR, SEED), out = new Float32Array(sc.blocks * BLOCK * 2), L = new Float64Array(BLOCK), R = new Float64Array(BLOCK); if (sc.dots) sc.dots.forEach((d, b) => e.setDots(b, d)); for (const m of sc.motion) e.setMotion(m[0], m[1], m[2]); let k = 0;
  for (let b = 0; b < sc.blocks; b++) { while (k < sc.ev.length && sc.ev[k][0] <= b) { const [, w, n, v] = sc.ev[k++]; if (w === 'on') e.noteOn(n, v, sc.p, 0); else if (w === 'off') e.noteOff(n); else if (w === 'tr') e.transpose(n); else if (w === 'rs') e.seqReset(); else if (w === 'mut') e.seqMutate(sc.p); else if (w === 'new') e.seqNew(); else if (w === 'host') e.setHost(n, !!v); }
    e.process(sc.p, L, R, BLOCK); for (let i = 0; i < BLOCK; i++) { out[(b * BLOCK + i) * 2] = L[i]; out[(b * BLOCK + i) * 2 + 1] = R[i]; } } return { out, steps: e.viz().sstep, snaps: e.snaps, pops: e.pops }; }
const dir = process.argv[3] || '/tmp/flesh_check';
if (process.argv[2] === 'write') { fs.mkdirSync(dir, { recursive: true }); SCENES.forEach((_, i) => { const s = scene(i); let t = 'name ' + s.name + '\nblocks ' + s.blocks + '\np ' + Array.from(s.p).map(x => x.toString()).join(' ') + '\n'; if (s.dots) s.dots.forEach((d, b) => { t += 'dots ' + b + ' ' + d.join(' ') + '\n'; }); for (const m of s.motion) t += 'motion ' + m[0] + ' ' + m[1] + ' ' + m[2].join(' ') + '\n'; for (const e of s.ev) t += 'ev ' + e.join(' ') + '\n'; fs.writeFileSync(path.join(dir, 'scene_' + i + '.txt'), t); }); console.log('wrote', SCENES.length, 'scenes to', dir); }
else if (process.argv[2] === 'compare') { let bad = 0, exact = 0; SCENES.forEach((_, i) => { const s = scene(i), js = render(s), f = path.join(dir, 'scene_' + i + '.cpp.f32'); if (!fs.existsSync(f)) { console.log('missing', f); bad++; return; } const b = fs.readFileSync(f), cpp = new Float32Array(b.buffer, b.byteOffset, b.length / 4), meta = fs.readFileSync(path.join(dir, 'scene_' + i + '.cpp.txt'), 'utf8').trim().split(' ').map(Number);
    let mx = 0, first = -1, pk = 0; const n = Math.min(js.out.length, cpp.length); for (let k = 0; k < n; k++) { const d = Math.abs(js.out[k] - cpp[k]); if (d > mx) mx = d; if (d > 1e-4 && first < 0) first = k >> 1; pk = Math.max(pk, Math.abs(js.out[k])); }
    let worst = 0; const W = 4800 * 2; for (let o = 0; o + W <= n; o += W) { let a = 0, c = 0; for (let k = 0; k < W; k++) { a += js.out[o + k] * js.out[o + k]; c += cpp[o + k] * cpp[o + k]; } const da = 10 * Math.log10(a / W + 1e-9), dc = 10 * Math.log10(c / W + 1e-9); if (Math.max(da, dc) > -70) worst = Math.max(worst, Math.abs(da - dc)); }
    const same = mx < 1e-4, ok = cpp.length === js.out.length && pk > 0.005 && (same || worst < 3) && !(mx !== mx); if (same) exact++; if (!ok) bad++;
    console.log((ok ? 'ok  ' : 'FAIL') + ' ' + String(i).padStart(2) + ' ' + s.name.padEnd(46) + ' peak ' + pk.toFixed(3) + '  max diff ' + mx.toExponential(1) + (same ? '' : '  parts at ' + (first / SR).toFixed(2) + ' s, levels within ' + worst.toFixed(2) + ' dB') + '  steps ' + js.steps + '/' + meta[0] + ' snaps ' + js.snaps + '/' + meta[1] + ' pops ' + js.pops + '/' + meta[2]); });
  console.log(exact + ' of ' + SCENES.length + ' scenes identical to within 1e-4' + (bad ? ', ' + bad + ' FAILED' : '')); process.exit(bad ? 1 : 0); }
else console.log('usage: node tools/engine_check.js write|compare DIR');
