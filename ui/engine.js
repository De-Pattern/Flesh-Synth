// flesh engine. Tendons are three strings a voice; bone connectors crack in quick bursts of impulses into ringing splinters; vesicles squeeze
// wet noise and burst. All of it goes through the cavity (a tuned body, a twelve-stage swell), then three thin layers: wet, crystal, skin.
// The controls arrive as one list of numbers (core.js, PDEF). The C++ engine (Source/Engine/FleshEngine.h) is this file line for line.
(function (root) {
  const C = typeof module !== 'undefined' ? require('./core.js') : root.FleshCore;
  const K = C.K, TIS = C.TISSUES, SCALES = C.SCALES, FEEL = C.FEEL, RATES = C.RATES, NPAR = C.NPAR;
  const TAU = 6.283185307179586, NV = 8, CT = 32, NB = 48, BS = 8192, BM = BS - 1, NS = 3, NQ = 12, EX = 4096, CB = 262144, CM = CB - 1, QN = 48, MP = 512;
  const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
  const tanh = x => { if (x > 4) return 1; if (x < -4) return -1; const e = Math.exp(2 * x); return (e - 1) / (e + 1); };
  class Rng { constructor(s) { this.s = (s >>> 0) || 1; } next() { let s = this.s; s ^= s << 13; s >>>= 0; s ^= s >>> 17; s ^= s << 5; this.s = s >>> 0; return (this.s >>> 8) / 16777216; } }
  class Svf { constructor() { this.a = 0; this.b = 0; this.g = 0; this.k = 1; this.a1 = 0; this.a2 = 0; this.a3 = 0; this.bp = 0; this.lp = 0; }
    set(f, q, sr) { this.g = Math.tan(Math.PI * clamp(f, 10, sr * 0.45) / sr); this.k = 1 / q; this.a1 = 1 / (1 + this.g * (this.g + this.k)); this.a2 = this.g * this.a1; this.a3 = this.g * this.a2; }
    run(x) { const v3 = x - this.b, v1 = this.a1 * this.a + this.a2 * v3, v2 = this.b + this.a2 * this.a + this.a3 * v3; this.a = 2 * v1 - this.a; this.b = 2 * v2 - this.b; this.bp = v1; this.lp = v2; return v1; } }
  class Voice { constructor() { this.buf = [0, 1, 2].map(() => new Float64Array(BS)); this.wp = 0; this.lp = new Float64Array(NS); this.ap = new Float64Array(NS); this.apx = new Float64Array(NS); this.y = new Float64Array(NS);
      this.d = new Float64Array(NS); this.ex = new Float64Array(EX); this.ep = 0; this.el = 0; this.on = 0; this.gate = 0; this.note = 60; this.vel = 0; this.amp = 0; this.age = 0; this.f = 220; this.fol = 0; this.pan = 0; this.seq = 0;
      this.bt = new Int32Array(NQ); this.ba = new Float64Array(NQ); this.bn = 0; this.bi = 0; this.bc = 0; this.r1 = new Float64Array(3); this.r2 = new Float64Array(3); this.rc = new Float64Array(3); this.rr = new Float64Array(3); this.rg = new Float64Array(3);
      this.pv = 0; this.pd = 0.999; this.s1 = new Svf(); this.s2 = new Svf(); this.pop = 0; this.popf = 0; this.dt = new Int32Array(6); this.dn = 0; this.dc = 0; this.dr = 0; this.drf = 0; this.bow = 0; this.g = 0.5; this.apc = 0; this.fb = 0.99; this.es = 0; this.drift = 0; this.tw = 0; } }

  class Flesh {
    constructor(sr, seed) { this.sr = sr; this.rng = new Rng(seed || 0x9E3779B9); this.v = []; for (let i = 0; i < NV; i++) this.v.push(new Voice()); this.ct = 0; this.tr = 0; this.clock = 0;
      this.tx = new Float64Array(5); this.ty = new Float64Array(5); this.mlen = new Float64Array(5); this.mn = new Int32Array(5); this.mpts = [0, 1, 2, 3, 4].map(() => new Float64Array(MP * 3)); this.mt = new Float64Array(5); this.mon = new Int32Array(5); this.mh = new Int32Array(5);
      this.thp = 0; this.th = 0; this.T = 0; this.pT = 0; this.pTw = 0; this.stress = 0; this.snaps = 0; this.pops = 0; this.snapF = 0; this.lastF = 220; this.rms = 0; this.act = 0;
      // cavity
      this.fm = []; for (let i = 0; i < 6; i++) this.fm.push(new Svf()); this.apb = [0, 1, 2, 3].map(() => new Float64Array(1024)); this.api = 0; this.tb = [new Float64Array(2048), new Float64Array(2048)]; this.tl = [0, 0]; this.dl = [0, 0]; this.fl = [0, 0]; this.fs = [0, 0];
      this.pz = [new Float64Array(12), new Float64Array(12)]; this.pfb = [0, 0]; this.pfl = [0, 0]; this.pph = 0; this.prn = 0; this.prt = 0; this.prc = 0; this.ping = 0; this.pa = [0, 0];
      // wet
      this.vb = []; for (let i = 0; i < NB; i++) this.vb.push(new Svf()); this.ve = new Float64Array(NB); this.vg = new Float64Array(NB); this.vd = new Float64Array(NB); this.vph = new Float64Array(NB); for (let i = 0; i < NB; i++) this.vph[i] = this.rng.next() * TAU;
      this.bub = new Float64Array(12); this.vsh = 99; this.vt = 0;
      // crystal, skin
      this.cb = [new Float64Array(CB), new Float64Array(CB)]; this.cw = 0; this.cph = 0; this.cbp = [new Svf(), new Svf()]; this.ch = [0, 0]; this.chc = 0; this.cl = [0, 0]; this.cwob = 0; this.kb = [new Float64Array(4096), new Float64Array(4096)]; this.kw = 0; this.kl = [0, 0];
      // sequence
      this.dots = [0, 1, 2, 3].map(() => new Int32Array(64)); this.dn = new Int32Array(4); this.sb = 0; this.sc = 0; this.sp = 0; this.srun = 0; this.hostBpm = 0; this.hostOn = 0; this.sdeg = new Int32Array(256); this.son = new Int32Array(256); this.svel = new Int32Array(256); this.srat = new Int32Array(256);
      this.smic = new Float64Array(256); this.sgot = new Int32Array(256); this.slast = 0; this.srng = new Rng((seed || 1) ^ 0x85EBCA6B); this.qt = new Float64Array(QN); this.qk = new Int32Array(QN); this.qn = new Int32Array(QN); this.qv = new Float64Array(QN); this.qc = 0; this.snote = -1; this.si = -1; this.sstep = 0;
      this.e = new Float64Array(40); this.setDots(0, [0, 64, 128, 192]); }

    // ---- notes
    alloc() { let b = 0, bs = 1e9; for (let i = 0; i < NV; i++) { const v = this.v[i]; if (!v.on) return i; const s = (v.gate ? 2 : 0) + v.amp * (1 + v.fol) - v.age * 1e-7; if (s < bs) { bs = s; b = i; } } return b; }
    noteOn(n, vel, p, seq) { let vi = -1; for (let i = 0; i < NV; i++) if (this.v[i].on && this.v[i].note === n && this.v[i].gate) vi = i; if (vi < 0) vi = this.alloc(); const v = this.v[vi]; if (!v.on) { for (let s = 0; s < NS; s++) { v.buf[s].fill(0); v.lp[s] = 0; v.ap[s] = 0; v.apx[s] = 0; v.y[s] = 0; } v.fol = 0; v.amp = 0; v.tw = 0; }
      v.on = 1; v.gate = 1; v.note = n; v.vel = vel; v.age = 0; v.seq = seq ? 1 : 0; v.pan = ((vi * 0.381966) % 1) - 0.5; v.drift = this.rng.next() * 2 - 1; this.setVoice(v, p);
      const force = clamp(vel * (0.35 + 0.65 * p[K.snap_r]) * (1 + 0.5 * this.ty[3]), 0, 1.3), per = clamp(Math.round(this.sr / v.f), 8, EX - 1), hard = clamp(0.5 + 0.5 * this.ty[1] + 0.35 * (p[K.snap_r] - 0.5), 0, 1), hc = 0.06 + 0.92 * hard * hard, pos = Math.max(1, Math.round(per * (0.08 + 0.21 * (this.tx[1] + 1))));
      let z = 0, sum = 0; for (let i = 0; i < per; i++) { const w = 0.5 - 0.5 * Math.cos(TAU * (i + 0.5) / per), x = (this.rng.next() * 2 - 1) * w * (1 - 0.7 * hard) + (i === 0 ? 3 * hard : 0); z += hc * (x - z); v.ex[i] = z; }
      for (let i = per - 1; i >= pos; i--) v.ex[i] -= 0.8 * v.ex[i - pos]; let pk = 0; for (let i = 0; i < per; i++) { sum += v.ex[i] * v.ex[i]; if (Math.abs(v.ex[i]) > pk) pk = Math.abs(v.ex[i]); } const sc = Math.min(force * 0.35 / (Math.sqrt(sum / per) + 1e-9), force * 2.5 / (pk + 1e-9)); for (let i = 0; i < per; i++) v.ex[i] *= sc; v.ep = 0; v.el = per;
      this.crack(v, force, p, 1); this.squeeze(v, vel, p, 1); this.lastF = v.f; }
    noteOff(n) { for (let i = 0; i < NV; i++) if (this.v[i].on && this.v[i].note === n) this.v[i].gate = 0; }
    panic() { for (let i = 0; i < NV; i++) { this.v[i].on = 0; this.v[i].gate = 0; } this.qc = 0; this.snote = -1; }
    transpose(s) { this.tr = s; }
    // everything after the voices, emptied: called if a sample ever comes out broken, so the breakage cannot stay in a filter or a delay
    flush() { for (let i = 0; i < 6; i++) { this.fm[i].a = 0; this.fm[i].b = 0; } for (let i = 0; i < 4; i++) this.apb[i].fill(0); for (let c = 0; c < 2; c++) { this.tb[c].fill(0); this.tl[c] = 0; this.dl[c] = 0; this.fl[c] = 0; this.fs[c] = 0; this.pz[c].fill(0); this.pfb[c] = 0; this.pfl[c] = 0; this.cb[c].fill(0); this.cbp[c].a = 0; this.cbp[c].b = 0; this.ch[c] = 0; this.cl[c] = 0; this.kb[c].fill(0); this.kl[c] = 0; }
      for (let b = 0; b < NB; b++) { this.vb[b].a = 0; this.vb[b].b = 0; } for (let i = 0; i < NV; i++) { const v = this.v[i]; for (let s = 0; s < NS; s++) { v.buf[s].fill(0); v.lp[s] = 0; v.ap[s] = 0; v.apx[s] = 0; v.y[s] = 0; } for (let k = 0; k < 3; k++) { v.r1[k] = 0; v.r2[k] = 0; } v.s1.a = 0; v.s1.b = 0; v.s2.a = 0; v.s2.b = 0; v.pv = 0; v.fol = 0; v.es = 0; v.tw = 0; } this.rms = 0; }
    // a connector gives: a quick run of impulses, each a splinter set ringing. Past the threshold it snaps (many), under it it ticks (one).
    crack(v, force, p, fresh) { const T = TIS[clamp(Math.round(p[K.tissue]), 0, 7)], br = clamp(p[K.bone_brittle] + 0.4 * this.tx[3], 0, 1), thr = clamp(0.55 - 0.4 * this.ty[3], 0.08, 0.95), snap = force > thr ? 1 : 0, spl = p[K.bone_splinter];
      let n = snap ? 1 + Math.floor(spl * 7 * (0.6 + 0.4 * br) + this.rng.next() * 1.5) : 1; if (n > NQ) n = NQ; const t0 = this.sr * (0.0006 + 0.011 * (1 - br)) * (0.7 + 0.6 * this.rng.next()), r = 0.5 + 0.45 * p[K.bone_rebound]; let t = fresh ? 0 : Math.floor(this.rng.next() * 64), gap = t0;
      for (let k = 0; k < n; k++) { v.bt[k] = Math.floor(t); v.ba[k] = (snap ? 1 : 0.35) * force * Math.pow(0.85, k) * (0.7 + 0.6 * this.rng.next()) * (k % 2 ? -1 : 1); t += gap * (spl > 0.5 && this.rng.next() < 0.25 ? 1.8 : 1) + 1; gap *= r; }
      v.bn = n; v.bi = 0; v.bc = 0; const f0 = T[5] * Math.pow(2, (br - 0.5) * 1.2) * (1 + 0.25 * p[K.marrow_x]), tau = T[6] * (0.5 + 1.5 * (1 - br)), rat = [1, 2.32, 3.86 + 0.3 * this.rng.next()];
      for (let i = 0; i < 3; i++) { const w = TAU * clamp(f0 * rat[i], 60, this.sr * 0.42) / this.sr, rr = Math.exp(-1 / (tau * (1 - 0.25 * i) * this.sr)); v.rc[i] = 2 * rr * Math.cos(w); v.rr[i] = rr * rr; v.rg[i] = Math.sin(w); }
      if (snap) { this.snaps++; this.snapF = force; } }
    // a vesicle is squeezed: pressure that leaks away, and past the limit it bursts and drips
    squeeze(v, vel, p, fresh) { const cy = 0.5 + 0.5 * this.ty[4], P = clamp(vel * (0.3 + 0.7 * p[K.ves_pressure]) * (0.6 + 0.6 * cy), 0, 1.2), vis = clamp(p[K.ves_viscous] + 0.4 * this.tx[4], 0, 1); v.pv = Math.max(v.pv, P); v.pd = Math.exp(-1 / ((0.03 + 0.5 * vis * vis) * this.sr));
      if (P * (0.7 + 0.6 * cy) > 0.8 && (fresh || this.rng.next() < 0.5)) { v.pop = 1; v.popf = 0; v.dn = 2 + Math.floor(this.rng.next() * 4); let t = 0; for (let i = 0; i < v.dn; i++) { t += this.sr * (0.07 + 0.3 * this.rng.next()); v.dt[i] = Math.floor(t); } v.dc = 0; this.pops++; } }
    setVoice(v, p) { const T = TIS[clamp(Math.round(p[K.tissue]), 0, 7)], ten = this.T, bend = Math.pow(2, (ten * 35 + p[K.drift] * 9 * v.drift) / 1200), f = 440 * Math.pow(2, (v.note + (v.seq ? this.tr : 0) - 69) / 12) * bend; v.f = f;
      const bright = clamp(T[3] + 0.35 * ten + 0.25 * (p[K.snap_r] - 0.5), 0.02, 1), g = clamp(1 - Math.exp(-TAU * Math.max(300 * Math.pow(2, bright * 5.5), 4.5 * f) / this.sr), 0.03, 0.99), stiff = clamp(T[4] * 0.6 + p[K.stiffness] * 0.7 + 0.25 * Math.abs(this.tx[2]), 0, 0.98), a = -0.75 * stiff;
      v.g = g; v.apc = a; const det = 1 + (0.0012 + 0.006 * p[K.drift] + 0.012 * Math.max(0, this.tx[0])) , rat = [1, det, T[2] * (1 - 0.004 * this.tx[0])], q1 = 1 - g;
      for (let s = 0; s < NS; s++) { const fs = f * rat[s], w = TAU * Math.min(fs, this.sr * 0.3) / this.sr, comp = (Math.atan2(q1 * Math.sin(w), 1 - q1 * Math.cos(w)) - Math.atan2(-Math.sin(w), a + Math.cos(w)) + Math.atan2(-a * Math.sin(w), 1 + a * Math.cos(w))) / w; v.d[s] = clamp(this.sr / fs - comp + 0.02, 2, BS - 4); }
      const len = 0.9 * Math.pow(2, p[K.snap_y] * 3) * T[10], t60 = v.gate ? len * (1 + 2.5 * Math.max(0, p[K.snap_y])) : Math.min(len, 0.25 * Math.pow(2, p[K.snap_y] * 2.5)); v.fb = Math.exp(-6.908 / (f * t60)); v.bow = v.gate ? Math.max(0, p[K.snap_y]) * 0.02 * v.vel : 0;
      const pvn = clamp(v.pv, 0, 1), vis = clamp(p[K.ves_viscous] + 0.4 * this.tx[4], 0, 1), sf = T[7] * (0.7 + 1.6 * pvn) * (1.3 - 0.6 * vis); v.s1.set(sf, 2.2 + 3 * (1 - vis), this.sr); v.s2.set(sf * 2.7, 3, this.sr); }

    // ---- what the page and the host hand over
    setDots(bar, cells) { const b = clamp(bar | 0, 0, 3), a = []; for (let i = 0; i < cells.length; i++) { const c = cells[i] | 0; if (c >= 0 && c < 256 && a.indexOf(c) < 0) a.push(c); } a.sort((x, y) => x - y); const n = Math.min(64, a.length); for (let i = 0; i < n; i++) this.dots[b][i] = a[i]; this.dn[b] = n; }
    setMotion(tool, len, pts) { const t = clamp(tool | 0, 0, 4), n = Math.min(MP, (pts.length / 3) | 0); for (let i = 0; i < n * 3; i++) this.mpts[t][i] = pts[i]; this.mn[t] = n; this.mlen[t] = len; this.mt[t] = 0; this.mon[t] = n > 1 && len > 0.05 ? 1 : 0; }
    setHold(tool, on) { this.mh[clamp(tool | 0, 0, 4)] = on ? 1 : 0; }
    setHost(bpm, playing) { if (playing && !this.hostOn) this.seqReset(); this.hostBpm = bpm; this.hostOn = playing ? 1 : 0; }
    seqReset() { this.sb = 0; this.sc = 0; this.sp = 0; this.qc = 0; if (this.snote >= 0) { this.noteOff(this.snote); this.snote = -1; } }
    seqNew() { this.sgot.fill(0); this.slast = 0; }
    seqMutate(p) { for (let k = 0; k < 3; k++) { const b = Math.floor(this.srng.next() * 4) % 4, n = Math.max(1, p[K.seq_auto] >= 0.5 ? 16 : this.dn[b]), i = b * 64 + Math.floor(this.srng.next() * n) % n; this.chRhythm(p, i, i % 16, 1); this.chPitch(p, i, 1); this.sgot[i] = 3; } }

    // ---- CHANCE, as in the Ravel firmware: a phrase decided as the playhead reaches it, then remembered
    chRhythm(p, i, place, fresh) { const w = FEEL[clamp(Math.round(p[K.seq_feel]), 0, 3)][place & 15] * 0.1, dens = p[K.seq_dens], r = this.srng; if (fresh) this.son[i] = (dens >= 0.999 || r.next() < dens * w) ? 1 : 0;
      this.svel[i] = (w >= 1.2 && r.next() < p[K.seq_accent]) ? 124 : 78 + Math.floor(r.next() * 30); this.srat[i] = r.next() * 2 < p[K.seq_ratchet] ? (r.next() < 0.7 ? 1 : 2) : 0; this.smic[i] = (r.next() * 2 - 1) * p[K.seq_jitter]; }
    chPitch(p, i, fresh) { const rg = p[K.seq_range], r = this.srng, span = 1 + Math.floor(rg * 13 + 0.5), from = fresh ? this.slast : this.sdeg[i]; let mag = 1; if (fresh) { const u = r.next(); mag = u < 0.25 ? 0 : u < 0.65 ? 1 : u < 0.87 ? 2 : 3 + Math.floor(r.next() * 3); mag = Math.floor(mag * (0.4 + 1.6 * rg) + 0.5); }
      const pull = clamp(-from / span, -1, 1); let d = from + (r.next() < 0.5 + 0.45 * pull ? mag : -mag); if (d > span) d = 2 * span - d; if (d < -span) d = -2 * span - d; this.sdeg[i] = clamp(d, -span, span); }
    chNote(p, d) { const sc = SCALES[clamp(Math.round(p[K.seq_scale]), 0, 6)], L = sc.length; d = clamp(d, -36, 36); const o = Math.floor(d / L), k = d - o * L; return clamp(Math.round(p[K.seq_root]) + 12 + o * 12 + sc[k], 0, 127); }
    queue(t, kind, n, vel) { if (this.qc >= QN) return; const q = this.qc++; this.qt[q] = t; this.qk[q] = kind; this.qn[q] = n; this.qv[q] = vel; }
    // one dot is reached: i is its place in the phrase's memory, gapS the seconds until the next one
    dot(p, i, place, gapS, manual) { const lock = clamp(Math.round(p[K.seq_lock]), 0, 3), mem = p[K.seq_memory], drift = p[K.seq_drift], r = this.srng;
      if (!(this.sgot[i] & 1)) this.chRhythm(p, i, place, 1); else if (!(lock & 2) && r.next() >= mem) this.chRhythm(p, i, place, r.next() < drift);
      if (!(this.sgot[i] & 2)) this.chPitch(p, i, 1); else if (!(lock & 1) && r.next() >= mem) this.chPitch(p, i, r.next() < drift);
      this.sgot[i] = 3; this.si = i; this.sstep++; const on = manual ? 1 : this.son[i]; if (!on) return; this.slast = this.sdeg[i];
      const note = this.chNote(p, this.sdeg[i] + clamp(Math.round(p[K.seq_center]), -14, 14)), vel = this.svel[i] / 127, hits = 1 + this.srat[i], gs = gapS * this.sr, t0 = Math.max(0, this.smic[i]) * 0.25 * gs, each = (gs - t0) / hits;
      for (let h = 0; h < hits; h++) { this.queue(t0 + h * each, 1, note, vel * (h ? 0.8 : 1)); this.queue(t0 + h * each + Math.max(0.02 * this.sr, each * p[K.seq_gate] * 0.98), 0, note, 0); } }
    seqTick(p) { const run = p[K.seq_run] >= 0.5 && (p[K.seq_clock] < 0.5 || this.hostOn); if (run && !this.srun) this.seqReset(); if (!run && this.srun) { this.qc = 0; if (this.snote >= 0) { this.noteOff(this.snote); this.snote = -1; } } this.srun = run ? 1 : 0;
      for (let q = 0; q < this.qc;) { this.qt[q] -= CT; if (this.qt[q] <= 0) { if (this.qk[q]) { if (this.snote >= 0 && this.snote !== this.qn[q]) this.noteOff(this.snote); this.noteOn(this.qn[q], this.qv[q], p, 1); this.snote = this.qn[q]; } else if (this.snote === this.qn[q]) { this.noteOff(this.qn[q]); this.snote = -1; }
          this.qc--; this.qt[q] = this.qt[this.qc]; this.qk[q] = this.qk[this.qc]; this.qn[q] = this.qn[this.qc]; this.qv[q] = this.qv[this.qc]; } else q++; }
      if (!run) return; const bpm = p[K.seq_clock] >= 0.5 && this.hostBpm > 0 ? this.hostBpm : p[K.seq_tempo], auto = p[K.seq_auto] >= 0.5; let left = bpm / 60 * CT / this.sr, guard = 0;
      while (left > 0 && guard++ < 16) { const b = this.sb, rate = RATES[clamp(Math.round(p[K['bar' + (b + 1) + '_rate']]), 0, 6)], end = clamp(Math.round(p[K['bar' + (b + 1) + '_len']]), 1, 16) * 16, cpb = 64 * rate, to = this.sc + left * cpb, n = auto ? 16 : this.dn[b];
        while (this.sp < n) { const c = auto ? this.sp * 16 : this.dots[b][this.sp]; if (c >= end || c > to) break; const nx = this.sp + 1 < n ? (auto ? (this.sp + 1) * 16 : this.dots[b][this.sp + 1]) : end; this.dot(p, b * 64 + this.sp, auto ? this.sp : c >> 4, (Math.min(nx, end) - c) / cpb * 60 / bpm, !auto); this.sp++; }
        if (to >= end) { left -= (end - this.sc) / cpb; this.sc = 0; this.sp = 0; this.sb = (b + 1) & 3; } else { this.sc = to; left = 0; } } }

    // ---- the slow part: once every 32 samples
    control(p) { const sr = this.sr, dt = CT / sr;
      for (let t = 0; t < 5; t++) { let x = p[K.tug_x + t * 2], y = p[K.tug_x + t * 2 + 1]; if (this.mon[t] && !this.mh[t]) { this.mt[t] += dt; if (this.mt[t] >= this.mlen[t]) this.mt[t] -= this.mlen[t]; const m = this.mpts[t], n = this.mn[t]; let i = 0; while (i < n - 1 && m[(i + 1) * 3] <= this.mt[t]) i++; const j = Math.min(n - 1, i + 1), t0 = m[i * 3], t1 = m[j * 3], f = t1 > t0 ? clamp((this.mt[t] - t0) / (t1 - t0), 0, 1) : 0; x = m[i * 3 + 1] + (m[j * 3 + 1] - m[i * 3 + 1]) * f; y = m[i * 3 + 2] + (m[j * 3 + 2] - m[i * 3 + 2]) * f; }
        this.tx[t] += (x - this.tx[t]) * 0.2; this.ty[t] += (y - this.ty[t]) * 0.2; }
      this.thp += 0.05 * Math.pow(2, (p[K.throb_x] + 1) * 4) * dt; this.thp -= Math.floor(this.thp); this.th = Math.sin(TAU * this.thp) * p[K.throb_r];
      this.T = clamp(this.ty[0] + this.th * (0.5 + 0.5 * p[K.throb_y]) * 0.5, -1, 1);
      // stress builds as things are pulled and twisted, and leaks away; over the limit a connector gives again
      this.stress = this.stress * Math.exp(-dt / 2.5) + Math.abs(this.T - this.pT) * 1.4 + Math.abs(this.tx[2] - this.pTw) * 0.9; this.pT = this.T; this.pTw = this.tx[2]; const lim = clamp(0.75 - 0.5 * this.ty[3], 0.15, 1.2);
      if (this.stress > lim) { let any = 0; for (let i = 0; i < NV; i++) { const v = this.v[i]; if (v.on && v.amp > 0.02) { this.crack(v, clamp(0.45 + 0.4 * this.stress, 0, 1) * (0.5 + 0.5 * v.vel), p, 0); if (this.ty[4] > -0.5) this.squeeze(v, 0.5 * v.vel, p, 0); any = 1; } } this.stress = any ? 0 : lim; }
      this.seqTick(p);
      let act = 0; for (let i = 0; i < NV; i++) { const v = this.v[i]; if (!v.on) continue; v.age += CT; this.setVoice(v, p); act++; if (!v.gate && v.amp < 1e-4) v.on = 0; if (v.age > sr * 0.2 && v.fol < 2e-5 && v.pv < 1e-3 && v.bi >= v.bn) v.on = 0; } this.act = act;
      // the cavity's three resonances: after the note, the scale's root, or a fixed throat
      const e = this.e, mode = Math.round(p[K.cav_mode]), mx = p[K.marrow_x], tilt = Math.pow(2, (p[K.cav_tilt] - 0.5) * 2), base = mode === 0 ? this.lastF : mode === 1 ? 440 * Math.pow(2, (Math.round(p[K.seq_root]) - 69) / 12) : 0, q = 2 + 26 * p[K.cav_ring] * p[K.cav_ring];
      const fr = mode === 2 ? [420 * Math.pow(2, mx * 1.2), 1150 * Math.pow(2, mx * 0.8), 2600 * Math.pow(2, mx * 0.4)] : [base * (mx < -0.33 ? 1 : 2), base * (mx > 0.33 ? 4 : 3), base * (5 + Math.round(mx * 2))];
      for (let i = 0; i < 3; i++) { let f = fr[i] * tilt; while (f > 7000) f *= 0.5; while (f < 90) f *= 2; this.fm[i].set(f, q, sr); this.fm[i + 3].set(f * (1 + 0.012 * p[K.cav_spread]), q, sr); }
      e[0] = p[K.cav_amount]; e[1] = 0.6 * p[K.cav_membrane]; e[2] = clamp(sr * (0.0035 + 0.006 * (1 - 0.5 * (mx + 1))), 8, 2000); e[3] = 0.72 * p[K.cav_tube]; e[4] = p[K.cav_air] * 0.05; e[5] = 1 - Math.exp(-TAU * (18000 * Math.pow(0.066, p[K.cav_dampen])) / sr); e[6] = p[K.cav_spread];
      const my = p[K.marrow_y]; e[7] = 1 + 4 * Math.max(0, my); e[8] = 1 / Math.pow(e[7], 0.6); e[9] = my < 0 ? 1 - Math.exp(-TAU * (16000 * Math.pow(0.05, -my)) / sr) : 1;
      const T = TIS[clamp(Math.round(p[K.tissue]), 0, 7)], mr = p[K.marrow_r]; e[10] = T[9] * Math.cos(mr * 1.5708) * 0.9; e[11] = T[8] * Math.sin(mr * 1.5708) * 1.1; e[12] = 0.25 + 0.75 * p[K.tendons]; e[13] = p[K.coupling] * 0.02; e[14] = 0.16 * Math.abs(this.tx[2]) + 0.08 * Math.max(0, this.ty[2]); e[15] = 0.03 * Math.max(0, this.ty[2]) + 0.012 * Math.max(0, this.T);
      e[16] = Math.exp(-1 / (sr * (0.001 * Math.pow(2, p[K.snap_x] * 5) + (1 - p[K.snap_r]) * 0.02))); e[17] = Math.exp(-1 / (sr * 0.25 * Math.pow(2, p[K.snap_y] * 2.5))); e[18] = 30 + 500 * p[K.ves_pulp];
      // swell: where the twelve stages sit, and how they move (a slow wave, a wander, or a ping from each hit)
      const rate = p[K.sw_rate], mo = p[K.sw_motion], w1 = clamp(1 - Math.abs(mo - 0.5) * 2, 0, 1), w2 = clamp(mo * 2 - 1, 0, 1), w0 = clamp(1 - mo * 2, 0, 1); this.pph += rate * dt; this.pph -= Math.floor(this.pph);
      this.prc -= rate * dt * 2; if (this.prc <= 0) { this.prc += 1; this.prt = this.rng.next() * 2 - 1; } this.prn += (this.prt - this.prn) * clamp(rate * dt * 6, 0, 1); this.ping *= Math.exp(-dt * (2 + rate * 3));
      const cen = 80 * Math.pow(30, p[K.sw_colour]), dep = p[K.sw_depth] * 3;
      for (let c = 0; c < 2; c++) { const m = w0 * Math.sin(TAU * (this.pph + c * 0.25 * e[6])) + w1 * this.prn * (c ? 0.8 : 1) + w2 * (this.ping * 2 - 0.6), f = clamp(cen * Math.pow(2, dep * m * 0.5), 20, sr * 0.3), tn = Math.tan(Math.PI * f / sr); this.pa[c] = (tn - 1) / (tn + 1); }
      e[19] = p[K.sw_on] >= 0.5 ? p[K.sw_mix] : 0; e[20] = 0.72 * p[K.sw_glass]; e[21] = 1 - Math.exp(-TAU * 3000 / sr);
      // wet: 48 bands opened by water that is made up here (rain, bubbles, a stream), not listened to
      e[22] = p[K.voc_on] >= 0.5 ? p[K.voc_mix] : 0; if (e[22] > 0) { const sh = p[K.voc_shift]; if (Math.abs(sh - this.vsh) > 0.002) { this.vsh = sh; for (let b = 0; b < NB; b++) this.vb[b].set(90 * Math.pow(100, b / (NB - 1)) * Math.pow(2, sh * 0.5), 7, sr); }
        const src = p[K.voc_source], wr = clamp(1 - src, 0, 1), wb = clamp(1 - Math.abs(src - 1), 0, 1), ws = clamp(src - 1, 0, 1), vr = 0.25 * Math.pow(16, p[K.voc_rate]), dep2 = p[K.voc_depth]; this.vt += dt * vr;
        const dk = Math.exp(-dt / (0.012 + 0.05 * (1 - p[K.voc_rate]))); for (let b = 0; b < NB; b++) this.ve[b] *= dk;
        if (wr > 0 && this.rng.next() < dt * 60 * vr) { const b = Math.floor(NB * (1 - Math.pow(this.rng.next(), 1.6))); this.ve[clamp(b, 0, NB - 1)] = 1; if (b > 0) this.ve[b - 1] = Math.max(this.ve[b - 1], 0.5); if (b < NB - 1) this.ve[b + 1] = Math.max(this.ve[b + 1], 0.5); }
        for (let k = 0; k < 4; k++) { const o = k * 3; if (this.bub[o + 2] <= 0) { if (wb > 0 && this.rng.next() < dt * 9 * vr) { this.bub[o] = this.rng.next() * NB * 0.7; this.bub[o + 1] = (8 + 30 * this.rng.next()) / (0.04 + 0.11 * this.rng.next()); this.bub[o + 2] = 1; } } else { this.bub[o] += this.bub[o + 1] * dt; this.bub[o + 2] -= dt * 7; if (this.bub[o] >= NB) this.bub[o + 2] = 0; } }
        for (let b = 0; b < NB; b++) { let bu = 0; for (let k = 0; k < 4; k++) { const o = k * 3; if (this.bub[o + 2] > 0) { const d = b - this.bub[o]; bu += Math.exp(-d * d * 0.35) * this.bub[o + 2]; } }
          this.vph[b] += dt * vr * TAU * (0.35 + 0.9 * ((b * 0.6180339) % 1)); const st = Math.pow(0.5 + 0.5 * Math.sin(this.vph[b]), 3) * 0.7 + Math.pow(0.5 + 0.5 * Math.sin(TAU * (b * 0.11 - this.vt * 0.7)), 2) * 0.6;
          const env = clamp(wr * this.ve[b] + wb * Math.min(1, bu) + ws * st, 0, 1.5), tg = (1 - dep2) + dep2 * env * 2.2; this.vd[b] = (tg - this.vg[b]) / CT; } }
      // crystal and skin
      e[23] = p[K.cry_on] >= 0.5 ? p[K.cry_mix] : 0; const ct = Math.min(p[K.cry_time], (CB - 16384) / sr - 0.1); e[24] = ct * sr; e[25] = Math.pow(2, Math.round(p[K.cry_pitch]) / 12); e[26] = p[K.cry_fb]; e[27] = 1 + Math.floor(p[K.cry_crush] * p[K.cry_crush] * 23); e[28] = 1 - Math.exp(-TAU * (6000 / (1 + ct * 4)) / sr); e[29] = 0.0004 * ct;
      const cf = 200 * Math.pow(25, p[K.cry_band]); this.cbp[0].set(cf, 1.2, sr); this.cbp[1].set(cf, 1.2, sr); this.cwob += dt * 0.7; e[30] = 1 + 0.0015 * Math.sin(TAU * this.cwob) * (0.3 + ct);
      e[31] = p[K.comb_on] >= 0.5 ? p[K.comb_mix] : 0; e[32] = clamp(sr / p[K.comb_tune], 4, 4090); e[33] = p[K.comb_fb]; e[34] = 1 - Math.exp(-TAU * (14000 * Math.pow(0.05, p[K.comb_damp])) / sr); e[35] = p[K.volume] * p[K.volume] * 1.5; }

    process(p, L, R, n) { const e = this.e, rng = this.rng, sr = this.sr; let sq = 0;
      for (let i = 0; i < n; i++) { if (this.ct <= 0) { this.control(p); this.ct = CT; } this.ct--; let l = 0, r = 0;
        for (let vi = 0; vi < NV; vi++) { const v = this.v[vi]; if (!v.on) continue;
          let ex = 0; if (v.ep < v.el) ex = v.ex[v.ep++]; if (v.bow > 0) { v.es += 0.2 * ((rng.next() * 2 - 1) - v.es); ex += v.es * v.bow; }
          // connectors
          let imp = 0; if (v.bi < v.bn) { if (v.bc >= v.bt[v.bi]) { imp = v.ba[v.bi]; v.bi++; } v.bc++; } let bone = imp * 0.5; for (let k = 0; k < 3; k++) { const y = v.rc[k] * v.r1[k] - v.rr[k] * v.r2[k] + imp * v.rg[k] * (k === 0 ? 1 : k === 1 ? 0.6 : 0.4); v.r2[k] = v.r1[k]; v.r1[k] = y; bone += y * 0.35; }
          // vesicles
          let sac = 0; if (v.pv > 1e-4) { let x = (rng.next() * 2 - 1) * 0.35; if (rng.next() * sr < e[18] * v.pv) x += (rng.next() * 2 - 1) * 4; sac = (v.s1.run(x) + 0.6 * v.s2.run(x)) * v.pv * 2.2; v.pv *= v.pd; }
          if (v.pop > 0) { v.popf += TAU * (70 + 350 * v.pop * v.pop) / sr; sac += Math.sin(v.popf) * v.pop * 0.9 + (rng.next() * 2 - 1) * v.pop * v.pop * 0.3; v.pop -= 1 / (0.06 * sr); if (v.pop < 0) v.pop = 0; }
          if (v.dc < v.dn || v.dr > 1e-4) { if (v.dc < v.dn) { v.dt[v.dc]--; if (v.dt[v.dc] <= 0) { v.dc++; v.dr = 0.5 + 0.4 * rng.next(); v.drf = 0; } } if (v.dr > 1e-4) { v.drf += TAU * (900 + 1800 * v.dr) / sr; sac += Math.sin(v.drf) * v.dr * 0.5; v.dr *= 0.9985; } }
          // tendons
          const wp = v.wp, bend = 1 - e[15] * Math.min(1, v.fol * 3); const ysum = v.y[0] + v.y[1] + v.y[2], pr = v.y[1] * v.y[2] * 2; v.tw += 0.02 * (pr - v.tw); const tw = clamp(pr - v.tw, -0.4, 0.4); let str = 0;
          for (let s = 0; s < NS; s++) { const d = v.d[s] * (s === 1 ? 1 : bend), ri = wp - d + BS, i0 = Math.floor(ri), fr = ri - i0, b = v.buf[s], x = b[i0 & BM] + (b[(i0 + 1) & BM] - b[i0 & BM]) * fr; v.lp[s] += v.g * (x - v.lp[s]); const a = v.apc, y = a * v.lp[s] + v.apx[s] - a * v.ap[s]; v.apx[s] = v.lp[s]; v.ap[s] = y; v.y[s] = y;
            b[wp] = clamp((y * (1 - 2 * e[13]) - (ysum - v.y[s]) * e[13]) * v.fb + (ex + imp * 0.3) * (s === 0 ? 1 : s === 1 ? 0.8 : 0.6 * e[12]) + (s === 0 ? e[14] * tw : 0), -3, 3); str += y * (s === 2 ? e[12] : 1); }
          v.wp = (wp + 1) & BM;
          if (v.gate) v.amp = 1 - (1 - v.amp) * e[16]; else v.amp *= e[17];
          const o = (str * 0.5 + bone * e[10] + sac * e[11]) * v.amp; v.fol += 0.002 * (Math.abs(str) - v.fol); const pn = v.pan * e[6]; l += o * (1 - pn); r += o * (1 + pn); }
        // marrow: density, then the cavity
        if (e[7] > 1.001) { l = tanh(l * e[7]) * e[8]; r = tanh(r * e[7]) * e[8]; } this.dl[0] += e[9] * (l - this.dl[0]); this.dl[1] += e[9] * (r - this.dl[1]); if (e[9] < 1) { l = this.dl[0]; r = this.dl[1]; }
        const am = e[0]; if (am > 0.001) { const wl = this.fm[0].run(l) * this.fm[0].k + this.fm[1].run(l) * this.fm[1].k * 0.8 + this.fm[2].run(l) * this.fm[2].k * 0.6, wr = this.fm[3].run(r) * this.fm[3].k + this.fm[4].run(r) * this.fm[4].k * 0.8 + this.fm[5].run(r) * this.fm[5].k * 0.6; l += am * (wl * 1.6 - l * 0.35); r += am * (wr * 1.6 - r * 0.35); }
        const ai = this.api, g1 = e[1]; if (g1 > 0.001) { for (let c = 0; c < 2; c++) { let x = c ? r : l; for (let k = 0; k < 2; k++) { const b = this.apb[c * 2 + k], dly = k ? (c ? 353 : 337) : (c ? 127 : 113), z = b[(ai - dly) & 1023], w = x + g1 * z; b[ai] = w; x = z - g1 * w; } if (c) r = x; else l = x; } } this.api = (ai + 1) & 1023;
        if (e[3] > 0.001) { for (let c = 0; c < 2; c++) { const b = this.tb[c], d = e[2] * (c ? 1 + 0.07 * e[6] : 1), ri = ai - d + 4096, i0 = Math.floor(ri), fr = ri - i0, z = b[i0 & 2047] + (b[(i0 + 1) & 2047] - b[i0 & 2047]) * fr; this.tl[c] += 0.45 * (z - this.tl[c]); const x = (c ? r : l) + e[3] * this.tl[c]; b[ai & 2047] = x; if (c) r = x; else l = x; } } else { this.tb[0][ai & 2047] = l; this.tb[1][ai & 2047] = r; }
        this.fs[0] += 0.01 * (Math.abs(l) + Math.abs(r) - this.fs[0]); this.fs[1] += 0.0004 * (Math.abs(l) + Math.abs(r) - this.fs[1]); if (this.fs[0] > this.fs[1] * 2.2 + 0.01 && this.ping < 0.5) this.ping = 1;
        if (e[4] > 0) { const a = e[4] * this.fs[0]; l += (rng.next() * 2 - 1) * a; r += (rng.next() * 2 - 1) * a; }
        this.fl[0] += e[5] * (l - this.fl[0]); this.fl[1] += e[5] * (r - this.fl[1]); l = this.fl[0]; r = this.fl[1];
        // swell
        if (e[19] > 0.001) { for (let c = 0; c < 2; c++) { const z = this.pz[c], a = this.pa[c]; let x = (c ? r : l) + this.pfb[c] * e[20]; for (let k = 0; k < 12; k++) { const y = a * x + z[k]; z[k] = x - a * y; x = y; } this.pfl[c] += e[21] * (x - this.pfl[c]); this.pfb[c] = tanh(this.pfl[c]); const dry = c ? r : l, o = dry + e[19] * 0.5 * (x - dry); if (c) r = o; else l = o; } }
        // wet
        if (e[22] > 0.001) { const m = (l + r) * 0.5; let wl = 0, wr = 0; for (let b = 0; b < NB; b++) { this.vg[b] += this.vd[b]; const y = this.vb[b].run(m) * this.vg[b]; if (b & 1) { wl += y * 0.35; wr += y; } else { wl += y; wr += y * 0.35; } } l = l * (1 - e[22] * 0.6) + wl * 0.11 * e[22]; r = r * (1 - e[22] * 0.6) + wr * 0.11 * e[22]; }
        // crystal
        if (e[23] > 0.001) { this.cph += (1 - e[25] * e[30]) / (0.08 * sr); this.cph -= Math.floor(this.cph); const p1 = this.cph, p2 = p1 < 0.5 ? p1 + 0.5 : p1 - 0.5, w1 = Math.sin(Math.PI * p1), w2 = Math.sin(Math.PI * p2), G = 0.08 * sr; if (++this.chc >= e[27]) this.chc = 0;
          for (let c = 0; c < 2; c++) { const b = this.cb[c], r1 = this.cw - (e[24] + G * p1) + CB, r2 = this.cw - (e[24] + G * p2) + CB, i1 = Math.floor(r1), i2 = Math.floor(r2), f1 = r1 - i1, f2 = r2 - i2; let y = (b[i1 & CM] + (b[(i1 + 1) & CM] - b[i1 & CM]) * f1) * w1 * w1 + (b[i2 & CM] + (b[(i2 + 1) & CM] - b[i2 & CM]) * f2) * w2 * w2;
            y = this.cbp[c].run(y) * 1.2; if (this.chc === 0) this.ch[c] = y; y = this.ch[c]; this.cl[c] += e[28] * (tanh(y * 1.5) / 1.5 + (rng.next() * 2 - 1) * e[29] - this.cl[c]); y = this.cl[c]; const x = c ? r : l; b[this.cw] = x + e[26] * y; if (c) r = x + e[23] * y; else l = x + e[23] * y; } this.cw = (this.cw + 1) & CM; }
        // skin
        if (e[31] > 0.001) { for (let c = 0; c < 2; c++) { const b = this.kb[c], ri = this.kw - e[32] * (c ? 1.003 : 1) + 8192, i0 = Math.floor(ri), fr = ri - i0, z = b[i0 & 4095] + (b[(i0 + 1) & 4095] - b[i0 & 4095]) * fr; this.kl[c] += e[34] * (z - this.kl[c]); const x = c ? r : l, y = x + e[33] * this.kl[c]; b[this.kw] = tanh(y); const o = x + e[31] * 0.6 * (y * 0.6 - x); if (c) r = o; else l = o; } this.kw = (this.kw + 1) & 4095; }
        l *= e[35]; r *= e[35]; l = l > 0.8 ? 0.8 + 0.2 * tanh((l - 0.8) * 5) : l < -0.8 ? -0.8 + 0.2 * tanh((l + 0.8) * 5) : l; r = r > 0.8 ? 0.8 + 0.2 * tanh((r - 0.8) * 5) : r < -0.8 ? -0.8 + 0.2 * tanh((r + 0.8) * 5) : r;
        if (!(l === l) || !(r === r)) { l = 0; r = 0; this.panic(); this.flush(); } L[i] = l; R[i] = r; sq += l * l + r * r; }
      this.rms += 0.3 * (Math.sqrt(sq / (2 * n + 1e-9)) - this.rms); }

    viz() { let pv = 0; for (let i = 0; i < NV; i++) if (this.v[i].on && this.v[i].pv > pv) pv = this.v[i].pv; const lim = clamp(0.75 - 0.5 * this.ty[3], 0.15, 1.2);
      return { rms: this.rms, act: this.act, stress: clamp(this.stress / lim, 0, 1), snaps: this.snaps, pops: this.pops, snapF: this.snapF, T: this.T, th: this.th, pv: pv, ping: this.ping, tx: Array.from(this.tx), ty: Array.from(this.ty), mon: Array.from(this.mon), mt: Array.from(this.mt), sb: this.sb, sc: this.sc, si: this.si, sstep: this.sstep, run: this.srun,
        bands: Array.from(this.vg), ph: Array.from(this.sdeg).map((d, i) => this.sgot[i] ? d : -100), on: Array.from(this.son) }; }
  }
  const api = { Flesh, CT };
  if (typeof module !== 'undefined') module.exports = api; else root.FleshEngine = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
// In a browser the engine runs here, in the audio thread, and takes the same messages the plugin does.
if (typeof registerProcessor !== 'undefined') registerProcessor('flesh', class extends AudioWorkletProcessor {
  constructor() { super(); const C = globalThis.FleshCore; this.C = C; this.p = C.pDefaults(); this.e = new globalThis.FleshEngine.Flesh(sampleRate, (Math.random() * 4294967295) >>> 0); C.DOTS0().forEach((d, b) => this.e.setDots(b, d)); this.n = 0;
    this.port.onmessage = ev => { const d = ev.data, e = this.e, p = this.p; if (d.type === 'set') { const i = C.PIDX[d.id]; if (i !== undefined) p[i] = d.v; } else if (d.type === 'all') { for (let i = 0; i < d.p.length && i < p.length; i++) p[i] = d.p[i]; }
      else if (d.type === 'on') e.noteOn(d.n, d.v, p, 0); else if (d.type === 'off') e.noteOff(d.n); else if (d.type === 'panic') e.panic(); else if (d.type === 'tr') e.transpose(d.n); else if (d.type === 'dots') e.setDots(d.bar, d.cells);
      else if (d.type === 'motion') { const a = []; for (const q of d.pts) a.push(q[0], q[1], q[2]); e.setMotion(d.tool, d.len, a); } else if (d.type === 'hold') e.setHold(d.tool, d.on); else if (d.type === 'seqNew') e.seqNew(); else if (d.type === 'seqMut') e.seqMutate(p); else if (d.type === 'rs') e.seqReset(); }; }
  process(_, out) { const o = out[0], L = o[0], R = o[1] || o[0]; this.e.process(this.p, L, R, L.length); this.n += L.length; if (this.n >= 1024) { this.n = 0; const v = this.e.viz(); v.type = 'viz'; this.port.postMessage(v); } return true; } });
