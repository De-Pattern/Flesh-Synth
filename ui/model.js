// flesh model: the body on the screen. A rib cage in line, hollow tubes ringed like a mesh, with the spine behind it, red tendon wound
// round the middle ribs, and a few organs inside made of grains. It is not a picture of the sound: the four tools work it the way a
// hand works clay (pull stretches it where it is held and lets it spring back, twist winds it round the spine, press squashes it, cut
// breaks a rib at the ring or slices an organ), and the engine hears the same gestures.
(function (root) {
  const TAU = Math.PI * 2, INK = '230,228,223', RED = '#d8404a', HOT = '#ff5d6a', BG = '#0d0c11';
  const RA = [.50, .68, .82, .92, .99, 1.04, 1.06, 1.05, 1.0, .92, .78, .62], FL = [.97, .97, .97, .97, .97, .97, .95, .88, .8, .72, .5, .4], RY = i => 1.25 - i * 0.205, NU = 36;
  const ORG = [{ c: [-.16, .5, .12], r: [.2, .24, .18], n: 230 }, { c: [.42, .62, -.05], r: [.24, .46, .28], n: 300 }, { c: [-.48, .66, -.08], r: [.21, .42, .26], n: 260 }, { c: [.26, -.22, .1], r: [.34, .19, .24], n: 240 }];
  function ribPt(i, side, u) { const a = RA[i], b = a * .66, ph = u * FL[i] * Math.PI, y = RY(i) - (.18 + .035 * i) * Math.pow(u * FL[i], 1.25) - (i > 6 ? (.06 * (i - 6)) * u : 0); let x = side * a * Math.sin(ph); const z = -b * Math.cos(ph); if (i >= 7 && i < 10 && u > .85) x *= 1 - .25 * (u - .85) / .15; return [x, y, z]; }
  function Model(canvas) { const g = canvas.getContext('2d'); let s = 29; const rnd = () => { s ^= s << 13; s >>>= 0; s ^= s >>> 17; s ^= s << 5; s >>>= 0; return s / 4294967296; };
    let W = 706, H = 372, last = 0;
    const st = this.state = { tool: 0, tx: [0, 0, 0, 0], ty: [0, 0, 0, 0], hx: 0, hy: 0, down: 0, over: 0, T: 0, th: 0, stress: 0, rms: 0, gv: 0, vn: [], va: [], target: null, trail: [] };
    // 24 ribs: row * 2 + (right ? 1 : 0). brk: 0 whole, else where along it (0..1) it is broken; gap opens and closes over a moment
    const ribs = this.ribs = []; for (let i = 0; i < 24; i++) ribs.push({ row: i >> 1, side: i & 1 ? 1 : -1, brk: 0, gap: 0, flash: 0, load: 0, pts: new Float32Array((NU + 1) * 3), scr: new Float32Array((NU + 1) * 3) });
    for (const r of ribs) for (let k = 0; k <= NU; k++) { const p = ribPt(r.row, r.side, k / NU); r.pts[k * 3] = p[0]; r.pts[k * 3 + 1] = p[1]; r.pts[k * 3 + 2] = p[2]; }
    const orgs = this.orgs = ORG.map((o, i) => { const gr = []; for (let k = 0; k < o.n; k++) { const a = rnd() * TAU, b = Math.acos(2 * rnd() - 1), rr = Math.pow(rnd(), .45); gr.push({ h: [Math.sin(b) * Math.cos(a) * rr, Math.cos(b) * rr, Math.sin(b) * Math.sin(a) * rr], x: 0, y: 0, vx: 0, vy: 0, lit: rnd(), sz: 1 + rnd() * 1.3, free: 0 }); } return { i, o, gr, cut: 0, t: 0, scr: [0, 0, 0, 0], burst: 0 }; });
    const parts = []; let pull = [0, 0], pv = [0, 0], grab = [0, 0], grabbed = 0, move = 0, dripT = 2, lastHand = [0, 0];
    this.resize = () => { const r = canvas.getBoundingClientRect(), d = Math.min(2, window.devicePixelRatio || 1) * (root.FLESH_SCALE || 1); canvas.width = Math.max(2, Math.round(r.width * d)); canvas.height = Math.max(2, Math.round(r.height * d)); W = canvas.width; H = canvas.height; };
    this.hand = (x, y) => [(x * 0.5 + 0.5) * W, (0.5 - y * 0.5) * H];
    // the view, and what the tools have done to the shape
    let cyw = 1, syw = 0, cpt = 1, spt = 0, SC = 100, sy = 0, sx = 0, wx = 0, grow = 1, spread = 0;
    function proj(x, y, z, o, k3) { y *= 1 - .22 * sy; const wd = (1 + .14 * sy) * grow; x = x * wd + sx * .2 * y + (x > .02 ? spread : x < -.02 ? -spread : 0); z *= wd; const a = wx * 0.75 * (y - .2), ca = Math.cos(a), sa = Math.sin(a), x1 = x * ca + z * sa, z1 = -x * sa + z * ca;
      const x2 = x1 * cyw + z1 * syw, z2 = -x1 * syw + z1 * cyw, y2 = y * cpt - z2 * spt, z3 = y * spt + z2 * cpt, k = 1 / (1 - z3 * .13); let X = W * .5 + x2 * SC * k, Y = H * .5 - (y2 - .0) * SC * k;
      if (pv[0] || pv[1]) { const dx = X - grab[0], dy = Y - grab[1], w = Math.exp(-(dx * dx + dy * dy) / (SC * SC * .5)); X += pv[0] * w; Y += pv[1] * w; } o[k3] = X; o[k3 + 1] = Y; o[k3 + 2] = z3; }
    const tmp = new Float32Array(3), P3 = (p) => { proj(p[0], p[1], p[2], tmp, 0); return [tmp[0], tmp[1], tmp[2]]; };
    // nearest place on a rib to a point on the screen: for the cut tool's ring
    this.pick = (px, py) => { let best = null, bd = 16 * SC / 100; bd *= bd; for (let ri = 0; ri < 24; ri++) { const r = ribs[ri]; for (let k = 3; k <= NU - 1; k++) { if (r.scr[k * 3 + 2] < -.25) continue; const dx = r.scr[k * 3] - px, dy = r.scr[k * 3 + 1] - py, d = dx * dx + dy * dy; if (d < bd) { bd = d; best = { kind: 'rib', rib: ri, u: k / NU, x: r.scr[k * 3], y: r.scr[k * 3 + 1], broken: r.brk > 0 }; } } }
      if (best) { const r = ribs[best.rib]; if (r.brk > 0) { const k = Math.round(r.brk * NU); best.x = r.scr[k * 3]; best.y = r.scr[k * 3 + 1]; best.u = r.brk; } return best; }
      for (const o of orgs) { const dx = (px - o.scr[0]) / (o.scr[2] * 1.05), dy = (py - o.scr[1]) / (o.scr[3] * 1.05); if (dx * dx + dy * dy < 1) return { kind: 'org', org: o.i, x: o.scr[0], y: o.scr[1], broken: o.cut > 0 }; } return null; };
    this.breakRib = (ri, u) => { const r = ribs[ri]; if (r.brk > 0) return false; r.brk = Math.max(.12, Math.min(.92, u)); r.flash = 1; const k = Math.round(r.brk * NU), x = r.scr[k * 3], y = r.scr[k * 3 + 1]; for (let q = 0; q < 26; q++) parts.push({ x, y, vx: (rnd() - .5) * 190, vy: -rnd() * 130 - 10, life: .5 + rnd() * .9, age: 0, k: q % 3 === 0 ? 3 : 0, r: .7 + rnd() * 1.3, a: rnd() * TAU, w: (rnd() - .5) * 14 }); return true; };
    this.mendRib = ri => { const r = ribs[ri]; if (!r.brk) return false; r.brk = 0; r.flash = .6; return true; };
    this.sliceOrg = i => { const o = orgs[i]; if (o.cut) return false; o.cut = 1; o.burst = 1; for (const q of o.gr) { const a = rnd() * TAU, sp = 60 + rnd() * 260; q.vx = Math.cos(a) * sp; q.vy = Math.sin(a) * sp - 80; q.free = 1; } return true; };
    this.mendOrg = i => { const o = orgs[i]; if (!o.cut) return false; o.cut = 0; return true; };
    this.fire = () => { const b = ribs.filter(r => r.brk > 0); if (b.length) { const r = b[Math.floor(rnd() * b.length)]; r.flash = 1; const k = Math.round(r.brk * NU); for (let q = 0; q < 5; q++) parts.push({ x: r.scr[k * 3], y: r.scr[k * 3 + 1], vx: (rnd() - .5) * 90, vy: -rnd() * 60, life: .3 + rnd() * .5, age: 0, k: 0, r: .6 + rnd(), a: 0, w: 0 }); } };
    this.pop = () => { for (const o of orgs) if (o.cut) { o.burst = .6; for (let k = 0; k < o.gr.length; k += 3) { const q = o.gr[k]; q.vx += (rnd() - .5) * 160; q.vy -= rnd() * 120; } } };
    this.masks = () => ({ ribs: ribs.map(r => r.brk > 0 ? 1 : 0), ribU: ribs.map(r => +r.brk.toFixed(3)), orgs: orgs.map(o => o.cut ? 1 : 0) });
    this.setMasks = (m) => { if (!m) m = {}; ribs.forEach((r, i) => { r.brk = m.ribs && m.ribs[i] ? (m.ribU && m.ribU[i] > 0 ? m.ribU[i] : .5) : 0; r.gap = r.brk ? 1 : 0; }); orgs.forEach((o, i) => { o.cut = m.orgs && m.orgs[i] ? 1 : 0; for (const q of o.gr) q.free = 1; }); };
    this.grabAt = (px, py) => { grab = [px, py]; grabbed = 1; };
    this.draw = t => { const dt = Math.min(0.05, Math.max(0.001, t - last)); last = t; SC = Math.min(140 * W / 706, 0.305 * H); const sc = SC / 104, tool = st.tool, hp = this.hand(st.hx, st.hy);
      // the tools' positions become shape
      sy += (st.ty[2] - sy) * Math.min(1, dt * 14); sx += (st.tx[2] - sx) * Math.min(1, dt * 14); wx += (st.tx[1] - wx) * Math.min(1, dt * 14); grow = 1 + .1 * st.T + .025 * st.th + .25 * Math.min(.2, st.rms); spread += (.1 * Math.abs(st.tx[0]) - spread) * Math.min(1, dt * 10);
      const yaw = .3 + .1 * Math.sin(t * .23), pit = .13 + st.ty[1] * .3; cyw = Math.cos(yaw); syw = Math.sin(yaw); cpt = Math.cos(pit); spt = Math.sin(pit);
      // pull: the cage is held at one place and stretched from there; let go, it springs back and rings
      const want = st.down && tool === 0 && grabbed ? [Math.max(-110 * sc, Math.min(110 * sc, hp[0] - grab[0])), Math.max(-110 * sc, Math.min(110 * sc, hp[1] - grab[1]))] : [0, 0]; if (!st.down) grabbed = 0;
      for (let k = 0; k < 2; k++) { pull[k] += ((want[k] - pv[k]) * (st.down ? 260 : 160) - pull[k] * (st.down ? 26 : 7)) * dt; pv[k] += pull[k] * dt; if (Math.abs(pv[k]) < .02 && Math.abs(pull[k]) < .02 && !want[k]) pv[k] = 0; }
      move += (Math.hypot(hp[0] - lastHand[0], hp[1] - lastHand[1]) / sc * (st.down ? 1 : 0) - move) * .2; lastHand = hp;
      g.setTransform(1, 0, 0, 1, 0, 0); g.fillStyle = BG; g.fillRect(0, 0, W, H); g.lineCap = 'round'; g.lineJoin = 'round';
      { const p = P3([0, -1.25, 0]); g.fillStyle = 'rgba(0,0,0,.45)'; g.beginPath(); g.ellipse(p[0], p[1] + 8 * sc, 150 * sc, 13 * sc, 0, 0, TAU); g.fill(); }
      // which ribs are loaded: each sounding note sits on a pair of ribs by its pitch class
      for (const r of ribs) r.load *= Math.exp(-dt * 6); for (let i = 0; i < st.vn.length; i++) if (st.vn[i] >= 0 && st.va[i] > .01) { const row = 11 - (((st.vn[i] % 12) + 12) % 12), a = Math.min(1, st.va[i] * 1.6); ribs[row * 2].load = Math.max(ribs[row * 2].load, a); ribs[row * 2 + 1].load = Math.max(ribs[row * 2 + 1].load, a); }
      for (const r of ribs) { r.gap += ((r.brk > 0 ? 1 : 0) - r.gap) * Math.min(1, dt * 9); r.flash = Math.max(0, r.flash - dt * 3.5); const kb = Math.round((r.brk || .5) * NU);
        for (let k = 0; k <= NU; k++) { let x = r.pts[k * 3], y = r.pts[k * 3 + 1], z = r.pts[k * 3 + 2]; if (r.gap > .01 && k > kb) { const d = (k - kb) / NU; y -= r.gap * (.05 + .22 * d); x *= 1 + r.gap * .05 * d; } if (r.load > .02) y += Math.sin(k * .9 + t * 46 + r.row) * .012 * r.load * Math.sin(Math.PI * k / NU); proj(x, y, z, r.scr, k * 3); } }
      // back to front: the spine and the far halves of the ribs, the organs, then the near halves
      const tube = (ax, ay, bx, by, w, al, col) => { const dx = bx - ax, dy = by - ay, L = Math.hypot(dx, dy) || 1, nx = -dy / L * w, ny = dx / L * w; g.strokeStyle = col || 'rgba(' + INK + ',' + al.toFixed(3) + ')'; g.beginPath(); g.moveTo(ax + nx, ay + ny); g.lineTo(bx + nx, by + ny); g.moveTo(ax - nx, ay - ny); g.lineTo(bx - nx, by - ny); g.stroke(); return [nx, ny]; };
      g.lineWidth = Math.max(.7, .85 * sc);
      for (let v = 0; v < 18; v++) { const y0 = 1.55 - (v - .34) * .143, y1 = 1.55 - (v + .34) * .143, z = -.62 - .07 * Math.sin((v - 2) * .35), a = P3([0, y0, z]), b = P3([0, y1, z]), w = 6.4 * sc; const n = tube(a[0], a[1], b[0], b[1], w, .34); { const m0 = (a[1] + b[1]) * .5, mx = (a[0] + b[0]) * .5; g.beginPath(); g.moveTo(mx - w, m0); g.lineTo(mx - w * 2.1, m0 + 2 * sc); g.moveTo(mx + w, m0); g.lineTo(mx + w * 2.1, m0 + 2 * sc); g.stroke(); } g.beginPath(); g.moveTo(a[0] + n[0], a[1] + n[1]); g.lineTo(a[0] - n[0], a[1] - n[1]); g.moveTo(b[0] + n[0], b[1] + n[1]); g.lineTo(b[0] - n[0], b[1] - n[1]); g.stroke(); }
      const ribPass = front => { for (const r of ribs) { const kb = Math.round(r.brk * NU), w = (2.9 - r.row * .05) * sc, red = Math.max(r.load, r.flash);
          for (let k = 0; k < NU; k++) { const z = (r.scr[k * 3 + 2] + r.scr[k * 3 + 5]) * .5; if ((z >= 0) !== front) continue; if (r.gap > .3 && k === kb) continue; const ax = r.scr[k * 3], ay = r.scr[k * 3 + 1], bx = r.scr[k * 3 + 3], by = r.scr[k * 3 + 4], al = front ? .5 + .45 * Math.max(0, Math.min(1, z / .8)) : .1 + .2 * Math.max(0, Math.min(1, (z + .9) / .9));
            const n = tube(ax, ay, bx, by, w, al, red > .05 ? (r.flash > .3 ? '#ffffff' : 'rgba(' + Math.round(230 + 25 * red) + ',' + Math.round(228 - 135 * red) + ',' + Math.round(223 - 120 * red) + ',' + Math.min(1, al + .3 * red).toFixed(3) + ')') : null);
            if (front && k % 3 === 0) { g.beginPath(); g.moveTo(ax + n[0], ay + n[1]); g.lineTo(ax - n[0], ay - n[1]); g.stroke(); }
            // tendon: a red strand wound round the middle ribs, drawn where it passes in front
            if (front && r.row > 1 && r.row < 9) { const th = k * 1.35 + r.row * 2 + r.side + t * (.3 + 2 * Math.abs(wx)), th2 = th + 1.35; if (Math.cos(th) > 0) { const a1 = Math.sin(th) * 1.75, a2 = Math.sin(th2) * 1.75; g.strokeStyle = red > .3 ? HOT : RED; g.lineWidth = Math.max(.8, 1.05 * sc); g.beginPath(); g.moveTo(ax + n[0] * a1, ay + n[1] * a1); g.lineTo(bx + n[0] * a2, by + n[1] * a2); g.stroke(); g.lineWidth = Math.max(.7, .85 * sc); } } }
          if (r.gap > .3 && (r.scr[kb * 3 + 2] >= 0) === front) { for (const k of [kb, kb + 1]) { const x = r.scr[k * 3], y = r.scr[k * 3 + 1]; g.strokeStyle = 'rgba(' + INK + ',.9)'; g.beginPath(); for (let q = 0; q < 3; q++) { const a = k * 2 + q * 2.1 + r.row; g.moveTo(x, y); g.lineTo(x + Math.cos(a) * 4.5 * sc, y + Math.sin(a) * 4.5 * sc); } g.stroke(); } } } };
      ribPass(false);
      // organs: clouds of grains. The heart beats with the throb; a cut one spills and hangs loose until it is mended
      for (const o of orgs) { const c = P3(o.o.c), k = 1 + (o.i === 0 ? .1 * st.th + .5 * Math.min(.2, st.rms) : .04 * st.th) + .2 * st.gv * (o.cut ? 1 : 0), rx = o.o.r[0] * SC * k * .95, ry = o.o.r[1] * SC * k * .95; o.scr[0] = c[0]; o.scr[1] = c[1]; o.scr[2] = rx; o.scr[3] = ry; o.burst = Math.max(0, o.burst - dt * 1.5); o.t += dt;
        for (const q of o.gr) { const hxp = c[0] + q.h[0] * rx, hyp = c[1] + q.h[1] * ry; if (o.cut) { const fx = c[0] + q.h[0] * rx * 2.1 + Math.sin(o.t * .9 + q.lit * 40) * 6 * sc, fy = c[1] + ry * .9 + Math.abs(q.h[1]) * ry * 1.3 + q.lit * 26 * sc; q.vx += ((fx - q.x) * 6 - q.vx * 3) * dt; q.vy += ((fy - q.y) * 6 - q.vy * 3 + 60) * dt; q.x += q.vx * dt; q.y += q.vy * dt; }
          else if (q.free) { q.vx += ((hxp - q.x) * 40 - q.vx * 9) * dt; q.vy += ((hyp - q.y) * 40 - q.vy * 9) * dt; q.x += q.vx * dt; q.y += q.vy * dt; if (Math.abs(hxp - q.x) + Math.abs(hyp - q.y) < 1) q.free = 0; } else { q.x = hxp + Math.sin(t * 3 + q.lit * 50) * .6 * sc * (1 + 6 * st.gv); q.y = hyp; }
          const a = (.3 + .6 * q.lit) * (o.cut ? .8 : 1), z = q.sz * sc; g.globalAlpha = a; g.fillStyle = o.burst > .2 ? '#ffffff' : q.lit < .25 ? '#f4b9bd' : o.cut ? '#b8434e' : '#d9767f'; g.fillRect(q.x - z * .5, q.y - z * .5, z, z); } } g.globalAlpha = 1;
      // the sternum, then the near halves
      { let p = P3([0, RY(0) - .2, RA[0] * .66 * .93]); for (let k = 1; k <= 10; k++) { const q = P3([0, RY(0) - .2 - k * .11, .33 + .38 * Math.sin(Math.min(1, k / 9) * 1.6)]); const n = tube(p[0], p[1], q[0], q[1], (k < 3 ? 7 : k < 8 ? 5.4 : 3.2) * sc, .9); if (k % 2) { g.beginPath(); g.moveTo(q[0] + n[0], q[1] + n[1]); g.lineTo(q[0] - n[0], q[1] - n[1]); g.stroke(); } p = q; } }
      ribPass(true);
      // now and then, when it is being moved, a drop lets go of a tendon
      dripT -= dt * (.25 + Math.min(4, move * .25) + 2 * st.stress); if (dripT <= 0) { dripT = 1.5 + rnd() * 3; const r = ribs[4 + Math.floor(rnd() * 12)], k = 8 + Math.floor(rnd() * (NU - 12)); if (r.scr[k * 3 + 2] > 0) parts.push({ x: r.scr[k * 3], y: r.scr[k * 3 + 1] + 3 * sc, vx: 0, vy: 4, life: 1.6, age: 0, k: 2, r: 1.5, a: 0, w: 0 }); }
      for (let i = parts.length - 1; i >= 0; i--) { const p = parts[i]; p.age += dt; if (p.age >= p.life || p.y > H + 10) { parts.splice(i, 1); continue; } const f = 1 - p.age / p.life; if (p.k === 2) p.vy += (p.age < .5 ? 6 : 480) * dt; else { p.vx *= .97; p.vy += 300 * dt; } p.x += p.vx * dt * sc; p.y += p.vy * dt * sc; p.a += p.w * dt;
        if (p.k === 3) { g.strokeStyle = 'rgba(' + INK + ',' + (.9 * f).toFixed(2) + ')'; g.lineWidth = Math.max(.7, .85 * sc); g.beginPath(); g.ellipse(p.x, p.y, 3.2 * sc, 1.4 * sc, p.a, 0, TAU); g.stroke(); }
        else if (p.k === 2) { g.fillStyle = RED; g.globalAlpha = Math.min(1, f * 1.6); g.beginPath(); g.ellipse(p.x, p.y, p.r * sc * .75, p.r * sc * (1 + Math.min(1.8, Math.abs(p.vy) / 150)), 0, 0, TAU); g.fill(); g.globalAlpha = 1; }
        else { g.fillStyle = 'rgb(' + INK + ')'; g.globalAlpha = .8 * f; g.fillRect(p.x, p.y, p.r * sc, p.r * sc); g.globalAlpha = 1; } }
      // the blade's path while it is being drawn through
      if (st.trail.length > 1) { g.strokeStyle = 'rgba(255,93,106,.8)'; g.lineWidth = Math.max(1, 1.2 * sc); g.beginPath(); st.trail.forEach((p, i) => i ? g.lineTo(p[0], p[1]) : g.moveTo(p[0], p[1])); g.stroke(); }
      // the tool in the hand
      if (st.over || st.down) { g.lineWidth = Math.max(1, 1.2 * sc); const x = hp[0], y = hp[1];
        if (tool === 3) { const tg = st.target; if (tg) { const col = tg.broken ? HOT : 'rgb(' + INK + ')', R = (tg.kind === 'org' ? 15 : 11) * sc; g.strokeStyle = col; g.beginPath(); g.arc(tg.x, tg.y, R, 0, TAU); g.stroke(); g.beginPath(); for (const a of [0, 1.571, 3.142, 4.712]) { g.moveTo(tg.x + Math.cos(a) * R * .62, tg.y + Math.sin(a) * R * .62); g.lineTo(tg.x + Math.cos(a) * R * 1.5, tg.y + Math.sin(a) * R * 1.5); } g.stroke(); if (tg.broken) { g.beginPath(); g.arc(tg.x, tg.y, R * .3, 0, TAU); g.stroke(); } }
          g.strokeStyle = 'rgba(' + INK + ',.9)'; g.beginPath(); g.moveTo(x - 7 * sc, y + 7 * sc); g.lineTo(x + 7 * sc, y - 7 * sc); g.stroke(); g.fillStyle = HOT; g.beginPath(); g.arc(x + 7 * sc, y - 7 * sc, 1.8 * sc, 0, TAU); g.fill(); }
        else { g.strokeStyle = 'rgba(' + INK + ',.9)'; g.beginPath(); g.arc(x, y, (st.down ? 7 : 10) * sc, 0, TAU); g.stroke(); g.fillStyle = HOT; g.beginPath(); g.arc(x, y, 2.4 * sc, 0, TAU); g.fill();
          if (tool === 0 && st.down && grabbed) { g.strokeStyle = 'rgba(216,64,74,.8)'; g.setLineDash([3 * sc, 4 * sc]); g.beginPath(); g.moveTo(grab[0], grab[1]); g.lineTo(x, y); g.stroke(); g.setLineDash([]); g.beginPath(); g.arc(grab[0], grab[1], 3 * sc, 0, TAU); g.stroke(); }
          if (tool === 1) { g.beginPath(); g.arc(x, y, 16 * sc, -.9 + wx * 2, .9 + wx * 2); g.stroke(); g.beginPath(); g.arc(x, y, 16 * sc, 2.24 + wx * 2, 4.04 + wx * 2); g.stroke(); }
          if (tool === 2) { g.beginPath(); for (const q of [-1, 1]) { g.moveTo(x - 5 * sc, y + q * 19 * sc); g.lineTo(x, y + q * 14 * sc); g.lineTo(x + 5 * sc, y + q * 19 * sc); } g.stroke(); } } } };
  }
  root.FleshModel = Model;
})(typeof globalThis !== 'undefined' ? globalThis : this);
