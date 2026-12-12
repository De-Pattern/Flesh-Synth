// flesh engine, 0.2. A voice is two oscillators working on each other, heard three ways at once and blended by one control: as a
// complex pair (one bends the other's phase, then the result is folded), as a formant (each cycle of the first lets out one shaped pulse
// whose length is the formant), and as a plain rich wave with a sub-octave and breath. Each voice then passes a lowpass gate that opens and
// closes like a lamp and a cell. The sum goes through three linked filters, a tuned cavity with a twelve-stage swell, three thin layers
// (wet, crystal, skin) and a limiter that squashes. The twelve pairs of ribs are a row of tuned resonators that twist strums across.
// A liquid pulses down the cage; where it crosses a broken rib whose break has been pulled open it bows (pulled up) or rolls like a mallet
// (pulled down). A sliced organ lets out a sub-bass locked to the lead voice and bent through zero by the voices themselves.
// The four tools on the body do not each move one thing: every axis is surveyed into several related changes (survey(), below).
// The controls arrive as one list of numbers (core.js, PDEF). The C++ engine (Source/Engine/FleshEngine.h) is this file line for line.
(function (root) {
  const C = typeof module !== 'undefined' ? require('./core.js') : root.FleshCore;
  const O1 = typeof module !== 'undefined' ? require('./old_engine.js') : root.FleshEngine1, C1 = typeof module !== 'undefined' ? require('./old_core.js') : root.FleshCore1, K1 = C1.K, OBN = 4096;
  const K = C.K, TIS = C.TISSUES, RATIOS = C.RATIOS, SCALES = C.SCALES, FEEL = C.FEEL, RATES = C.RATES;
  const TAU = 6.283185307179586, NV = 8, CT = 32, NB = 48, NQ = 12, NC = 10, NT = 4, NR = 24, NO = 4, NA = 6, NH = 12, CB = 262144, CM = CB - 1, QN = 48, MP = 1024, MATN = NB + 32, VOG = 0.13;
  const HARM = [1, 2, 3, 4, 5, 6, 8, 9, 10, 12, 15, 16], ODIV = [2, 4, 3, 8], IV = [-12, -5, 0, 7, 12];
  const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
  const tanh = x => { if (x > 4) return 1; if (x < -4) return -1; const e = Math.exp(2 * x); return (e - 1) / (e + 1); };
  class Rng { constructor(s) { this.s = (s >>> 0) || 1; } next() { let s = this.s; s ^= s << 13; s >>>= 0; s ^= s >>> 17; s ^= s << 5; this.s = s >>> 0; return (this.s >>> 8) / 16777216; } }
  class Svf { constructor() { this.a = 0; this.b = 0; this.g = 0; this.k = 1; this.a1 = 0; this.a2 = 0; this.a3 = 0; this.bp = 0; this.lp = 0; this.hp = 0; }
    set(f, q, sr) { this.g = Math.tan(Math.PI * clamp(f, 10, sr * 0.45) / sr); this.k = 1 / q; this.a1 = 1 / (1 + this.g * (this.g + this.k)); this.a2 = this.g * this.a1; this.a3 = this.g * this.a2; }
    setG(g) { this.a1 = 1 / (1 + g * (g + this.k)); this.a2 = g * this.a1; this.a3 = g * this.a2; }
    run(x) { const v3 = x - this.b, v1 = this.a1 * this.a + this.a2 * v3, v2 = this.b + this.a2 * this.a + this.a3 * v3; this.a = 2 * v1 - this.a; this.b = 2 * v2 - this.b; this.bp = v1; this.lp = v2; this.hp = x - this.k * v1 - v2; return v1; } }
  class Voice { constructor() { this.on = 0; this.gate = 0; this.note = 60; this.vel = 0; this.age = 0; this.f = 220; this.pa = 0; this.pb = 0; this.ps = 0; this.fbb = 0; this.env = 0; this.st = 0; this.vac = 0; this.lpg = new Svf(); this.pan = 0; this.drift = 0; this.seq = 0;
      this.ia = 0; this.ib = 0; this.fr = 1; this.idx = 0; this.fd = 1; this.amp = 0; this.nz = 0; } }
  class Cluster { constructor() { this.bt = new Int32Array(NQ); this.ba = new Float64Array(NQ); this.bn = 0; this.bi = 0; this.bc = 0; this.r1 = new Float64Array(3); this.r2 = new Float64Array(3); this.rc = new Float64Array(3); this.rr = new Float64Array(3); this.rg = new Float64Array(3); this.pan = 0; this.live = 0; } }

  // one bowing or one roll at a broken rib, while the liquid is in the break
  class Art { constructor() { this.on = 0; this.type = 0; this.rib = 0; this.t = 0; this.len = 1; this.dep = 0; this.pan = 0; this.ph = 0; this.inc = 0; this.hc = 0; this.hi = 1; this.alt = 0; this.r1 = 0; this.r2 = 0; this.r3 = 0; this.r4 = 0; this.c1 = 0; this.q1 = 0; this.g1 = 0; this.c2 = 0; this.q2 = 0; this.g2 = 0; this.sv = new Svf(); this.ss = new Svf(); this.lfo = 0; this.lr = 0; this.nz = 0; } }

  class Flesh {
    constructor(sr, seed) { this.sr = sr; this.rng = new Rng(seed || 0x9E3779B9); this.v = []; for (let i = 0; i < NV; i++) this.v.push(new Voice()); this.ct = 0; this.tr = 0;
      this.tx = new Float64Array(NT); this.ty = new Float64Array(NT); this.mlen = new Float64Array(NT); this.mn = new Int32Array(NT); this.mpts = [0, 1, 2, 3].map(() => new Float64Array(MP * 3)); this.mt = new Float64Array(NT); this.mon = new Int32Array(NT); this.mh = new Int32Array(NT);
      this.thp = 0; this.th = 0; this.T = 0; this.pT = 0; this.pTw = 0; this.pPr = 0; this.stress = 0; this.fires = 0; this.pops = 0; this.lastF = 220; this.rms = 0; this.act = 0;
      // fractures, the liquid, the strummed ribs, organs
      this.ribs = new Int32Array(NR); this.rbx = new Float64Array(NR); this.rby = new Float64Array(NR); this.nrib = 0; this.cl = []; for (let i = 0; i < NC; i++) this.cl.push(new Cluster()); this.cn = 0; this.nl = 0; this.pf = 0;
      this.lq = 0; this.art = []; for (let i = 0; i < NA; i++) this.art.push(new Art()); this.an = 0; this.na = 0;
      this.s1 = new Float64Array(NH * 2); this.s2 = new Float64Array(NH * 2); this.scf = new Float64Array(NH * 2); this.sqf = new Float64Array(NH * 2); this.sgf = new Float64Array(NH * 2); this.sw = new Float64Array(NH); this.spk = new Float64Array(NH); this.spos = 6; this.sen = 0; this.sex = 0;
      this.oe = new Float64Array(NO); this.oat = new Float64Array(NO); this.od = new Int32Array(NO); this.oa = 0; this.lead = 0; this.lp = 0; this.lc = 0;
      // three linked filters
      this.sf = []; for (let i = 0; i < 6; i++) this.sf.push(new Svf()); this.sg = new Float64Array(6); this.sc1 = [0, 0];
      // cavity
      this.fm = []; for (let i = 0; i < 6; i++) this.fm.push(new Svf()); this.apb = [0, 1, 2, 3].map(() => new Float64Array(1024)); this.api = 0; this.tb = [new Float64Array(2048), new Float64Array(2048)]; this.tl = [0, 0]; this.fl = [0, 0]; this.fs = [0, 0];
      this.pz = [new Float64Array(12), new Float64Array(12)]; this.pfb = [0, 0]; this.pfl = [0, 0]; this.pph = 0; this.prn = 0; this.prt = 0; this.prc = 0; this.ping = 0; this.pa = [0, 0];
      // wet
      this.vb = []; for (let i = 0; i < NB; i++) this.vb.push(new Svf()); this.ve = new Float64Array(NB); this.vg = new Float64Array(NB); this.vd = new Float64Array(NB); this.vph = new Float64Array(NB); for (let i = 0; i < NB; i++) this.vph[i] = this.rng.next() * TAU;
      this.va = new Float64Array(NB); this.vt = 0; this.ci = 0; this.vm = 0; this.vlev = 0; this.vx = 0; this.vn = 1; this.vo = VOG; this.vpl = 0; this.vpr = 0; this.vbl = 1; this.vbr = 1; for (let b = 0; b < NB; b++) this.vb[b].set(90 * Math.pow(100, b / (NB - 1)), 7, sr);
      // three materials, each the spectrum of a struck body: bone (a bar's few broad modes, dull above), gut (a throat's formants), glass (many thin ringing modes, no bottom)
      this.mat = [0, 1, 2].map(() => new Float64Array(MATN)); { const MF = [[240, 662, 1296, 2143], [700, 1220, 2600, 3400], [520, 827, 1113, 1378, 1643, 1898, 2158, 2740, 3328, 4212, 5356, 7020]], MA = [[1, 0.8, 0.55, 0.35], [1, 0.7, 0.45, 0.2], [0.7, 0.8, 0.9, 1, 0.9, 1, 0.8, 0.9, 0.7, 0.8, 0.6, 0.6]], MS = [0.24, 0.14, 0.085], MFL = [0.05, 0.04, 0.03];
        for (let k = 0; k < 3; k++) { let sq = 0; for (let i = 0; i < MATN; i++) { const f = 90 * Math.pow(100, (i - 16) / (NB - 1)); let g = MFL[k]; for (let j = 0; j < MF[k].length; j++) { const d = Math.log(f / MF[k][j]) / 0.6931471805599453 / MS[k]; g += MA[k][j] * Math.exp(-0.5 * d * d); }
            g *= k === 0 ? 1 / (1 + (f / 2500) * (f / 2500)) : k === 1 ? 1 / (1 + (f / 4500) * (f / 4500)) : f / (f + 300); this.mat[k][i] = g; if (i >= 16 && i < 16 + NB) sq += g * g; }
          const nm = 1 / Math.sqrt(sq / NB); for (let i = 0; i < MATN; i++) this.mat[k][i] *= nm; } }
      // crystal, skin, squish
      this.cb = [new Float64Array(CB), new Float64Array(CB)]; this.cw = 0; this.cph = 0; this.cbp = [new Svf(), new Svf()]; this.ch = [0, 0]; this.chc = 0; this.cll = [0, 0]; this.cwob = 0; this.kb = [new Float64Array(4096), new Float64Array(4096)]; this.kw = 0; this.kl = [0, 0];
      this.qe = 0; this.qg = 0; this.qs = 0; this.gr = 0;
      // sequence
      this.dots = [0, 1, 2, 3].map(() => new Int32Array(64)); this.dn = new Int32Array(4); this.sb = 0; this.sc = 0; this.sp = 0; this.srun = 0; this.hostBpm = 0; this.hostOn = 0; this.sdeg = new Int32Array(256); this.son = new Int32Array(256); this.svel = new Int32Array(256); this.srat = new Int32Array(256);
      this.smic = new Float64Array(256); this.sgot = new Int32Array(256); this.slast = 0; this.srng = new Rng((seed || 1) ^ 0x85EBCA6B); this.qt = new Float64Array(QN); this.qk = new Int32Array(QN); this.qn = new Int32Array(QN); this.qv = new Float64Array(QN); this.qc = 0; this.snote = -1; this.si = -1; this.sstep = 0;
      // the strung voice of 0.1, for the Sinew tissue: its engine whole, set as the sound it was liked at, its effects off
      this.old = new O1.Flesh(sr, (((seed || 1) ^ 0x51ED270B) >>> 0) || 1); this.op = C1.pDefaults(); this.ob = [new Float64Array(OBN), new Float64Array(OBN)]; this.oact = 0;
      { const o = this.op; o[K1.tissue] = 5; o[K1.volume] = 0.65; o[K1.cav_amount] = 0; o[K1.cav_ring] = 0.5; o[K1.cav_membrane] = 0.5; o[K1.cav_tube] = 0; o[K1.cav_air] = 0.52; o[K1.cav_dampen] = 0.74; o[K1.cav_spread] = 0.54; o[K1.cav_mode] = 1; o[K1.sw_on] = 0;
        o[K1.bone_brittle] = 0.49; o[K1.bone_rebound] = 0.28; o[K1.bone_splinter] = 0.57; o[K1.ves_pressure] = 0.4; o[K1.ves_viscous] = 0; o[K1.ves_pulp] = 0.4; }
      this.e = new Float64Array(96); this.setDots(0, [0, 64, 128, 192]); }

    // ---- notes
    alloc() { let b = 0, bs = 1e9; for (let i = 0; i < NV; i++) { const v = this.v[i]; if (!v.on) return i; const s = (v.gate ? 2 : 0) + v.vac - v.age * 1e-7; if (s < bs) { bs = s; b = i; } } return b; }
    noteOn(n, vel, p, seq) { if (Math.round(p[K.tissue]) === 1) { this.old.noteOn(n, vel, this.op, seq); this.oact = 1; this.lastF = 440 * Math.pow(2, (n + (seq ? this.tr : 0) - 69) / 12); return; } let vi = -1; for (let i = 0; i < NV; i++) if (this.v[i].on && this.v[i].note === n && this.v[i].gate) vi = i; if (vi < 0) vi = this.alloc(); const v = this.v[vi];
      if (!v.on) { v.env = 0; v.vac = 0; v.lpg.a = 0; v.lpg.b = 0; v.pa = 0; v.pb = 0; v.ps = 0; v.fbb = 0; }
      v.on = 1; v.gate = 1; v.st = 0; v.note = n; v.vel = vel; v.age = 0; v.seq = seq ? 1 : 0; v.pan = ((vi * 0.381966) % 1) - 0.5; v.drift = this.rng.next() * 2 - 1; this.setVoice(v, p); this.lastF = v.f;
      this.lead = vi; }
    noteOff(n) { for (let i = 0; i < NV; i++) { const v = this.v[i]; if (v.on && v.note === n) { v.gate = 0; v.st = 2; } } if (this.oact) this.old.noteOff(n); }
    panic() { for (let i = 0; i < NV; i++) { this.v[i].on = 0; this.v[i].gate = 0; } this.old.panic(); this.qc = 0; this.snote = -1; }
    transpose(s) { this.tr = s; this.old.transpose(s); }
    // everything after the voices, emptied: called if a sample ever comes out broken, so the breakage cannot stay in a filter or a delay
    hush() { this.panic(); this.flush(); }
    flush() { this.old.flush(); for (let i = 0; i < 6; i++) { this.fm[i].a = 0; this.fm[i].b = 0; this.sf[i].a = 0; this.sf[i].b = 0; } for (let i = 0; i < 4; i++) this.apb[i].fill(0);
      for (let c = 0; c < 2; c++) { this.tb[c].fill(0); this.tl[c] = 0; this.fl[c] = 0; this.fs[c] = 0; this.pz[c].fill(0); this.pfb[c] = 0; this.pfl[c] = 0; this.cb[c].fill(0); this.cbp[c].a = 0; this.cbp[c].b = 0; this.ch[c] = 0; this.cll[c] = 0; this.kb[c].fill(0); this.kl[c] = 0; this.sc1[c] = 0; }
      for (let b = 0; b < NB; b++) { this.vb[b].a = 0; this.vb[b].b = 0; this.va[b] = 0; this.ve[b] = 0; } this.vm = 0; this.vlev = 0; for (let i = 0; i < NC; i++) { const c = this.cl[i]; c.live = 0; for (let k = 0; k < 3; k++) { c.r1[k] = 0; c.r2[k] = 0; } } for (let i = 0; i < NA; i++) this.art[i].on = 0; this.na = 0; this.s1.fill(0); this.s2.fill(0); this.spk.fill(0); this.sen = 0; this.oe.fill(0); this.oa = 0; this.qe = 0; this.qg = 0; this.qs = 0; this.rms = 0; }

    // a rib breaks: one impact made of a quick run of impulses, the gaps closing as it rebounds, too fast to hear as a rhythm, each
    // setting three splinters ringing. It sounds once, when the rib is broken, and never again.
    crack(rib, force, p) { const c = this.cl[this.cn]; this.cn = (this.cn + 1) % NC; const row = rib >> 1, side = rib & 1 ? 1 : -1, br = clamp(0.45 + 0.4 * p[K.bone_mallet], 0, 1), reb = 0.6;
      force = clamp(force, 0, 1.3); let n = 4 + Math.floor(this.rng.next() * 3.5); if (n > NQ) n = NQ;
      const t0 = this.sr * (0.0005 + 0.009 * (1 - br) * (0.4 + 0.6 * reb)) * (0.7 + 0.6 * this.rng.next()), r = 0.9 - 0.5 * reb; let t = 0, gap = t0;
      for (let k = 0; k < n; k++) { c.bt[k] = Math.floor(t); c.ba[k] = force * Math.pow(0.86, k) * (0.6 + 0.8 * this.rng.next()) * (k % 2 ? -1 : 1); t += gap * (this.rng.next() < 0.2 ? 1.9 : 1) + 1; gap *= r; if (gap < 24) gap = 24 + this.rng.next() * 30; }
      c.bn = n; c.bi = 0; c.bc = 0; c.live = 1; c.pan = side * (0.25 + 0.04 * row);
      const f0 = (1100 + 190 * (11 - row)) * Math.pow(2, (br - 0.5) * 2.2), tau = 0.004 + 0.03 * (1 - br) * (1 - br), rat = [1, 2.32 + 0.2 * this.rng.next(), 3.86 + 0.5 * this.rng.next()];
      for (let i = 0; i < 3; i++) { const w = TAU * clamp(f0 * rat[i], 80, this.sr * 0.42) / this.sr, rr = Math.exp(-1 / (tau * (1 - 0.25 * i) * this.sr)); c.rc[i] = 2 * rr * Math.cos(w); c.rr[i] = rr * rr; c.rg[i] = Math.sin(w); }
      this.fires++; }
    // which ribs are broken, and how far and which way each break has been pulled open (bx, by: -1..1). A rib newly broken cracks once.
    setRibs(mask, bx, by, p) { let n = 0; for (let i = 0; i < NR; i++) { const on = (mask[i] ? 1 : 0); if (on && !this.ribs[i] && p) this.crack(i, 1, p); this.ribs[i] = on; this.rbx[i] = on && bx ? clamp(+bx[i] || 0, -1, 1) : 0; this.rby[i] = on && by ? clamp(+by[i] || 0, -1, 1) : 0; n += on; } this.nrib = n; }
    // the liquid reaches a broken rib. Pulled up, the break is bowed: low, slow, scraping more the further it is open. Pulled down, it is
    // struck in a roll on the note, faster the further it is open. Sideways moves it down or up by a fifth or an octave.
    liquid(i, period, p) { const by = this.rby[i], dep = Math.abs(by); if (dep < 0.06) return; const a = this.art[this.an]; this.an = (this.an + 1) % NA; const sr = this.sr, row = i >> 1;
      let f = this.lastF * (row < 4 ? 2 : row < 8 ? 1 : 0.5) * Math.pow(2, IV[clamp(Math.round((this.rbx[i] + 1) * 2), 0, 4)] / 12);
      a.on = 1; a.rib = i; a.t = 0; a.len = Math.floor(sr * clamp(period * 0.5, 0.25, 1.6)); a.dep = dep; a.pan = (i & 1 ? 1 : -1) * (0.2 + 0.03 * row); a.r1 = 0; a.r2 = 0; a.r3 = 0; a.r4 = 0; a.nz = 0; a.lfo = 0; a.ph = 0;
      if (by < 0) { a.type = 0; while (f > 3200) f *= 0.5; const hard = p[K.bone_mallet], tau = 0.32 - 0.2 * hard, w = TAU * f / sr, rq = Math.exp(-1 / (tau * sr)), w2 = TAU * Math.min(f * 4, sr * 0.42) / sr, rq2 = Math.exp(-1 / (tau * 0.3 * sr));
        a.c1 = 2 * rq * Math.cos(w); a.q1 = rq * rq; a.g1 = Math.sin(w); a.c2 = 2 * rq2 * Math.cos(w2); a.q2 = rq2 * rq2; a.g2 = Math.sin(w2); a.hi = Math.floor(sr / (5 + 38 * dep * dep)); a.hc = 0; a.alt = 0; }
      else { a.type = 1; f *= 0.5; while (f < 35) f *= 2; while (f > 520) f *= 0.5; a.inc = f / sr; a.sv.a = 0; a.sv.b = 0; a.ss.a = 0; a.ss.b = 0; a.sv.set(Math.min(6000, f * (3.5 + 4 * p[K.bone_bow])), 1.3, sr); a.ss.set(clamp(f * (9 + 4 * dep), 900, 8000), 8, sr); a.lr = (3 + 11 * dep) / sr; }
      this.na = NA; this.fires++; }
    // an organ is sliced: its sub-bass sounds and dies away as the organ grows back
    slice(i) { i = clamp(i | 0, 0, NO - 1); let d = ODIV[i]; while (d > 1 && this.lastF / d < 30) d = d === 3 ? 2 : d >> 1; this.od[i] = d; this.oe[i] = 1; this.oat[i] = 0; this.oa = 1; this.pops++; }

    setVoice(v, p) { const T = TIS[clamp(Math.round(p[K.tissue]), 0, 7)], e = this.e, sr = this.sr, bend = Math.pow(2, (e[40] + p[K.drift] * 7 * v.drift) / 1200), f = 440 * Math.pow(2, (v.note + (v.seq ? this.tr : 0) - 69) / 12) * bend; v.f = f;
      v.ia = f / sr; v.ib = f * e[41] * Math.pow(2, (T[3] + e[74] + p[K.drift] * 12 * v.drift) / 1200) / sr; v.fr = Math.max(1, e[42] / f); v.fd = Math.min(3, 0.6 + 0.4 * Math.sqrt(v.fr));
      const col = clamp(e[43] + 0.3 * p[K.snap_x] * (v.vel - 0.5), 0, 1); v.lpg.set(clamp(f * Math.pow(2, -0.7 + v.vac * (1.2 + 6.5 * col)), 40, 17000), e[44], sr); v.idx = e[45] * (0.35 + 0.65 * v.vac); v.amp = v.vac * v.vac * (0.35 + 0.65 * v.vel); }

    // ---- what the page and the host hand over
    setDots(bar, cells) { const b = clamp(bar | 0, 0, 3), a = []; for (const c of cells) { const x = c | 0; if (x >= 0 && x < 256 && a.indexOf(x) < 0) a.push(x); } a.sort((p, q) => p - q); const n = Math.min(64, a.length); for (let i = 0; i < n; i++) this.dots[b][i] = a[i]; this.dn[b] = n; }
    setMotion(tool, len, pts) { const t = clamp(tool | 0, 0, NT - 1), n = Math.min(MP, Math.floor(pts.length / 3)); for (let i = 0; i < n * 3; i++) this.mpts[t][i] = pts[i]; this.mn[t] = n; this.mlen[t] = len; this.mt[t] = 0; this.mon[t] = n > 1 && len > 0.05 ? 1 : 0; if (t === 3) this.ci = 0; }
    // what the blade did, played back: a pull on a broken rib's handle (across, then down) or an organ opened
    cutEv(c, v) { c = Math.floor(c * 64); if (c < 0) return; if (c < NR) { if (this.ribs[c]) this.rbx[c] = clamp(v, -1, 1); } else if (c < 2 * NR) { if (this.ribs[c - NR]) this.rby[c - NR] = clamp(v, -1, 1); } else if (c < 2 * NR + NO) this.slice(c - 2 * NR); }
    setHold(tool, on) { this.mh[clamp(tool | 0, 0, NT - 1)] = on ? 1 : 0; }
    setHost(bpm, playing) { if (playing && !this.hostOn) this.seqReset(); this.hostBpm = bpm; this.hostOn = playing ? 1 : 0; }
    seqReset() { this.sb = 0; this.sc = 0; this.sp = 0; this.qc = 0; if (this.snote >= 0) { this.noteOff(this.snote); this.snote = -1; } }
    seqNew() { this.sgot.fill(0); this.slast = 0; }
    seqMutate(p) { for (let k = 0; k < 3; k++) { const b = Math.floor(this.srng.next() * 4) % 4, n = Math.max(1, p[K.seq_auto] >= 0.5 ? 16 : this.dn[b]), i = b * 64 + Math.floor(this.srng.next() * n) % n; this.chRhythm(p, i, i % 16, 1); this.chPitch(p, i, 1); this.sgot[i] = 3; } }

    // ---- CHANCE, as in the Ravel firmware: a phrase decided as the playhead reaches it, then remembered
    chRhythm(p, i, place, fresh) { const w = FEEL[clamp(Math.round(p[K.seq_feel]), 0, 3)][place & 15] * 0.1, dens = p[K.seq_dens], r = this.srng;
      if (fresh) this.son[i] = (dens >= 0.999 || r.next() < dens * w) ? 1 : 0;
      this.svel[i] = (w >= 1.2 && r.next() < p[K.seq_accent]) ? 124 : 78 + Math.floor(r.next() * 30);
      this.srat[i] = r.next() * 2 < p[K.seq_ratchet] ? (r.next() < 0.7 ? 1 : 2) : 0;
      this.smic[i] = (r.next() * 2 - 1) * p[K.seq_jitter]; }
    chPitch(p, i, fresh) { const rg = p[K.seq_range], r = this.srng, span = 1 + Math.floor(rg * 13 + 0.5), from = fresh ? this.slast : this.sdeg[i]; let mag = 1;
      if (fresh) { const u = r.next(); mag = u < 0.25 ? 0 : u < 0.65 ? 1 : u < 0.87 ? 2 : 3 + Math.floor(r.next() * 3); mag = Math.floor(mag * (0.4 + 1.6 * rg) + 0.5); }
      const pull = clamp(-from / span, -1, 1); let d = from + (r.next() < 0.5 + 0.45 * pull ? mag : -mag); if (d > span) d = 2 * span - d; if (d < -span) d = -2 * span - d; this.sdeg[i] = clamp(d, -span, span); }
    chNote(p, d) { const sc = SCALES[clamp(Math.round(p[K.seq_scale]), 0, 6)], L = sc.length; d = clamp(d, -36, 36); const o = Math.floor(d / L), k = d - o * L; return clamp(Math.round(p[K.seq_root]) + 12 + o * 12 + sc[k], 0, 127); }
    queue(t, kind, n, vel) { if (this.qc >= QN) return; const q = this.qc++; this.qt[q] = t; this.qk[q] = kind; this.qn[q] = n; this.qv[q] = vel; }
    dot(p, i, place, gapS, manual) { const lock = clamp(Math.round(p[K.seq_lock]), 0, 3), mem = p[K.seq_memory], drift = p[K.seq_drift], r = this.srng;
      if (!(this.sgot[i] & 1)) this.chRhythm(p, i, place, 1); else if (!(lock & 2) && r.next() >= mem) this.chRhythm(p, i, place, r.next() < drift ? 1 : 0);
      if (!(this.sgot[i] & 2)) this.chPitch(p, i, 1); else if (!(lock & 1) && r.next() >= mem) this.chPitch(p, i, r.next() < drift ? 1 : 0);
      this.sgot[i] = 3; this.si = i; this.sstep++; const on = manual ? 1 : this.son[i]; if (!on) return; this.slast = this.sdeg[i];
      const note = this.chNote(p, this.sdeg[i] + clamp(Math.round(p[K.seq_center]), -14, 14)), vel = this.svel[i] / 127, hits = 1 + this.srat[i], gs = gapS * this.sr, t0 = Math.max(0, this.smic[i]) * 0.25 * gs, each = (gs - t0) / hits;
      for (let h = 0; h < hits; h++) { this.queue(t0 + h * each, 1, note, vel * (h ? 0.8 : 1)); this.queue(t0 + h * each + Math.max(0.02 * this.sr, each * p[K.seq_gate] * 0.98), 0, note, 0); } }
    seqTick(p) { const run = p[K.seq_run] >= 0.5 && (p[K.seq_clock] < 0.5 || this.hostOn); if (run && !this.srun) this.seqReset(); if (!run && this.srun) { this.qc = 0; if (this.snote >= 0) { this.noteOff(this.snote); this.snote = -1; } } this.srun = run ? 1 : 0;
      for (let q = 0; q < this.qc;) { this.qt[q] -= CT; if (this.qt[q] <= 0) { if (this.qk[q]) { if (this.snote >= 0 && this.snote !== this.qn[q]) this.noteOff(this.snote); this.noteOn(this.qn[q], this.qv[q], p, 1); this.snote = this.qn[q]; } else if (this.snote === this.qn[q]) { this.noteOff(this.qn[q]); this.snote = -1; }
          this.qc--; this.qt[q] = this.qt[this.qc]; this.qk[q] = this.qk[this.qc]; this.qn[q] = this.qn[this.qc]; this.qv[q] = this.qv[this.qc]; } else q++; }
      if (!run) return; const bpm = p[K.seq_clock] >= 0.5 && this.hostBpm > 0 ? this.hostBpm : p[K.seq_tempo], au = p[K.seq_auto] >= 0.5; let left = bpm / 60 * CT / this.sr, guard = 0;
      while (left > 0 && guard++ < 16) { if (this.sb > 0 && p[K.bar2_on + this.sb - 1] < 0.5) { this.sb = (this.sb + 1) & 3; this.sc = 0; this.sp = 0; continue; } const b = this.sb, rate = RATES[clamp(Math.round(p[K.bar1_rate + b * 2]), 0, 6)], end = clamp(Math.round(p[K.bar1_len + b * 2]), 1, 16) * 16, cpb = 64 * rate, to = this.sc + left * cpb, n = au ? 16 : this.dn[b];
        while (this.sp < n) { const c = au ? this.sp * 16 : this.dots[b][this.sp]; if (c >= end || c > to) break; const nx = this.sp + 1 < n ? (au ? (this.sp + 1) * 16 : this.dots[b][this.sp + 1]) : end; this.dot(p, b * 64 + this.sp, au ? this.sp : c >> 4, (Math.min(nx, end) - c) / cpb * 60 / bpm, !au); this.sp++; }
        if (to >= end) { left -= (end - this.sc) / cpb; this.sc = 0; this.sp = 0; this.sb = (b + 1) & 3; } else { this.sc = to; left = 0; } } }

    // ---- the slow part: once every 32 samples
    control(p) { const sr = this.sr, dt = CT / sr, e = this.e, T = TIS[clamp(Math.round(p[K.tissue]), 0, 7)];
      for (let t = 0; t < NT; t++) { let x = p[K.pull_x + t * 2], y = p[K.pull_x + t * 2 + 1];
        if (t === 3) { if (this.mon[3] && !this.mh[3]) { const m = this.mpts[3], n = this.mn[3]; let wrap = 0; this.mt[3] += dt; if (this.mt[3] >= this.mlen[3]) { this.mt[3] -= this.mlen[3]; wrap = 1; }
            for (let ps = wrap ? 0 : 1; ps < 2; ps++) { const lim = ps ? this.mt[3] : 1e9; while (this.ci < n && m[this.ci * 3] <= lim) { this.cutEv(m[this.ci * 3 + 1], m[this.ci * 3 + 2]); this.ci++; } if (!ps) this.ci = 0; } } }
        else if (this.mon[t] && !this.mh[t]) { this.mt[t] += dt; if (this.mt[t] >= this.mlen[t]) this.mt[t] -= this.mlen[t]; const m = this.mpts[t], n = this.mn[t]; let i = 0; while (i < n - 1 && m[(i + 1) * 3] <= this.mt[t]) i++; const j = Math.min(n - 1, i + 1), t0 = m[i * 3], t1 = m[j * 3], f = t1 > t0 ? clamp((this.mt[t] - t0) / (t1 - t0), 0, 1) : 0; x = m[i * 3 + 1] + (m[j * 3 + 1] - m[i * 3 + 1]) * f; y = m[i * 3 + 2] + (m[j * 3 + 2] - m[i * 3 + 2]) * f; }
        this.tx[t] += (x - this.tx[t]) * 0.2; this.ty[t] += (y - this.ty[t]) * 0.2; }
      this.thp += 0.05 * Math.pow(2, (p[K.throb_x] + 1) * 4) * dt; this.thp -= Math.floor(this.thp); this.th = Math.sin(TAU * this.thp) * p[K.throb_r];
      // survey: each tool's two axes, split the way one macro control is split into many: the sides of it, its crease, the greater and the lesser
      const px = this.tx[0], py = this.ty[0], wx = this.tx[1], wy = this.ty[1], sx = this.tx[2], sy = this.ty[2];
      const pUp = Math.max(0, py), pDn = Math.max(0, -py), pCr = Math.abs(px), pRt = Math.max(0, px), pLf = Math.max(0, -px), wCr = Math.abs(wx), wUp = Math.max(0, wy), wDn = Math.max(0, -wy), sDn = Math.max(0, sy), sUp = Math.max(0, -sy), orr = Math.max(pCr, wCr), and = Math.min(pUp, wUp);
      this.T = clamp(py + this.th * (0.5 + 0.5 * p[K.throb_y]) * 0.12, -1, 1);
      // stress builds as it is pulled, turned and pressed, and leaks away. It pumps the liquid.
      this.stress = Math.min(1.5, this.stress * Math.exp(-dt / 1.4) + Math.abs(py - this.pT) * 1.2 + Math.abs(wx - this.pTw) * 1.0 + Math.abs(sy - this.pPr) * 0.8); this.pT = py; this.pTw = wx; this.pPr = sy;
      // the liquid: one pulse after another down the cage, top rib to bottom
      { const flow = 0.15 * Math.pow(27, p[K.bone_flow]) * (1 + 2 * Math.min(1, this.stress)), l0 = this.lq; this.lq += flow * dt; const wrap = this.lq >= 1; if (wrap) this.lq -= 1;
        if (this.nrib > 0) for (let i = 0; i < NR; i++) { if (!this.ribs[i]) continue; const at = ((i >> 1) + 0.5) / 12; if (wrap ? (at > l0 || at <= this.lq) : (at > l0 && at <= this.lq)) this.liquid(i, 1 / flow, p); } }
      // the ribs as a row of resonators on the harmonics of the last note. Twist moves a hand across them: each one it passes is plucked,
      // and the voices leak into the ones under the hand. Up adds the same row an octave higher that rings longer; down mutes.
      { let sb = this.lastF; while (sb * 16 > 9000) sb *= 0.5; const rg = p[K.strum_ring], tau = (0.08 + 2.5 * rg * rg) * (1 - 0.85 * wDn);
        for (let j = 0; j < NH * 2; j++) { const hi = j >= NH, h = HARM[hi ? j - NH : j], w = TAU * Math.min(sb * h * (hi ? 2 : 1), sr * 0.42) / sr, rq = Math.exp(-1 / (tau * (hi ? 2.2 : 1) / (1 + 0.06 * h) * sr)); this.scf[j] = 2 * rq * Math.cos(w); this.sqf[j] = rq * rq; this.sgf[j] = Math.sin(w); }
        const pos = (wx * 0.5 + 0.5) * NH, i0 = Math.floor(this.spos), i1 = Math.floor(pos), amp = clamp(Math.abs(pos - this.spos) * 2.5, 0.15, 1); let ex = 0;
        if (i1 > i0) { for (let j = i0 + 1; j <= i1; j++) if (j >= 0 && j < NH) { this.spk[j] += amp; ex = 1; } } else if (i1 < i0) { for (let j = i0; j > i1; j--) if (j >= 0 && j < NH) { this.spk[j] += amp; ex = 1; } }
        this.spos = pos; const amt = clamp(wCr * 1.6, 0, 1) * 3; for (let j = 0; j < NH; j++) { const d = j + 0.5 - pos; this.sw[j] = amt * Math.exp(-d * d / 1.6) * (1 - Math.sqrt(this.sqf[j])); } if (ex || amt > 0) this.sex = 1; else if (this.sen < 1e-5) this.sex = 0;
        e[65] = p[K.strum_level] * 0.9; e[66] = wUp; }
      this.seqTick(p);
      // the strung voice follows the same dials and tools, each added to where it was set
      if (this.oact) { const o = this.op; o[K1.snap_x] = clamp(-0.8 + p[K.snap_x], -1, 1); o[K1.snap_y] = clamp(p[K.snap_y], -1, 1); o[K1.snap_r] = clamp(0.62 + (p[K.snap_r] - 0.5), 0, 1); o[K1.marrow_x] = clamp(-0.35 + p[K.body_x], -1, 1); o[K1.marrow_y] = clamp(-0.3 + (p[K.body_y] + 0.2), -1, 1); o[K1.marrow_r] = clamp(0.45 + (p[K.body_r] - 0.22), 0, 1);
        o[K1.throb_x] = clamp(-0.3 + p[K.throb_x], -1, 1); o[K1.throb_y] = clamp(-0.6 + p[K.throb_y], -1, 1); o[K1.throb_r] = clamp(p[K.throb_r] + 0.15, 0, 1); o[K1.tug_x] = px; o[K1.tug_y] = py; o[K1.twist_x] = wx; o[K1.twist_y] = wy; o[K1.pinch_x] = sx; o[K1.crush_y] = sy;
        o[K1.tendons] = clamp(0.54 + (p[K.sub] - 0.3), 0, 1); o[K1.stiffness] = clamp(0.58 + (p[K.fold] - 0.2), 0, 1); o[K1.coupling] = clamp(0.91 + (p[K.ring] - 0.2), 0, 1); o[K1.drift] = clamp(0.25 + (p[K.drift] - 0.2), 0, 1); }
      // what the voices share
      const form = clamp(p[K.body_r] + 0.3 * sx, 0, 1), bite = clamp(0.5 + 0.5 * p[K.body_y] + this.th * 0.15 * (0.5 + 0.5 * p[K.throb_y]) + 0.25 * pUp - 0.2 * pDn + 0.2 * and, 0, 1);
      e[36] = clamp(1 - form * 2, 0, 1); e[38] = clamp(form * 2 - 1, 0, 1); e[37] = 1 - e[36] - e[38];
      let ri = 1; { let bd = 9; for (let i = 0; i < 8; i++) { const d = Math.abs(RATIOS[i] - T[2]); if (d < bd) { bd = d; ri = i; } } } ri = clamp(ri + Math.round(p[K.body_x] * 3.5), 0, 7);
      e[40] = this.T * 200; e[41] = RATIOS[ri]; e[42] = T[5] * Math.pow(2, (bite - 0.5) * 3 + 0.4 * py - 0.6 * sDn + 0.7 * wx); e[74] = 45 * pLf;
      e[43] = clamp(p[K.colour] + 0.3 * py + 0.15 * (bite - 0.5) - 0.25 * sDn + 0.2 * sUp, 0, 1); e[44] = 0.6 + Math.pow(clamp(p[K.ring] + T[7] * 0.3, 0, 1), 2) * 9;
      e[45] = bite * bite * 5 + wCr * 1.5 + orr * 0.5; e[46] = clamp(p[K.fold] + T[4] * 0.5 + 0.3 * wCr + 0.2 * sDn, 0, 1.6); e[47] = clamp(p[K.sub] * (0.5 + T[6]), 0, 1); e[48] = T[8] * (0.4 + 1.2 * e[38]) + 0.03 * sUp; e[49] = 0.15 + 0.5 * wCr;
      // the envelope: one control from a hard snap, through a pluck that rings on, to a slow swell that holds
      const s = p[K.snap_r], len = Math.pow(2, p[K.snap_y] * 2) * T[9], ta = s < 0.55 ? 0.0008 + 0.004 * s : 0.003 * Math.pow(600, (s - 0.55) / 0.45), td = 0.07 * Math.pow(40, Math.min(1, s / 0.55)) * len, tr = (0.05 + 2.4 * s * s) * len;
      e[50] = 1 - Math.exp(-1 / (ta * sr)); e[51] = 1 - Math.exp(-1 / (td * sr)); e[52] = s < 0.4 ? 0 : Math.min(0.92, (s - 0.4) / 0.6); e[53] = Math.exp(-1 / (tr * sr)); e[54] = 1 - Math.exp(-1 / (0.0007 * sr)); e[55] = 1 - Math.exp(-1 / ((0.004 + 0.03 * (1 - p[K.colour])) * sr));
      let a2 = 0; for (let i = 0; i < NV; i++) { const v = this.v[i]; if (!v.on) continue; v.age += CT; this.setVoice(v, p); a2++; if (v.st !== 0 && v.vac < 2e-4 && v.age > sr * 0.05) v.on = 0; } this.act = a2;
      e[6] = p[K.spread] * (1 + 0.6 * pCr); e[10] = p[K.bone_level] * 1.1; e[11] = p[K.ves_level] * 0.8; e[71] = p[K.bone_mallet]; e[72] = p[K.bone_bow];
      { const pr = p[K.ves_pressure], vis = p[K.ves_viscous], pu = p[K.ves_pulp]; e[67] = pr * pr * 14; e[68] = 1 + 5 * pu; e[70] = pu * 0.6; e[69] = Math.exp(-1 / ((0.12 + 1.4 * vis * vis) * sr)); e[73] = this.lastF / sr; }
      // press: density before the filters
      e[7] = 1 + 5 * sDn; e[8] = 1 / Math.pow(e[7], 0.7);
      // three linked filters: low, centre, high, moved together by freq and pushed apart by span
      { const fq = clamp(p[K.sis_freq] * Math.pow(2, -1.5 * sDn + 0.8 * sUp + 0.5 * this.T), 30, 16000), sp = clamp(p[K.sis_span] + 0.35 * pRt, 0, 1), q = p[K.sis_q], Q = q > 0 ? 0.7 + q * q * 22 : 0.7, md = clamp(Math.round(p[K.sis_mode]), 0, 2);
        for (let c = 0; c < 2; c++) { const k = Math.pow(2, sp * 3 * (c ? 1 + 0.04 * e[6] : 1)); this.sf[c * 3].set(md === 0 ? fq * k : fq / k, md === 1 ? Q : Math.max(0.7, Q * 0.5), sr); this.sf[c * 3 + 1].set(fq, Q, sr); this.sf[c * 3 + 2].set(md === 2 ? fq / k : fq * k, md === 1 ? Q : Math.max(0.7, Q * 0.5), sr); for (let j = 0; j < 3; j++) this.sg[c * 3 + j] = this.sf[c * 3 + j].g; }
        e[56] = p[K.sis_mix]; e[57] = md; e[58] = q < 0 ? -q : 0; e[59] = p[K.sis_fm] * 0.9; e[60] = md === 1 ? 1 / Math.sqrt(Q) * 1.6 * (1 + 2 * sp) : 1 / (1 + 0.04 * (Q - 0.7)); e[61] = fq; e[62] = sp; }
      // the cavity's three resonances: after the note, the scale's root, or a fixed throat
      const mode = Math.round(p[K.cav_mode]), tilt = Math.pow(2, (p[K.cav_tilt] - 0.5) * 2), base = mode === 0 ? this.lastF : mode === 1 ? 440 * Math.pow(2, (Math.round(p[K.seq_root]) - 69) / 12) : 0, q = 2 + 26 * p[K.cav_ring] * p[K.cav_ring];
      const fr = mode === 2 ? [420, 1150, 2600] : [base * 2, base * 3, base * 5];
      for (let i = 0; i < 3; i++) { let f = fr[i] * tilt; while (f > 7000) f *= 0.5; while (f < 90) f *= 2; this.fm[i].set(f, q, sr); this.fm[i + 3].set(f * (1 + 0.012 * e[6]), q, sr); }
      e[0] = p[K.cav_amount]; e[1] = 0.6 * p[K.cav_membrane]; e[2] = clamp(sr * 0.0065, 8, 2000); e[3] = 0.72 * p[K.cav_tube]; e[4] = p[K.cav_air] * 0.05; e[5] = 1 - Math.exp(-TAU * (18000 * Math.pow(0.066, p[K.cav_dampen])) / sr);
      // swell: where the twelve stages sit, and how they move (a slow wave, a wander, or a ping from each hit)
      const rate = p[K.sw_rate], mo = p[K.sw_motion], w1 = clamp(1 - Math.abs(mo - 0.5) * 2, 0, 1), w2 = clamp(mo * 2 - 1, 0, 1), w0 = clamp(1 - mo * 2, 0, 1); this.pph += rate * dt; this.pph -= Math.floor(this.pph);
      this.prc -= rate * dt * 2; if (this.prc <= 0) { this.prc += 1; this.prt = this.rng.next() * 2 - 1; } this.prn += (this.prt - this.prn) * clamp(rate * dt * 6, 0, 1); this.ping *= Math.exp(-dt * (2 + rate * 3));
      const cen = 80 * Math.pow(30, p[K.sw_colour]), dep = p[K.sw_depth] * 3;
      for (let c = 0; c < 2; c++) { const m = w0 * Math.sin(TAU * (this.pph + c * 0.25 * e[6])) + w1 * this.prn * (c ? 0.8 : 1) + w2 * (this.ping * 2 - 0.6), f = clamp(cen * Math.pow(2, dep * m * 0.5), 20, sr * 0.3), tn = Math.tan(Math.PI * f / sr); this.pa[c] = (tn - 1) / (tn + 1); }
      e[19] = p[K.sw_on] >= 0.5 ? p[K.sw_mix] : 0; e[20] = 0.72 * p[K.sw_glass]; e[21] = 1 - Math.exp(-TAU * 3000 / sr);
      // material: the tone is split into 48 bands, each band is levelled so the tone's own colour is taken off it, and a material's
      // spectrum is put on in its place. Nothing is added: with no tone there is nothing to hear.
      e[22] = p[K.voc_on] >= 0.5 ? p[K.voc_mix] : 0; if (e[22] > 0) { const src = p[K.voc_source], w0 = clamp(1 - src, 0, 1), w1 = clamp(1 - Math.abs(src - 1), 0, 1), w2 = clamp(src - 1, 0, 1), dep2 = p[K.voc_depth], sh = p[K.voc_shift] * 12, mo = Math.min(1, p[K.voc_rate] * 4) * 1.6;
        this.vt += dt * 0.05 * Math.pow(40, p[K.voc_rate]); const ka = 1 - Math.exp(-dt / 0.008), kr = 1 - Math.exp(-dt / 0.04), kg = (1 - Math.exp(-dt / 0.012)) / CT; let P = 0; { const m2 = this.vm / CT; this.vm = 0; this.vlev += (m2 - this.vlev) * (m2 > this.vlev ? ka : kr); this.vx = 0.5 * dep2; this.vo = VOG / (1 + 1.55 * this.vx); this.vn = 1 / (1.4 * Math.sqrt(this.vlev) + 1e-4);
          const ps = this.vpl + this.vpr; if (ps > 1e-9) { this.vbl += (Math.sqrt(2 * this.vpl / ps) - this.vbl) * kr; this.vbr += (Math.sqrt(2 * this.vpr / ps) - this.vbr) * kr; } this.vpl = 0; this.vpr = 0; }
        for (let b = 0; b < NB; b++) { const a2 = this.va[b] / CT; this.va[b] = 0; this.ve[b] += (a2 - this.ve[b]) * (a2 > this.ve[b] ? ka : kr); P += this.ve[b]; } const lev = Math.sqrt(P / NB);
        for (let b = 0; b < NB; b++) { const q = clamp(b - sh + mo * (Math.sin(TAU * this.vt * 0.13 + b * 0.21) + 0.55 * Math.sin(TAU * this.vt * 0.31 - b * 0.47)) + 16, 0, MATN - 1.001), i0 = Math.floor(q), f = q - i0;
          const M = w0 * (this.mat[0][i0] + (this.mat[0][i0 + 1] - this.mat[0][i0]) * f) + w1 * (this.mat[1][i0] + (this.mat[1][i0 + 1] - this.mat[1][i0]) * f) + w2 * (this.mat[2][i0] + (this.mat[2][i0 + 1] - this.mat[2][i0]) * f);
          const rr = Math.max(1e-9, lev / (Math.sqrt(this.ve[b]) + 0.03 * lev + 1e-6)), tg = Math.exp(dep2 * (0.8 * Math.log(rr) + Math.log(M))); this.vd[b] = (tg - this.vg[b]) * kg; } }
      // crystal, skin, squish
      e[23] = p[K.cry_on] >= 0.5 ? p[K.cry_mix] : 0; const ctm = Math.min(p[K.cry_time], (CB - 16384) / sr - 0.1); e[24] = ctm * sr; e[25] = Math.pow(2, Math.round(p[K.cry_pitch]) / 12); e[26] = p[K.cry_fb]; e[27] = 1 + Math.floor(p[K.cry_crush] * p[K.cry_crush] * 23); e[28] = 1 - Math.exp(-TAU * (6000 / (1 + ctm * 4)) / sr); e[29] = 0.0004 * ctm;
      const cf = 200 * Math.pow(25, p[K.cry_band]); this.cbp[0].set(cf, 1.2, sr); this.cbp[1].set(cf, 1.2, sr); this.cwob += dt * 0.7; e[30] = 1 + 0.0015 * Math.sin(TAU * this.cwob) * (0.3 + ctm);
      e[31] = p[K.comb_on] >= 0.5 ? p[K.comb_mix] : 0; e[32] = clamp(sr / p[K.comb_tune], 4, 4090); e[33] = p[K.comb_fb]; e[34] = 1 - Math.exp(-TAU * (14000 * Math.pow(0.05, p[K.comb_damp])) / sr); e[35] = p[K.volume] * p[K.volume] * 1.6;
      { const sq = p[K.comp_squish]; e[12] = p[K.comp_on] >= 0.5 ? 1 : 0; e[13] = Math.exp(sq * 2.76); e[14] = 1 / ((0.05 + p[K.comp_rel] * p[K.comp_rel] * 0.8) * sr); e[15] = sq; e[16] = Math.cos(p[K.comp_mix] * 1.5708); e[17] = Math.sin(p[K.comp_mix] * 1.5708) * Math.exp(-sq * 0.15); e[9] = 1 - Math.exp(-1 / (0.0015 * sr)); e[39] = 1 - Math.exp(-1 / (0.012 * sr)); e[63] = 1 - Math.exp(-1 / (0.002 * sr)); } }

    process(p, L, R, n) { if (n > OBN) { for (let o = 0; o < n; o += OBN) { const m = Math.min(OBN, n - o); this.process(p, L.subarray(o, o + m), R.subarray(o, o + m), m); } return; }
      const e = this.e, sr = this.sr, rng = this.rng, oa = this.oact, o0 = this.ob[0], o1 = this.ob[1]; let sq = 0; if (oa) this.old.process(this.op, o0, o1, n);
      for (let i = 0; i < n; i++) { if (this.ct <= 0) { this.control(p); this.ct = CT; } this.ct--; let l = 0, r = 0, led = 0;
        for (let vi = 0; vi < NV; vi++) { const v = this.v[vi]; if (!v.on) continue;
          // the gate's lamp and cell
          if (v.st === 0) { v.env += e[50] * (1.06 - v.env); if (v.env >= 1) { v.env = 1; v.st = 1; } } else if (v.st === 1) v.env += e[51] * (e[52] - v.env); else v.env *= e[53];
          v.vac += (v.env > v.vac ? e[54] : e[55]) * (v.env - v.vac);
          // the second oscillator, then the first heard three ways
          v.pb += v.ib; v.pb -= Math.floor(v.pb); const b = Math.sin(TAU * v.pb + v.fbb * e[49]); v.fbb = b;
          v.pa += v.ia; if (v.pa >= 1) v.pa -= 1; if (vi === this.lead) { if (v.pa < this.lp) this.lc = (this.lc + 1) % 24; this.lp = v.pa; led = 1; } v.ps += v.ia * 0.5; if (v.ps >= 1) v.ps -= 1; const pa = v.pa, sub = Math.sin(TAU * v.ps);
          let x = 0;
          if (e[36] > 0.001) { const a = Math.sin(TAU * pa + v.idx * b); x += e[36] * Math.sin(a * 1.5708 * (1 + 4 * e[46] * (0.4 + 0.6 * v.vac))); }
          if (e[37] > 0.001) { const fp = pa * v.fr * (1 + 0.12 * v.idx * b); if (fp < 1 && fp > 0) { const w = 0.5 - 0.5 * Math.cos(TAU * fp); x += e[37] * Math.sin(TAU * fp * (1 + e[46])) * w * 1.5 * v.fd; } }
          if (e[38] > 0.001) { let ph = pa + 0.04 * v.idx * b; ph -= Math.floor(ph); let saw = 2 * ph - 1; const dtq = v.ia; if (ph < dtq) { const t = ph / dtq; saw -= t + t - t * t - 1; } else if (ph > 1 - dtq) { const t = (ph - 1) / dtq; saw -= t * t + t + t + 1; }
            x += e[38] * tanh((saw * 0.6 + sub * e[47] * 0.7) * (1 + e[46])) * 0.9; }
          x += sub * e[47] * 0.45 * (1 - e[38]); if (e[48] > 0) { v.nz += 0.25 * ((rng.next() * 2 - 1) - v.nz); x += v.nz * e[48] * 2; }
          v.lpg.run(x); const out = v.lpg.lp * v.amp * 0.4, pn = v.pan * e[6]; l += out * (1 - pn); r += out * (1 + pn); }
        if (oa) { l += o0[i] * 4.5; r += o1[i] * 4.5; }
        if (!led) { this.lp += e[73]; if (this.lp >= 1) { this.lp -= 1; this.lc = (this.lc + 1) % 24; } } const core = l + r;
        // the strummed ribs
        if (this.sex) { const cin = core * 0.5, sh = e[66]; let sl = 0, srr = 0, en = 0;
          for (let j = 0; j < NH; j++) { const ex = this.spk[j] + cin * this.sw[j]; this.spk[j] = 0; let y = this.scf[j] * this.s1[j] - this.sqf[j] * this.s2[j] + ex * this.sgf[j]; this.s2[j] = this.s1[j]; this.s1[j] = y; en += y < 0 ? -y : y; const pn = j & 1 ? 0.3 : -0.3; sl += y * (1 - pn); srr += y * (1 + pn);
            const k = j + NH; y = this.scf[k] * this.s1[k] - this.sqf[k] * this.s2[k] + ex * sh * this.sgf[k]; this.s2[k] = this.s1[k]; this.s1[k] = y; en += y < 0 ? -y : y; sl += y * (1 + pn * 2.4) * 0.7; srr += y * (1 - pn * 2.4) * 0.7; }
          this.sen = en; l += tanh(sl * 0.4) * e[65]; r += tanh(srr * 0.4) * e[65]; }
        // a rib breaking: one complex impact
        if (this.nl > 0 || this.fires !== this.pf) { this.pf = this.fires; let live = 0; for (let ci = 0; ci < NC; ci++) { const c = this.cl[ci]; if (!c.live) continue; let imp = 0; if (c.bi < c.bn) { if (c.bc >= c.bt[c.bi]) { imp = c.ba[c.bi]; c.bi++; } c.bc++; }
            let bone = imp * 0.4, en = 0; for (let k = 0; k < 3; k++) { const y = c.rc[k] * c.r1[k] - c.rr[k] * c.r2[k] + imp * c.rg[k] * (k === 0 ? 1 : k === 1 ? 0.6 : 0.4); c.r2[k] = c.r1[k]; c.r1[k] = y; bone += y * 0.35; en += y < 0 ? -y : y; }
            if (c.bi >= c.bn && en < 1e-4) c.live = 0; else live++; bone *= e[10]; l += bone * (1 - c.pan); r += bone * (1 + c.pan); } this.nl = live; }
        // the liquid in the breaks: rolls and bows
        if (this.na > 0) { let live = 0; for (let ai = 0; ai < NA; ai++) { const a = this.art[ai]; if (!a.on) continue; if (a.t >= a.len) { a.on = 0; continue; } live++; const u = a.t / a.len, w = Math.sin(Math.PI * u); a.t++; let y;
            if (a.type === 0) { let imp = 0; if (--a.hc <= 0) { a.hc = a.hi; imp = (a.alt ? 0.7 : 1) * (0.35 + 0.65 * w); a.alt ^= 1; }
              const y1 = a.c1 * a.r1 - a.q1 * a.r2 + imp * a.g1; a.r2 = a.r1; a.r1 = y1; const y2 = a.c2 * a.r3 - a.q2 * a.r4 + imp * a.g2 * e[71]; a.r4 = a.r3; a.r3 = y2; y = (y1 + y2 * 0.5 + imp * 0.2 * e[71]) * Math.min(1, (1 - u) * 8) * 0.5; }
            else { const wn = rng.next() * 2 - 1; a.nz += 0.02 * (wn - a.nz); a.ph += a.inc * (1 + 0.5 * a.dep * e[72] * a.nz); if (a.ph >= 1) a.ph -= 1; const saw = 2 * a.ph - 1; a.lfo += a.lr; if (a.lfo >= 1) a.lfo -= 1;
              a.sv.run(saw * (1 + e[72] * a.nz * 8)); a.ss.run(saw * wn * e[72]); y = (tanh(a.sv.lp * 1.5) * 0.55 + a.ss.bp * a.dep * a.dep * 1.6) * w * (1 - a.dep * 0.5 * (0.5 + 0.5 * Math.sin(TAU * a.lfo))); }
            y *= e[10] * 0.6; l += y * (1 - a.pan); r += y * (1 + a.pan); } this.na = live; }
        // press, then the three filters
        if (e[7] > 1.001) { l = tanh(l * e[7]) * e[8]; r = tanh(r * e[7]) * e[8]; }
        if (e[56] > 0.001) { for (let c = 0; c < 2; c++) { const x = c ? r : l, o = c * 3, lo = this.sf[o], ce = this.sf[o + 1], hi = this.sf[o + 2];
            if (e[59] > 0) { const m = clamp(1 + e[59] * this.sc1[c] * 3, 0.2, 3); lo.setG(clamp(this.sg[o] * m, 0.001, 3)); hi.setG(clamp(this.sg[o + 2] * m, 0.001, 3)); }
            // low: two lowpasses in a row, span pulling their corners apart; formant: three bands side by side; high: two highpasses in a row
            let y; if (e[57] === 1) { lo.run(x); ce.run(x); hi.run(x); y = (lo.bp * lo.k + ce.bp * ce.k + hi.bp * hi.k) * e[60]; } else if (e[57] === 0) { lo.run(x); ce.run(lo.lp); y = ce.lp * e[60]; } else { ce.run(x); hi.run(ce.hp); y = hi.hp * e[60]; }
            this.sc1[c] = clamp(ce.bp * ce.k, -1, 1); y = y * (1 - e[58]) + x * e[58]; y = tanh(y * 0.7) / 0.7; const o2 = x + e[56] * (y - x); if (c) r = o2; else l = o2; } }
        // sliced organs: a sub-bass locked to a division of the lead voice's cycle, its phase bent through zero by the voices
        if (this.oa) { let sum = 0, any = 0; for (let k = 0; k < NO; k++) { if (this.oe[k] < 1e-4) continue; any = 1; const d = this.od[k], ph = ((this.lc % d) + this.lp) / d, m = e[67] * core; this.oat[k] += (1 - this.oat[k]) * 0.004;
            sum += tanh((Math.sin(TAU * ph + m) + e[70] * Math.sin(TAU * 2 * ph + m * 0.5)) * e[68]) * this.oe[k] * this.oat[k]; this.oe[k] *= e[69]; } this.oa = any; sum *= e[11]; l += sum; r += sum; }
        // the cavity
        const am = e[0]; if (am > 0.001) { const wl = this.fm[0].run(l) * this.fm[0].k + this.fm[1].run(l) * this.fm[1].k * 0.8 + this.fm[2].run(l) * this.fm[2].k * 0.6, wr = this.fm[3].run(r) * this.fm[3].k + this.fm[4].run(r) * this.fm[4].k * 0.8 + this.fm[5].run(r) * this.fm[5].k * 0.6; l += am * (wl * 1.2 - l * 0.3); r += am * (wr * 1.2 - r * 0.3); }
        const ai = this.api, g1 = e[1]; if (g1 > 0.001) { for (let c = 0; c < 2; c++) { let x = c ? r : l; for (let k = 0; k < 2; k++) { const b = this.apb[c * 2 + k], dly = k ? (c ? 353 : 337) : (c ? 127 : 113), z = b[(ai - dly) & 1023], w = x + g1 * z; b[ai] = w; x = z - g1 * w; } if (c) r = x; else l = x; } } this.api = (ai + 1) & 1023;
        if (e[3] > 0.001) { for (let c = 0; c < 2; c++) { const b = this.tb[c], d = e[2] * (c ? 1 + 0.07 * e[6] : 1), ri = ai - d + 4096, i0 = Math.floor(ri), frc = ri - i0, z = b[i0 & 2047] + (b[(i0 + 1) & 2047] - b[i0 & 2047]) * frc; this.tl[c] += 0.45 * (z - this.tl[c]); const x = (c ? r : l) + e[3] * this.tl[c]; b[ai & 2047] = x; if (c) r = x; else l = x; } } else { this.tb[0][ai & 2047] = l; this.tb[1][ai & 2047] = r; }
        this.fs[0] += 0.01 * (Math.abs(l) + Math.abs(r) - this.fs[0]); this.fs[1] += 0.0004 * (Math.abs(l) + Math.abs(r) - this.fs[1]); if (this.fs[0] > this.fs[1] * 2.2 + 0.01 && this.ping < 0.5) this.ping = 1;
        if (e[4] > 0) { const a = e[4] * this.fs[0]; l += (rng.next() * 2 - 1) * a; r += (rng.next() * 2 - 1) * a; }
        this.fl[0] += e[5] * (l - this.fl[0]); this.fl[1] += e[5] * (r - this.fl[1]); l = this.fl[0]; r = this.fl[1];
        // swell
        if (e[19] > 0.001) { for (let c = 0; c < 2; c++) { const z = this.pz[c], a = this.pa[c]; let x = (c ? r : l) + this.pfb[c] * e[20]; for (let k = 0; k < 12; k++) { const y = a * x + z[k]; z[k] = x - a * y; x = y; } this.pfl[c] += e[21] * (x - this.pfl[c]); this.pfb[c] = tanh(this.pfl[c]); const dry = c ? r : l, o = dry + e[19] * 0.5 * (x - dry); if (c) r = o; else l = o; } }
        // wet
        if (e[22] > 0.001) { const m0 = (l + r) * 0.5; this.vm += m0 * m0; this.vpl += l * l; this.vpr += r * r; const m = m0 + this.vx * tanh(2.5 * m0 * this.vn) / this.vn; let wl = 0, wr = 0; for (let b = 0; b < NB; b++) { this.vg[b] += this.vd[b]; const y0 = this.vb[b].run(m); this.va[b] += y0 * y0; const y = y0 * this.vg[b]; if (b & 1) { wl += y * 0.35; wr += y; } else { wl += y; wr += y * 0.35; } } l = l * (1 - e[22]) + wl * this.vo * this.vbl * e[22]; r = r * (1 - e[22]) + wr * this.vo * this.vbr * e[22]; }
        // crystal
        if (e[23] > 0.001) { this.cph += (1 - e[25] * e[30]) / (0.08 * sr); this.cph -= Math.floor(this.cph); const p1 = this.cph, p2 = p1 < 0.5 ? p1 + 0.5 : p1 - 0.5, w1 = Math.sin(Math.PI * p1), w2 = Math.sin(Math.PI * p2), G = 0.08 * sr; if (++this.chc >= e[27]) this.chc = 0;
          for (let c = 0; c < 2; c++) { const b = this.cb[c], r1 = this.cw - (e[24] + G * p1) + CB, r2 = this.cw - (e[24] + G * p2) + CB, i1 = Math.floor(r1), i2 = Math.floor(r2), f1 = r1 - i1, f2 = r2 - i2; let y = (b[i1 & CM] + (b[(i1 + 1) & CM] - b[i1 & CM]) * f1) * w1 * w1 + (b[i2 & CM] + (b[(i2 + 1) & CM] - b[i2 & CM]) * f2) * w2 * w2;
            y = this.cbp[c].run(y) * 1.2; if (this.chc === 0) this.ch[c] = y; y = this.ch[c]; this.cll[c] += e[28] * (tanh(y * 1.5) / 1.5 + (rng.next() * 2 - 1) * e[29] - this.cll[c]); y = this.cll[c]; const x = c ? r : l; b[this.cw] = x + e[26] * y; if (c) r = x + e[23] * y; else l = x + e[23] * y; } this.cw = (this.cw + 1) & CM; }
        // skin
        if (e[31] > 0.001) { for (let c = 0; c < 2; c++) { const b = this.kb[c], ri = this.kw - e[32] * (c ? 1.003 : 1) + 8192, i0 = Math.floor(ri), frc = ri - i0, z = b[i0 & 4095] + (b[(i0 + 1) & 4095] - b[i0 & 4095]) * frc; this.kl[c] += e[34] * (z - this.kl[c]); const x = c ? r : l, y = x + e[33] * this.kl[c]; b[this.kw] = tanh(y); const o = x + e[31] * 0.6 * (y * 0.6 - x); if (c) r = o; else l = o; } this.kw = (this.kw + 1) & 4095; }
        // squish: a limiter pushed too hard. It listens in decibels, lets go more slowly the deeper it was pressed, and keeps a little of the squeeze for a second
        if (e[12] > 0) { const xl = l * e[13], xr = r * e[13], a = Math.max(xl < 0 ? -xl : xl, xr < 0 ? -xr : xr); this.qe += (a - this.qe) * (a > this.qe ? e[9] : e[39]); const ov = 8.6859 * Math.log(this.qe + 1e-6) + 6, k = ov <= -6 ? 0 : ov < 6 ? (ov + 6) * (ov + 6) / 24 : ov, want = k * 0.92;
          if (want > this.qg) this.qg += (want - this.qg) * e[63]; else this.qg += (want - this.qg) * e[14] / (1 + e[15] * this.qg * 0.12); const hold = this.qg * 0.3 * e[15]; this.qs += (hold - this.qs) * (hold > this.qs ? 0.002 : 1 / (1.3 * sr));
          const tot = this.qg + this.qs, g = Math.exp(-tot * 0.11513); this.gr = tot; l = l * e[16] + tanh(xl * g * 1.2) * e[17] * 1.5; r = r * e[16] + tanh(xr * g * 1.2) * e[17] * 1.5; } else this.gr = 0;
        l *= e[35]; r *= e[35]; l = l > 0.8 ? 0.8 + 0.2 * tanh((l - 0.8) * 5) : l < -0.8 ? -0.8 + 0.2 * tanh((l + 0.8) * 5) : l; r = r > 0.8 ? 0.8 + 0.2 * tanh((r - 0.8) * 5) : r < -0.8 ? -0.8 + 0.2 * tanh((r + 0.8) * 5) : r;
        if (!(l === l) || !(r === r)) { l = 0; r = 0; this.panic(); this.flush(); } L[i] = l; R[i] = r; sq += l * l + r * r; }
      this.rms += 0.3 * (Math.sqrt(sq / (2 * n + 1e-9)) - this.rms); if (oa && Math.round(p[K.tissue]) !== 1 && this.old.act === 0 && this.old.rms < 1e-5) this.oact = 0; }

    viz() { const vn = [], va = [], ab = new Array(NR).fill(0); for (let i = 0; i < NV; i++) { const v = this.v[i]; vn.push(v.on ? v.note + (v.seq ? this.tr : 0) : -1); va.push(v.on ? v.vac : 0); } for (let i = 0; i < NA; i++) if (this.art[i].on) ab[this.art[i].rib] = this.art[i].type + 1;
      if (this.oact) for (let i = 0; i < NV; i++) { const v = this.old.v[i]; if (v.on) { vn[i] = v.note + (v.seq ? this.tr : 0); va[i] = v.gate ? 0.7 : 0.25; } }
      return { rms: this.rms, act: this.act + (this.oact ? this.old.act : 0), stress: clamp(this.stress, 0, 1), fires: this.fires, pops: this.pops, T: this.T, th: this.th, lq: this.lq, sp: this.spos, sn: Math.min(1, this.sen), ab, og: Array.from(this.oe), ping: this.ping, gr: this.gr, tx: Array.from(this.tx), ty: Array.from(this.ty), mon: Array.from(this.mon), mt: Array.from(this.mt), vn, va,
        sis: [this.e[61], this.e[62]], sb: this.sb, sc: this.sc, si: this.si, sstep: this.sstep, run: this.srun, bands: Array.from(this.vg), ph: Array.from(this.sdeg).map((d, i) => this.sgot[i] ? d : -100), on: Array.from(this.son) }; }
  }
  const api = { Flesh, CT };
  if (typeof module !== 'undefined') module.exports = api; else root.FleshEngine = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
// In a browser the engine runs here, in the audio thread, and takes the same messages the plugin does.
if (typeof registerProcessor !== 'undefined') registerProcessor('flesh', class extends AudioWorkletProcessor {
  constructor() { super(); const C = globalThis.FleshCore; this.C = C; this.p = C.pDefaults(); this.e = new globalThis.FleshEngine.Flesh(sampleRate, (Math.random() * 4294967295) >>> 0); C.DOTS0().forEach((d, b) => this.e.setDots(b, d)); this.n = 0;
    this.port.onmessage = ev => { const d = ev.data, e = this.e, p = this.p; if (d.type === 'set') { const i = C.PIDX[d.id]; if (i !== undefined) p[i] = d.v; } else if (d.type === 'all') { for (let i = 0; i < d.p.length && i < p.length; i++) p[i] = d.p[i]; }
      else if (d.type === 'on') e.noteOn(d.n, d.v, p, 0); else if (d.type === 'off') e.noteOff(d.n); else if (d.type === 'panic') e.hush(); else if (d.type === 'tr') e.transpose(d.n); else if (d.type === 'dots') e.setDots(d.bar, d.cells);
      else if (d.type === 'motion') { const a = []; for (const q of d.pts) a.push(q[0], q[1], q[2]); e.setMotion(d.tool, d.len, a); } else if (d.type === 'hold') e.setHold(d.tool, d.on); else if (d.type === 'seqNew') e.seqNew(); else if (d.type === 'seqMut') e.seqMutate(p); else if (d.type === 'rs') e.seqReset();
      else if (d.type === 'ribs') e.setRibs(d.mask, d.bx, d.by, d.quiet ? null : p); else if (d.type === 'slice') e.slice(d.i); }; }
  process(_, out) { const o = out[0], L = o[0], R = o[1] || o[0]; this.e.process(this.p, L, R, L.length); this.n += L.length; if (this.n >= 1024) { this.n = 0; const v = this.e.viz(); v.type = 'viz'; this.port.postMessage(v); } return true; } });
