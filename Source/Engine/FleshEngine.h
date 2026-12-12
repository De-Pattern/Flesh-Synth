// flesh engine, 0.2. A voice is two oscillators working on each other, heard three ways at once and blended by one control: as a
// complex pair (one bends the other's phase, then the result is folded), as a formant (each cycle of the first lets out one shaped pulse
// whose length is the formant), and as a plain rich wave with a sub-octave and breath. Each voice then passes a lowpass gate that opens and
// closes like a lamp and a cell. The sum goes through three linked filters, a tuned cavity with a twelve-stage swell, three thin layers
// (wet, crystal, skin) and a limiter that squashes. The twelve pairs of ribs are a row of tuned resonators that twist strums across.
// A liquid pulses down the cage; where it crosses a broken rib whose break has been pulled open it bows (pulled up) or rolls like a mallet
// (pulled down). A sliced organ lets out a sub-bass locked to the lead voice and bent through zero by the voices themselves.
// The Sinew tissue is the strung voice of 0.1, its engine kept whole in Old/.
// This file is ui/engine.js line for line: the same numbers in the same order, the same random draws in the same order, so the plugin
// and the page make the same sound. tools/engine_check compares the two.
#pragma once
#include "FleshParams.h"
#include "Old/FleshEngine1.h"
#include <algorithm>
#include <cmath>
#include <cstdint>
#include <cstring>
#include <vector>

namespace flesh {
constexpr double TAU = 6.283185307179586;
constexpr double PI = 3.141592653589793;
enum { NV = 8, CT = 32, NB = 48, NQ = 12, NC = 10, NT = 4, NR = 24, NO = 4, NA = 6, NH = 12, OBN = 4096, CB = 262144, CM = CB - 1, QN = 48, MP = 1024, MATN = NB + 32 };
static const double HARM[12] = { 1, 2, 3, 4, 5, 6, 8, 9, 10, 12, 15, 16 };
static const int ODIV[4] = { 2, 4, 3, 8 };
static const int IV[5] = { -12, -5, 0, 7, 12 };
inline double clamp(double v, double a, double b) { return v < a ? a : v > b ? b : v; }
inline int clampi(int v, int a, int b) { return v < a ? a : v > b ? b : v; }
inline double jsround(double x) { return std::floor(x + 0.5); }   // Math.round
inline double tanhx(double x) { if (x > 4) return 1; if (x < -4) return -1; const double e = std::exp(2 * x); return (e - 1) / (e + 1); }
struct Rng { uint32_t s = 1; void seed(uint32_t v) { s = v ? v : 1u; } double next() { s ^= s << 13; s ^= s >> 17; s ^= s << 5; return (double) (s >> 8) / 16777216.0; } };
struct Svf { double a = 0, b = 0, g = 0, k = 1, a1 = 0, a2 = 0, a3 = 0, bp = 0, lp = 0, hp = 0;
    void set(double f, double q, double sr) { g = std::tan(PI * clamp(f, 10, sr * 0.45) / sr); k = 1 / q; a1 = 1 / (1 + g * (g + k)); a2 = g * a1; a3 = g * a2; }
    void setG(double gg) { a1 = 1 / (1 + gg * (gg + k)); a2 = gg * a1; a3 = gg * a2; }
    double run(double x) { const double v3 = x - b, v1 = a1 * a + a2 * v3, v2 = b + a2 * a + a3 * v3; a = 2 * v1 - a; b = 2 * v2 - b; bp = v1; lp = v2; hp = x - k * v1 - v2; return v1; } };
struct Voice { int on = 0, gate = 0, note = 60; double vel = 0, age = 0, f = 220, pa = 0, pb = 0, ps = 0, fbb = 0, env = 0; int st = 0; double vac = 0; Svf lpg; double pan = 0, drift = 0; int seq = 0; double ia = 0, ib = 0, fr = 1, idx = 0, fd = 1, amp = 0, nz = 0; };
struct Cluster { int bt[NQ] {}; double ba[NQ] {}; int bn = 0, bi = 0, bc = 0; double r1[3] {}, r2[3] {}, rc[3] {}, rr[3] {}, rg[3] {}, pan = 0; int live = 0; };
// one bowing or one roll at a broken rib, while the liquid is in the break
struct Art { int on = 0, type = 0, rib = 0, t = 0, len = 1; double dep = 0, pan = 0, ph = 0, inc = 0; int hc = 0, hi = 1, alt = 0; double r1 = 0, r2 = 0, r3 = 0, r4 = 0, c1 = 0, q1 = 0, g1 = 0, c2 = 0, q2 = 0, g2 = 0; Svf sv, ss; double lfo = 0, lr = 0, nz = 0; };

// what the window draws from
struct Viz { double rms = 0; int act = 0; double stress = 0; int fires = 0, pops = 0; double T = 0, th = 0, lq = 0, sp = 6, sn = 0, og[NO] {}; int ab[NR] {}; double ping = 0, gr = 0, tx[NT] {}, ty[NT] {}; int mon[NT] {}; double mt[NT] {}; int vn[NV] {}; double va[NV] {}, sis[2] {}; int sb = 0; double sc = 0; int si = -1, sstep = 0, run = 0; float bands[NB] {}; int ph[256] {}; unsigned char on[256] {}; };

class Flesh {
public:
    Flesh() { prepare(48000, 0x9E3779B9u); }
    void prepare(double sampleRate, uint32_t seed) { sr = sampleRate; rng.seed(seed ? seed : 0x9E3779B9u); for (auto& o : v) { o = Voice(); } ct = 0; tr = 0;
        for (int i = 0; i < NT; ++i) { tx[i] = ty[i] = mlen[i] = mt[i] = 0; mn[i] = mon[i] = mh[i] = 0; mpts[i].assign(MP * 3, 0.0); }
        thp = th = T = pT = pTw = pPr = stress = 0; fires = pops = 0; lastF = 220; rms = 0; act = 0;
        std::memset(ribs, 0, sizeof(ribs)); std::memset(rbx, 0, sizeof(rbx)); std::memset(rby, 0, sizeof(rby)); nrib = 0; for (auto& c : cl) { c = Cluster(); } cn = 0; nl = 0; pf = 0;
        lq = 0; for (auto& a : art) { a = Art(); } an = 0; na = 0;
        std::memset(s1, 0, sizeof(s1)); std::memset(s2, 0, sizeof(s2)); std::memset(scf, 0, sizeof(scf)); std::memset(sqf, 0, sizeof(sqf)); std::memset(sgf, 0, sizeof(sgf)); std::memset(sw, 0, sizeof(sw)); std::memset(spk, 0, sizeof(spk)); spos = 6; sen = 0; sex = 0;
        std::memset(oe, 0, sizeof(oe)); std::memset(oat, 0, sizeof(oat)); std::memset(od, 0, sizeof(od)); oa = 0; lead = 0; lp = 0; lc = 0;
        for (auto& f : sf) { f = Svf(); } std::memset(sg, 0, sizeof(sg)); sc1[0] = sc1[1] = 0;
        for (auto& f : fm) { f = Svf(); } for (auto& b : apb) { b.assign(1024, 0.0); } api = 0; for (auto& b : tb) { b.assign(2048, 0.0); } tl[0] = tl[1] = fl[0] = fl[1] = fs[0] = fs[1] = 0;
        std::memset(pz, 0, sizeof(pz)); pfb[0] = pfb[1] = pfl[0] = pfl[1] = 0; pph = prn = prt = prc = ping = 0; pa[0] = pa[1] = 0;
        for (int i = 0; i < NB; ++i) { vb[i] = Svf(); ve[i] = vg[i] = vd[i] = 0; } for (int i = 0; i < NB; ++i) { vph[i] = rng.next() * TAU; } vt = 0; ci = 0; vm = 0; vlev = 0; vx = 0; vn = 1; vo = 0.13; vpl = vpr = 0; vbl = vbr = 1; for (int b = 0; b < NB; ++b) { va[b] = 0; vb[b].set(90 * std::pow(100, (double) b / (NB - 1)), 7, sr); }
        // three materials, each the spectrum of a struck body: bone (a bar's few broad modes, dull above), gut (a throat's formants), glass (many thin ringing modes, no bottom)
        { static const double MF[3][12] = { { 240, 662, 1296, 2143 }, { 700, 1220, 2600, 3400 }, { 520, 827, 1113, 1378, 1643, 1898, 2158, 2740, 3328, 4212, 5356, 7020 } }, MA[3][12] = { { 1, 0.8, 0.55, 0.35 }, { 1, 0.7, 0.45, 0.2 }, { 0.7, 0.8, 0.9, 1, 0.9, 1, 0.8, 0.9, 0.7, 0.8, 0.6, 0.6 } }, MS[3] = { 0.24, 0.14, 0.085 }, MFL[3] = { 0.05, 0.04, 0.03 }; static const int MN[3] = { 4, 4, 12 };
            for (int k = 0; k < 3; ++k) { double sq = 0; for (int i = 0; i < MATN; ++i) { const double f = 90 * std::pow(100, (double) (i - 16) / (NB - 1)); double g = MFL[k]; for (int j = 0; j < MN[k]; ++j) { const double d = std::log(f / MF[k][j]) / 0.6931471805599453 / MS[k]; g += MA[k][j] * std::exp(-0.5 * d * d); }
                    g *= k == 0 ? 1 / (1 + (f / 2500) * (f / 2500)) : k == 1 ? 1 / (1 + (f / 4500) * (f / 4500)) : f / (f + 300); mat[k][i] = g; if (i >= 16 && i < 16 + NB) sq += g * g; }
                const double nm = 1 / std::sqrt(sq / NB); for (int i = 0; i < MATN; ++i) mat[k][i] *= nm; } }
        for (auto& b : cb) { b.assign(CB, 0.0); } cw = 0; cph = 0; cbp[0] = cbp[1] = Svf(); ch[0] = ch[1] = 0; chc = 0; cll[0] = cll[1] = 0; cwob = 0; for (auto& b : kb) { b.assign(4096, 0.0); } kw = 0; kl[0] = kl[1] = 0;
        qe = qg = qs = gr = 0;
        std::memset(dots, 0, sizeof(dots)); std::memset(dn, 0, sizeof(dn)); sb = 0; sc = 0; sp = 0; srun = 0; hostBpm = 0; hostOn = 0; std::memset(sdeg, 0, sizeof(sdeg)); std::memset(son, 0, sizeof(son)); std::memset(svel, 0, sizeof(svel)); std::memset(srat, 0, sizeof(srat));
        std::memset(smic, 0, sizeof(smic)); std::memset(sgot, 0, sizeof(sgot)); slast = 0; srng.seed((seed ? seed : 1u) ^ 0x85EBCA6Bu); qc = 0; snote = -1; si = -1; sstep = 0;
        // the strung voice of 0.1, for the Sinew tissue: its engine whole, set as the sound it was liked at, its effects off
        { uint32_t s1x = (seed ? seed : 1u) ^ 0x51ED270Bu; if (! s1x) s1x = 1; old.prepare(sr, s1x); namespace K1 = flesh1::K; for (int i = 0; i < flesh1::kNumParams; ++i) op[i] = flesh1::paramDefs()[i].def; ob[0].assign(OBN, 0.0); ob[1].assign(OBN, 0.0); oact = 0;
          op[K1::tissue] = 5; op[K1::volume] = 0.65; op[K1::cav_amount] = 0; op[K1::cav_ring] = 0.5; op[K1::cav_membrane] = 0.5; op[K1::cav_tube] = 0; op[K1::cav_air] = 0.52; op[K1::cav_dampen] = 0.74; op[K1::cav_spread] = 0.54; op[K1::cav_mode] = 1; op[K1::sw_on] = 0;
          op[K1::bone_brittle] = 0.49; op[K1::bone_rebound] = 0.28; op[K1::bone_splinter] = 0.57; op[K1::ves_pressure] = 0.4; op[K1::ves_viscous] = 0; op[K1::ves_pulp] = 0.4; }
        std::memset(e, 0, sizeof(e)); const int d0[4] = { 0, 64, 128, 192 }; setDots(0, d0, 4); }

    // ---- notes
    int alloc() { int b = 0; double bs = 1e9; for (int i = 0; i < NV; ++i) { const Voice& o = v[i]; if (! o.on) return i; const double s = (o.gate ? 2 : 0) + o.vac - o.age * 1e-7; if (s < bs) { bs = s; b = i; } } return b; }
    void noteOn(int n, double vel, const double* p, int seq = 0) { if ((int) jsround(p[K::tissue]) == 1) { old.noteOn(n, vel, op, seq); oact = 1; lastF = 440 * std::pow(2, (n + (seq ? tr : 0) - 69) / 12.0); return; } int vi = -1; for (int i = 0; i < NV; ++i) if (v[i].on && v[i].note == n && v[i].gate) vi = i; if (vi < 0) vi = alloc(); Voice& o = v[vi];
        if (! o.on) { o.env = 0; o.vac = 0; o.lpg.a = 0; o.lpg.b = 0; o.pa = 0; o.pb = 0; o.ps = 0; o.fbb = 0; }
        o.on = 1; o.gate = 1; o.st = 0; o.note = n; o.vel = vel; o.age = 0; o.seq = seq ? 1 : 0; o.pan = std::fmod(vi * 0.381966, 1.0) - 0.5; o.drift = rng.next() * 2 - 1; setVoice(o, p); lastF = o.f;
        lead = vi; }
    void noteOff(int n) { for (auto& o : v) if (o.on && o.note == n) { o.gate = 0; o.st = 2; } if (oact) old.noteOff(n); }
    void panic() { for (auto& o : v) { o.on = 0; o.gate = 0; } old.panic(); qc = 0; snote = -1; }
    void transpose(int s) { tr = s; old.transpose(s); }
    // everything after the voices, emptied: called if a sample ever comes out broken, so the breakage cannot stay in a filter or a delay
    void hush() { panic(); flush(); }
    void flush() { old.flush(); for (int i = 0; i < 6; ++i) { fm[i].a = 0; fm[i].b = 0; sf[i].a = 0; sf[i].b = 0; } for (auto& b : apb) std::fill(b.begin(), b.end(), 0.0);
        for (int c = 0; c < 2; ++c) { std::fill(tb[c].begin(), tb[c].end(), 0.0); tl[c] = 0; fl[c] = 0; fs[c] = 0; for (auto& z : pz[c]) z = 0; pfb[c] = 0; pfl[c] = 0; std::fill(cb[c].begin(), cb[c].end(), 0.0); cbp[c].a = 0; cbp[c].b = 0; ch[c] = 0; cll[c] = 0; std::fill(kb[c].begin(), kb[c].end(), 0.0); kl[c] = 0; sc1[c] = 0; }
        for (int b = 0; b < NB; ++b) { vb[b].a = 0; vb[b].b = 0; va[b] = 0; ve[b] = 0; } vm = 0; vlev = 0; for (auto& c : cl) { c.live = 0; for (int k = 0; k < 3; ++k) { c.r1[k] = 0; c.r2[k] = 0; } } for (auto& a : art) a.on = 0; na = 0; std::memset(s1, 0, sizeof(s1)); std::memset(s2, 0, sizeof(s2)); std::memset(spk, 0, sizeof(spk)); sen = 0; std::memset(oe, 0, sizeof(oe)); oa = 0; qe = 0; qg = 0; qs = 0; rms = 0; }

    // a rib breaks: one impact made of a quick run of impulses, the gaps closing as it rebounds, too fast to hear as a rhythm, each
    // setting three splinters ringing. It sounds once, when the rib is broken, and never again.
    void crack(int rib, double force, const double* p) { Cluster& c = cl[cn]; cn = (cn + 1) % NC; const int row = rib >> 1, side = rib & 1 ? 1 : -1; const double br = clamp(0.45 + 0.4 * p[K::bone_mallet], 0, 1), reb = 0.6;
        force = clamp(force, 0, 1.3); int n = 4 + (int) std::floor(rng.next() * 3.5); if (n > NQ) n = NQ;
        const double t0 = sr * (0.0005 + 0.009 * (1 - br) * (0.4 + 0.6 * reb)) * (0.7 + 0.6 * rng.next()), r = 0.9 - 0.5 * reb; double t = 0, gap = t0;
        for (int k = 0; k < n; ++k) { c.bt[k] = (int) std::floor(t); c.ba[k] = force * std::pow(0.86, k) * (0.6 + 0.8 * rng.next()) * (k % 2 ? -1 : 1); t += gap * (rng.next() < 0.2 ? 1.9 : 1) + 1; gap *= r; if (gap < 24) gap = 24 + rng.next() * 30; }
        c.bn = n; c.bi = 0; c.bc = 0; c.live = 1; c.pan = side * (0.25 + 0.04 * row);
        const double f0 = (1100 + 190 * (11 - row)) * std::pow(2, (br - 0.5) * 2.2), tau = 0.004 + 0.03 * (1 - br) * (1 - br); double rat[3]; rat[0] = 1; rat[1] = 2.32 + 0.2 * rng.next(); rat[2] = 3.86 + 0.5 * rng.next();
        for (int i = 0; i < 3; ++i) { const double w = TAU * clamp(f0 * rat[i], 80, sr * 0.42) / sr, rq = std::exp(-1 / (tau * (1 - 0.25 * i) * sr)); c.rc[i] = 2 * rq * std::cos(w); c.rr[i] = rq * rq; c.rg[i] = std::sin(w); }
        fires++; }
    // which ribs are broken, and how far and which way each break has been pulled open (bx, by: -1..1). A rib newly broken cracks once.
    void setRibs(const int* mask, const double* bx, const double* by, const double* p) { int n = 0; for (int i = 0; i < NR; ++i) { const int on = mask[i] ? 1 : 0; if (on && ! ribs[i] && p) crack(i, 1, p); ribs[i] = on; rbx[i] = on && bx ? clamp(bx[i], -1, 1) : 0; rby[i] = on && by ? clamp(by[i], -1, 1) : 0; n += on; } nrib = n; }
    // the liquid reaches a broken rib. Pulled up, the break is bowed: low, slow, scraping more the further it is open. Pulled down, it is
    // struck in a roll on the note, faster the further it is open. Sideways moves it down or up by a fifth or an octave.
    void liquid(int i, double period, const double* p) { const double by = rby[i], dep = std::fabs(by); if (dep < 0.06) return; Art& a = art[an]; an = (an + 1) % NA; const int row = i >> 1;
        double f = lastF * (row < 4 ? 2 : row < 8 ? 1 : 0.5) * std::pow(2, IV[clampi((int) jsround((rbx[i] + 1) * 2), 0, 4)] / 12.0);
        a.on = 1; a.rib = i; a.t = 0; a.len = (int) std::floor(sr * clamp(period * 0.5, 0.25, 1.6)); a.dep = dep; a.pan = (i & 1 ? 1 : -1) * (0.2 + 0.03 * row); a.r1 = 0; a.r2 = 0; a.r3 = 0; a.r4 = 0; a.nz = 0; a.lfo = 0; a.ph = 0;
        if (by < 0) { a.type = 0; while (f > 3200) f *= 0.5; const double hard = p[K::bone_mallet], tau = 0.32 - 0.2 * hard, w = TAU * f / sr, rq = std::exp(-1 / (tau * sr)), w2 = TAU * std::min(f * 4, sr * 0.42) / sr, rq2 = std::exp(-1 / (tau * 0.3 * sr));
            a.c1 = 2 * rq * std::cos(w); a.q1 = rq * rq; a.g1 = std::sin(w); a.c2 = 2 * rq2 * std::cos(w2); a.q2 = rq2 * rq2; a.g2 = std::sin(w2); a.hi = (int) std::floor(sr / (5 + 38 * dep * dep)); a.hc = 0; a.alt = 0; }
        else { a.type = 1; f *= 0.5; while (f < 35) f *= 2; while (f > 520) f *= 0.5; a.inc = f / sr; a.sv.a = 0; a.sv.b = 0; a.ss.a = 0; a.ss.b = 0; a.sv.set(std::min(6000.0, f * (3.5 + 4 * p[K::bone_bow])), 1.3, sr); a.ss.set(clamp(f * (9 + 4 * dep), 900, 8000), 8, sr); a.lr = (3 + 11 * dep) / sr; }
        na = NA; fires++; }
    // an organ is sliced: its sub-bass sounds and dies away as the organ grows back
    void slice(int i) { i = clampi(i, 0, NO - 1); int d = ODIV[i]; while (d > 1 && lastF / d < 30) d = d == 3 ? 2 : d >> 1; od[i] = d; oe[i] = 1; oat[i] = 0; oa = 1; pops++; }

    void setVoice(Voice& o, const double* p) { const double* Tt = TIS[clampi((int) jsround(p[K::tissue]), 0, 7)]; const double bend = std::pow(2, (e[40] + p[K::drift] * 7 * o.drift) / 1200), f = 440 * std::pow(2, (o.note + (o.seq ? tr : 0) - 69) / 12.0) * bend; o.f = f;
        o.ia = f / sr; o.ib = f * e[41] * std::pow(2, (Tt[3] + e[74] + p[K::drift] * 12 * o.drift) / 1200) / sr; o.fr = std::max(1.0, e[42] / f); o.fd = std::min(3.0, 0.6 + 0.4 * std::sqrt(o.fr));
        const double col = clamp(e[43] + 0.3 * p[K::snap_x] * (o.vel - 0.5), 0, 1); o.lpg.set(clamp(f * std::pow(2, -0.7 + o.vac * (1.2 + 6.5 * col)), 40, 17000), e[44], sr); o.idx = e[45] * (0.35 + 0.65 * o.vac); o.amp = o.vac * o.vac * (0.35 + 0.65 * o.vel); }

    // ---- what the page and the host hand over
    void setDots(int bar, const int* cells, int count) { const int b = clampi(bar, 0, 3); int a[64]; int n = 0; for (int i = 0; i < count && n < 64 * 4; ++i) { const int c = cells[i]; if (c < 0 || c >= 256) continue; bool dup = false; for (int k = 0; k < n; ++k) if (a[k] == c) dup = true; if (! dup && n < 64) a[n++] = c; }
        std::sort(a, a + n); for (int i = 0; i < n; ++i) dots[b][i] = a[i]; dn[b] = n; }
    void setMotion(int tool, double len, const double* pts, int count) { const int t = clampi(tool, 0, NT - 1), n = std::min((int) MP, count); for (int i = 0; i < n * 3; ++i) mpts[t][(size_t) i] = pts[i]; mn[t] = n; mlen[t] = len; mt[t] = 0; mon[t] = n > 1 && len > 0.05 ? 1 : 0; if (t == 3) ci = 0; }
    // what the blade did, played back: a pull on a broken rib's handle (across, then down) or an organ opened
    void cutEv(double cd, double v) { const int c = (int) std::floor(cd * 64); if (c < 0) return; if (c < NR) { if (ribs[c]) rbx[c] = clamp(v, -1, 1); } else if (c < 2 * NR) { if (ribs[c - NR]) rby[c - NR] = clamp(v, -1, 1); } else if (c < 2 * NR + NO) slice(c - 2 * NR); }
    void setHold(int tool, int on) { mh[clampi(tool, 0, NT - 1)] = on ? 1 : 0; }
    void setHost(double bpm, bool playing) { if (playing && ! hostOn) seqReset(); hostBpm = bpm; hostOn = playing ? 1 : 0; }
    void seqReset() { sb = 0; sc = 0; sp = 0; qc = 0; if (snote >= 0) { noteOff(snote); snote = -1; } }
    void seqNew() { std::memset(sgot, 0, sizeof(sgot)); slast = 0; }
    void seqMutate(const double* p) { for (int k = 0; k < 3; ++k) { const int b = (int) std::floor(srng.next() * 4) % 4, n = std::max(1, p[K::seq_auto] >= 0.5 ? 16 : dn[b]), i = b * 64 + (int) std::floor(srng.next() * n) % n; chRhythm(p, i, i % 16, 1); chPitch(p, i, 1); sgot[i] = 3; } }
    int steps() const { return sstep; }

    // ---- CHANCE, as in the Ravel firmware: a phrase decided as the playhead reaches it, then remembered
    void chRhythm(const double* p, int i, int place, int fresh) { const double w = FEEL[clampi((int) jsround(p[K::seq_feel]), 0, 3)][place & 15] * 0.1, dens = p[K::seq_dens]; Rng& r = srng;
        if (fresh) { bool on = dens >= 0.999; if (! on) on = r.next() < dens * w; son[i] = on ? 1 : 0; }
        { bool acc = false; if (w >= 1.2) acc = r.next() < p[K::seq_accent]; if (acc) svel[i] = 124; else svel[i] = 78 + (int) std::floor(r.next() * 30); }
        { const bool rt = r.next() * 2 < p[K::seq_ratchet]; if (rt) srat[i] = r.next() < 0.7 ? 1 : 2; else srat[i] = 0; }
        smic[i] = (r.next() * 2 - 1) * p[K::seq_jitter]; }
    void chPitch(const double* p, int i, int fresh) { const double rg = p[K::seq_range]; Rng& r = srng; const int span = 1 + (int) std::floor(rg * 13 + 0.5), from = fresh ? slast : sdeg[i]; int mag = 1;
        if (fresh) { const double u = r.next(); double m; if (u < 0.25) m = 0; else if (u < 0.65) m = 1; else if (u < 0.87) m = 2; else m = 3 + std::floor(r.next() * 3); mag = (int) std::floor(m * (0.4 + 1.6 * rg) + 0.5); }
        const double pull = clamp(-(double) from / span, -1, 1); int d = from + (r.next() < 0.5 + 0.45 * pull ? mag : -mag); if (d > span) d = 2 * span - d; if (d < -span) d = -2 * span - d; sdeg[i] = clampi(d, -span, span); }
    int chNote(const double* p, int d) const { const int si2 = clampi((int) jsround(p[K::seq_scale]), 0, 6), L = SCALE_LEN[si2]; d = clampi(d, -36, 36); const int o = (int) std::floor((double) d / L), k = d - o * L; return clampi((int) jsround(p[K::seq_root]) + 12 + o * 12 + SCALES[si2][k], 0, 127); }
    void queue(double t, int kind, int n, double vel) { if (qc >= QN) return; const int q = qc++; qt[q] = t; qk[q] = kind; qn[q] = n; qv[q] = vel; }
    // one dot is reached: i is its place in the phrase's memory, gapS the seconds until the next one
    void dot(const double* p, int i, int place, double gapS, bool manual) { const int lock = clampi((int) jsround(p[K::seq_lock]), 0, 3); const double mem = p[K::seq_memory], drift = p[K::seq_drift]; Rng& r = srng;
        if (! (sgot[i] & 1)) chRhythm(p, i, place, 1); else if (! (lock & 2)) { if (r.next() >= mem) { const int fr = r.next() < drift ? 1 : 0; chRhythm(p, i, place, fr); } }
        if (! (sgot[i] & 2)) chPitch(p, i, 1); else if (! (lock & 1)) { if (r.next() >= mem) { const int fr = r.next() < drift ? 1 : 0; chPitch(p, i, fr); } }
        sgot[i] = 3; si = i; sstep++; const int on = manual ? 1 : son[i]; if (! on) return; slast = sdeg[i];
        const int note = chNote(p, sdeg[i] + clampi((int) jsround(p[K::seq_center]), -14, 14)); const double vel = svel[i] / 127.0; const int hits = 1 + srat[i]; const double gs = gapS * sr, t0 = std::max(0.0, smic[i]) * 0.25 * gs, each = (gs - t0) / hits;
        for (int h = 0; h < hits; ++h) { queue(t0 + h * each, 1, note, vel * (h ? 0.8 : 1)); queue(t0 + h * each + std::max(0.02 * sr, each * p[K::seq_gate] * 0.98), 0, note, 0); } }
    void seqTick(const double* p) { const bool run = p[K::seq_run] >= 0.5 && (p[K::seq_clock] < 0.5 || hostOn); if (run && ! srun) seqReset(); if (! run && srun) { qc = 0; if (snote >= 0) { noteOff(snote); snote = -1; } } srun = run ? 1 : 0;
        for (int q = 0; q < qc;) { qt[q] -= CT; if (qt[q] <= 0) { if (qk[q]) { if (snote >= 0 && snote != qn[q]) noteOff(snote); noteOn(qn[q], qv[q], p, 1); snote = qn[q]; } else if (snote == qn[q]) { noteOff(qn[q]); snote = -1; }
                qc--; qt[q] = qt[qc]; qk[q] = qk[qc]; qn[q] = qn[qc]; qv[q] = qv[qc]; } else q++; }
        if (! run) return; const double bpm = p[K::seq_clock] >= 0.5 && hostBpm > 0 ? hostBpm : p[K::seq_tempo]; const bool au = p[K::seq_auto] >= 0.5; double left = bpm / 60 * CT / sr; int guard = 0;
        while (left > 0 && guard++ < 16) { if (sb > 0 && p[K::bar2_on + sb - 1] < 0.5) { sb = (sb + 1) & 3; sc = 0; sp = 0; continue; } const int b = sb; const double rate = RATES[clampi((int) jsround(p[K::bar1_rate + b * 2]), 0, 6)]; const int end = clampi((int) jsround(p[K::bar1_len + b * 2]), 1, 16) * 16; const double cpb = 64 * rate, to = sc + left * cpb; const int n = au ? 16 : dn[b];
            while (sp < n) { const int c = au ? sp * 16 : dots[b][sp]; if (c >= end || c > to) break; const int nx = sp + 1 < n ? (au ? (sp + 1) * 16 : dots[b][sp + 1]) : end; dot(p, b * 64 + sp, au ? sp : c >> 4, (std::min(nx, end) - c) / cpb * 60 / bpm, ! au); sp++; }
            if (to >= end) { left -= (end - sc) / cpb; sc = 0; sp = 0; sb = (b + 1) & 3; } else { sc = to; left = 0; } } }

    // ---- the slow part: once every 32 samples
    void control(const double* p) { const double dt = CT / sr; const double* Tt = TIS[clampi((int) jsround(p[K::tissue]), 0, 7)];
        for (int t = 0; t < NT; ++t) { double x = p[K::pull_x + t * 2], y = p[K::pull_x + t * 2 + 1];
            if (t == 3) { if (mon[3] && ! mh[3]) { const double* m = mpts[3].data(); const int n = mn[3]; int wrap = 0; mt[3] += dt; if (mt[3] >= mlen[3]) { mt[3] -= mlen[3]; wrap = 1; }
                    for (int ps = wrap ? 0 : 1; ps < 2; ++ps) { const double lim = ps ? mt[3] : 1e9; while (ci < n && m[ci * 3] <= lim) { cutEv(m[ci * 3 + 1], m[ci * 3 + 2]); ci++; } if (! ps) ci = 0; } } }
            else if (mon[t] && ! mh[t]) { mt[t] += dt; if (mt[t] >= mlen[t]) mt[t] -= mlen[t]; const double* m = mpts[t].data(); const int n = mn[t]; int i = 0; while (i < n - 1 && m[(i + 1) * 3] <= mt[t]) i++; const int j = std::min(n - 1, i + 1); const double t0 = m[i * 3], t1 = m[j * 3], f = t1 > t0 ? clamp((mt[t] - t0) / (t1 - t0), 0, 1) : 0; x = m[i * 3 + 1] + (m[j * 3 + 1] - m[i * 3 + 1]) * f; y = m[i * 3 + 2] + (m[j * 3 + 2] - m[i * 3 + 2]) * f; }
            tx[t] += (x - tx[t]) * 0.2; ty[t] += (y - ty[t]) * 0.2; }
        thp += 0.05 * std::pow(2, (p[K::throb_x] + 1) * 4) * dt; thp -= std::floor(thp); th = std::sin(TAU * thp) * p[K::throb_r];
        // survey: each tool's two axes, split the way one macro control is split into many: the sides of it, its crease, the greater and the lesser
        const double px = tx[0], py = ty[0], wx = tx[1], wy = ty[1], sx = tx[2], sy = ty[2];
        const double pUp = std::max(0.0, py), pDn = std::max(0.0, -py), pCr = std::fabs(px), pRt = std::max(0.0, px), pLf = std::max(0.0, -px), wCr = std::fabs(wx), wUp = std::max(0.0, wy), wDn = std::max(0.0, -wy), sDn = std::max(0.0, sy), sUp = std::max(0.0, -sy), orr = std::max(pCr, wCr), andd = std::min(pUp, wUp);
        T = clamp(py + th * (0.5 + 0.5 * p[K::throb_y]) * 0.12, -1, 1);
        // stress builds as it is pulled, turned and pressed, and leaks away. It pumps the liquid.
        stress = std::min(1.5, stress * std::exp(-dt / 1.4) + std::fabs(py - pT) * 1.2 + std::fabs(wx - pTw) * 1.0 + std::fabs(sy - pPr) * 0.8); pT = py; pTw = wx; pPr = sy;
        // the liquid: one pulse after another down the cage, top rib to bottom
        { const double flow = 0.15 * std::pow(27, p[K::bone_flow]) * (1 + 2 * std::min(1.0, stress)), l0 = lq; lq += flow * dt; const bool wrap = lq >= 1; if (wrap) lq -= 1;
            if (nrib > 0) for (int i = 0; i < NR; ++i) { if (! ribs[i]) continue; const double at = ((i >> 1) + 0.5) / 12; if (wrap ? (at > l0 || at <= lq) : (at > l0 && at <= lq)) liquid(i, 1 / flow, p); } }
        // the ribs as a row of resonators on the harmonics of the last note. Twist moves a hand across them: each one it passes is plucked,
        // and the voices leak into the ones under the hand. Up adds the same row an octave higher that rings longer; down mutes.
        { double sbf = lastF; while (sbf * 16 > 9000) sbf *= 0.5; const double rg = p[K::strum_ring], tau = (0.08 + 2.5 * rg * rg) * (1 - 0.85 * wDn);
            for (int j = 0; j < NH * 2; ++j) { const bool hi = j >= NH; const double h = HARM[hi ? j - NH : j], w = TAU * std::min(sbf * h * (hi ? 2 : 1), sr * 0.42) / sr, rq = std::exp(-1 / (tau * (hi ? 2.2 : 1) / (1 + 0.06 * h) * sr)); scf[j] = 2 * rq * std::cos(w); sqf[j] = rq * rq; sgf[j] = std::sin(w); }
            const double pos = (wx * 0.5 + 0.5) * NH; const int i0 = (int) std::floor(spos), i1 = (int) std::floor(pos); const double amp = clamp(std::fabs(pos - spos) * 2.5, 0.15, 1); int ex = 0;
            if (i1 > i0) { for (int j = i0 + 1; j <= i1; ++j) if (j >= 0 && j < NH) { spk[j] += amp; ex = 1; } } else if (i1 < i0) { for (int j = i0; j > i1; --j) if (j >= 0 && j < NH) { spk[j] += amp; ex = 1; } }
            spos = pos; const double amt = clamp(wCr * 1.6, 0, 1) * 3; for (int j = 0; j < NH; ++j) { const double d = j + 0.5 - pos; sw[j] = amt * std::exp(-d * d / 1.6) * (1 - std::sqrt(sqf[j])); } if (ex || amt > 0) sex = 1; else if (sen < 1e-5) sex = 0;
            e[65] = p[K::strum_level] * 0.9; e[66] = wUp; }
        seqTick(p);
        // the strung voice follows the same dials and tools, each added to where it was set
        if (oact) { namespace K1 = flesh1::K; double* o = op; o[K1::snap_x] = clamp(-0.8 + p[K::snap_x], -1, 1); o[K1::snap_y] = clamp(p[K::snap_y], -1, 1); o[K1::snap_r] = clamp(0.62 + (p[K::snap_r] - 0.5), 0, 1); o[K1::marrow_x] = clamp(-0.35 + p[K::body_x], -1, 1); o[K1::marrow_y] = clamp(-0.3 + (p[K::body_y] + 0.2), -1, 1); o[K1::marrow_r] = clamp(0.45 + (p[K::body_r] - 0.22), 0, 1);
            o[K1::throb_x] = clamp(-0.3 + p[K::throb_x], -1, 1); o[K1::throb_y] = clamp(-0.6 + p[K::throb_y], -1, 1); o[K1::throb_r] = clamp(p[K::throb_r] + 0.15, 0, 1); o[K1::tug_x] = px; o[K1::tug_y] = py; o[K1::twist_x] = wx; o[K1::twist_y] = wy; o[K1::pinch_x] = sx; o[K1::crush_y] = sy;
            o[K1::tendons] = clamp(0.54 + (p[K::sub] - 0.3), 0, 1); o[K1::stiffness] = clamp(0.58 + (p[K::fold] - 0.2), 0, 1); o[K1::coupling] = clamp(0.91 + (p[K::ring] - 0.2), 0, 1); o[K1::drift] = clamp(0.25 + (p[K::drift] - 0.2), 0, 1); }
        // what the voices share
        const double form = clamp(p[K::body_r] + 0.3 * sx, 0, 1), bite = clamp(0.5 + 0.5 * p[K::body_y] + th * 0.15 * (0.5 + 0.5 * p[K::throb_y]) + 0.25 * pUp - 0.2 * pDn + 0.2 * andd, 0, 1);
        e[36] = clamp(1 - form * 2, 0, 1); e[38] = clamp(form * 2 - 1, 0, 1); e[37] = 1 - e[36] - e[38];
        int ri = 1; { double bd = 9; for (int i = 0; i < 8; ++i) { const double d = std::fabs(RATIOS[i] - Tt[2]); if (d < bd) { bd = d; ri = i; } } } ri = clampi(ri + (int) jsround(p[K::body_x] * 3.5), 0, 7);
        e[40] = T * 200; e[41] = RATIOS[ri]; e[42] = Tt[5] * std::pow(2, (bite - 0.5) * 3 + 0.4 * py - 0.6 * sDn + 0.7 * wx); e[74] = 45 * pLf;
        e[43] = clamp(p[K::colour] + 0.3 * py + 0.15 * (bite - 0.5) - 0.25 * sDn + 0.2 * sUp, 0, 1); e[44] = 0.6 + std::pow(clamp(p[K::ring] + Tt[7] * 0.3, 0, 1), 2) * 9;
        e[45] = bite * bite * 5 + wCr * 1.5 + orr * 0.5; e[46] = clamp(p[K::fold] + Tt[4] * 0.5 + 0.3 * wCr + 0.2 * sDn, 0, 1.6); e[47] = clamp(p[K::sub] * (0.5 + Tt[6]), 0, 1); e[48] = Tt[8] * (0.4 + 1.2 * e[38]) + 0.03 * sUp; e[49] = 0.15 + 0.5 * wCr;
        // the envelope: one control from a hard snap, through a pluck that rings on, to a slow swell that holds
        const double s = p[K::snap_r], len = std::pow(2, p[K::snap_y] * 2) * Tt[9], ta = s < 0.55 ? 0.0008 + 0.004 * s : 0.003 * std::pow(600, (s - 0.55) / 0.45), td = 0.07 * std::pow(40, std::min(1.0, s / 0.55)) * len, trl = (0.05 + 2.4 * s * s) * len;
        e[50] = 1 - std::exp(-1 / (ta * sr)); e[51] = 1 - std::exp(-1 / (td * sr)); e[52] = s < 0.4 ? 0 : std::min(0.92, (s - 0.4) / 0.6); e[53] = std::exp(-1 / (trl * sr)); e[54] = 1 - std::exp(-1 / (0.0007 * sr)); e[55] = 1 - std::exp(-1 / ((0.004 + 0.03 * (1 - p[K::colour])) * sr));
        int a2 = 0; for (auto& o : v) { if (! o.on) continue; o.age += CT; setVoice(o, p); a2++; if (o.st != 0 && o.vac < 2e-4 && o.age > sr * 0.05) o.on = 0; } act = a2;
        e[6] = p[K::spread] * (1 + 0.6 * pCr); e[10] = p[K::bone_level] * 1.1; e[11] = p[K::ves_level] * 0.8; e[71] = p[K::bone_mallet]; e[72] = p[K::bone_bow];
        { const double pr = p[K::ves_pressure], vis = p[K::ves_viscous], pu = p[K::ves_pulp]; e[67] = pr * pr * 14; e[68] = 1 + 5 * pu; e[70] = pu * 0.6; e[69] = std::exp(-1 / ((0.12 + 1.4 * vis * vis) * sr)); e[73] = lastF / sr; }
        // press: density before the filters
        e[7] = 1 + 5 * sDn; e[8] = 1 / std::pow(e[7], 0.7);
        // three linked filters: low, centre, high, moved together by freq and pushed apart by span
        { const double fq = clamp(p[K::sis_freq] * std::pow(2, -1.5 * sDn + 0.8 * sUp + 0.5 * T), 30, 16000), spn = clamp(p[K::sis_span] + 0.35 * pRt, 0, 1), q = p[K::sis_q], Q = q > 0 ? 0.7 + q * q * 22 : 0.7; const int md = clampi((int) jsround(p[K::sis_mode]), 0, 2);
            for (int c = 0; c < 2; ++c) { const double k = std::pow(2, spn * 3 * (c ? 1 + 0.04 * e[6] : 1)); sf[c * 3].set(md == 0 ? fq * k : fq / k, md == 1 ? Q : std::max(0.7, Q * 0.5), sr); sf[c * 3 + 1].set(fq, Q, sr); sf[c * 3 + 2].set(md == 2 ? fq / k : fq * k, md == 1 ? Q : std::max(0.7, Q * 0.5), sr); for (int j = 0; j < 3; ++j) sg[c * 3 + j] = sf[c * 3 + j].g; }
            e[56] = p[K::sis_mix]; e[57] = md; e[58] = q < 0 ? -q : 0; e[59] = p[K::sis_fm] * 0.9; e[60] = md == 1 ? 1 / std::sqrt(Q) * 1.6 * (1 + 2 * spn) : 1 / (1 + 0.04 * (Q - 0.7)); e[61] = fq; e[62] = spn; }
        // the cavity's three resonances: after the note, the scale's root, or a fixed throat
        const int mode = (int) jsround(p[K::cav_mode]); const double tilt = std::pow(2, (p[K::cav_tilt] - 0.5) * 2), base = mode == 0 ? lastF : mode == 1 ? 440 * std::pow(2, (jsround(p[K::seq_root]) - 69) / 12) : 0, q = 2 + 26 * p[K::cav_ring] * p[K::cav_ring];
        double frq[3]; if (mode == 2) { frq[0] = 420; frq[1] = 1150; frq[2] = 2600; } else { frq[0] = base * 2; frq[1] = base * 3; frq[2] = base * 5; }
        for (int i = 0; i < 3; ++i) { double f = frq[i] * tilt; if (! (f > 0)) f = 90; while (f > 7000) f *= 0.5; while (f < 90) f *= 2; fm[i].set(f, q, sr); fm[i + 3].set(f * (1 + 0.012 * e[6]), q, sr); }
        e[0] = p[K::cav_amount]; e[1] = 0.6 * p[K::cav_membrane]; e[2] = clamp(sr * 0.0065, 8, 2000); e[3] = 0.72 * p[K::cav_tube]; e[4] = p[K::cav_air] * 0.05; e[5] = 1 - std::exp(-TAU * (18000 * std::pow(0.066, p[K::cav_dampen])) / sr);
        // swell: where the twelve stages sit, and how they move (a slow wave, a wander, or a ping from each hit)
        const double rate = p[K::sw_rate], mo = p[K::sw_motion], w1 = clamp(1 - std::fabs(mo - 0.5) * 2, 0, 1), w2 = clamp(mo * 2 - 1, 0, 1), w0 = clamp(1 - mo * 2, 0, 1); pph += rate * dt; pph -= std::floor(pph);
        prc -= rate * dt * 2; if (prc <= 0) { prc += 1; prt = rng.next() * 2 - 1; } prn += (prt - prn) * clamp(rate * dt * 6, 0, 1); ping *= std::exp(-dt * (2 + rate * 3));
        const double cen = 80 * std::pow(30, p[K::sw_colour]), dep = p[K::sw_depth] * 3;
        for (int c = 0; c < 2; ++c) { const double m = w0 * std::sin(TAU * (pph + c * 0.25 * e[6])) + w1 * prn * (c ? 0.8 : 1) + w2 * (ping * 2 - 0.6), f = clamp(cen * std::pow(2, dep * m * 0.5), 20, sr * 0.3), tn = std::tan(3.141592653589793 * f / sr); pa[c] = (tn - 1) / (tn + 1); }
        e[19] = p[K::sw_on] >= 0.5 ? p[K::sw_mix] : 0; e[20] = 0.72 * p[K::sw_glass]; e[21] = 1 - std::exp(-TAU * 3000 / sr);
        // material: the tone is split into 48 bands, each band is levelled so the tone's own colour is taken off it, and a material's
        // spectrum is put on in its place. Nothing is added: with no tone there is nothing to hear.
        e[22] = p[K::voc_on] >= 0.5 ? p[K::voc_mix] : 0; if (e[22] > 0) { const double src = p[K::voc_source], w0 = clamp(1 - src, 0, 1), w1 = clamp(1 - std::fabs(src - 1), 0, 1), w2 = clamp(src - 1, 0, 1), dep2 = p[K::voc_depth], sh = p[K::voc_shift] * 12, mo = std::min(1.0, p[K::voc_rate] * 4) * 1.6;
            vt += dt * 0.05 * std::pow(40, p[K::voc_rate]); const double ka = 1 - std::exp(-dt / 0.008), kr = 1 - std::exp(-dt / 0.04), kg = (1 - std::exp(-dt / 0.012)) / CT; double P = 0; { const double m2 = vm / CT; vm = 0; vlev += (m2 - vlev) * (m2 > vlev ? ka : kr); vx = 0.5 * dep2; vo = 0.13 / (1 + 1.55 * vx); vn = 1 / (1.4 * std::sqrt(vlev) + 1e-4);
                const double ps = vpl + vpr; if (ps > 1e-9) { vbl += (std::sqrt(2 * vpl / ps) - vbl) * kr; vbr += (std::sqrt(2 * vpr / ps) - vbr) * kr; } vpl = 0; vpr = 0; }
            for (int b = 0; b < NB; ++b) { const double a2 = va[b] / CT; va[b] = 0; ve[b] += (a2 - ve[b]) * (a2 > ve[b] ? ka : kr); P += ve[b]; } const double lev = std::sqrt(P / NB);
            for (int b = 0; b < NB; ++b) { const double q = clamp(b - sh + mo * (std::sin(TAU * vt * 0.13 + b * 0.21) + 0.55 * std::sin(TAU * vt * 0.31 - b * 0.47)) + 16, 0, MATN - 1.001); const int i0 = (int) std::floor(q); const double f = q - i0;
                const double M = w0 * (mat[0][i0] + (mat[0][i0 + 1] - mat[0][i0]) * f) + w1 * (mat[1][i0] + (mat[1][i0 + 1] - mat[1][i0]) * f) + w2 * (mat[2][i0] + (mat[2][i0 + 1] - mat[2][i0]) * f);
                const double rr = std::max(1e-9, lev / (std::sqrt(ve[b]) + 0.03 * lev + 1e-6)), tg = std::exp(dep2 * (0.8 * std::log(rr) + std::log(M))); vd[b] = (tg - vg[b]) * kg; } }
        // crystal and skin
        e[23] = p[K::cry_on] >= 0.5 ? p[K::cry_mix] : 0; const double ctm = std::min((double) p[K::cry_time], (CB - 16384) / sr - 0.1); e[24] = ctm * sr; e[25] = std::pow(2, jsround(p[K::cry_pitch]) / 12); e[26] = p[K::cry_fb]; e[27] = 1 + std::floor(p[K::cry_crush] * p[K::cry_crush] * 23); e[28] = 1 - std::exp(-TAU * (6000 / (1 + ctm * 4)) / sr); e[29] = 0.0004 * ctm;
        const double cf = 200 * std::pow(25, p[K::cry_band]); cbp[0].set(cf, 1.2, sr); cbp[1].set(cf, 1.2, sr); cwob += dt * 0.7; e[30] = 1 + 0.0015 * std::sin(TAU * cwob) * (0.3 + ctm);
        e[31] = p[K::comb_on] >= 0.5 ? p[K::comb_mix] : 0; e[32] = clamp(sr / p[K::comb_tune], 4, 4090); e[33] = p[K::comb_fb]; e[34] = 1 - std::exp(-TAU * (14000 * std::pow(0.05, p[K::comb_damp])) / sr); e[35] = p[K::volume] * p[K::volume] * 1.6;
        { const double sq = p[K::comp_squish]; e[12] = p[K::comp_on] >= 0.5 ? 1 : 0; e[13] = std::exp(sq * 2.76); e[14] = 1 / ((0.05 + p[K::comp_rel] * p[K::comp_rel] * 0.8) * sr); e[15] = sq; e[16] = std::cos(p[K::comp_mix] * 1.5708); e[17] = std::sin(p[K::comp_mix] * 1.5708) * std::exp(-sq * 0.15); e[9] = 1 - std::exp(-1 / (0.0015 * sr)); e[39] = 1 - std::exp(-1 / (0.012 * sr)); e[63] = 1 - std::exp(-1 / (0.002 * sr)); } }

    template <typename F> void process(const double* p, F* L, F* R, int n) { if (n > OBN) { for (int o = 0; o < n; o += OBN) { const int m = std::min((int) OBN, n - o); process(p, L + o, R + o, m); } return; }
        const int oan = oact; double* o0 = ob[0].data(); double* o1 = ob[1].data(); double sq = 0; if (oan) old.process(op, o0, o1, n);
        for (int i = 0; i < n; ++i) { if (ct <= 0) { control(p); ct = CT; } ct--; double l = 0, r = 0; int led = 0;
            for (int vi = 0; vi < NV; ++vi) { Voice& o = v[vi]; if (! o.on) continue;
                // the gate's lamp and cell
                if (o.st == 0) { o.env += e[50] * (1.06 - o.env); if (o.env >= 1) { o.env = 1; o.st = 1; } } else if (o.st == 1) o.env += e[51] * (e[52] - o.env); else o.env *= e[53];
                o.vac += (o.env > o.vac ? e[54] : e[55]) * (o.env - o.vac);
                // the second oscillator, then the first heard three ways
                o.pb += o.ib; o.pb -= std::floor(o.pb); const double b = std::sin(TAU * o.pb + o.fbb * e[49]); o.fbb = b;
                o.pa += o.ia; if (o.pa >= 1) o.pa -= 1; if (vi == lead) { if (o.pa < lp) lc = (lc + 1) % 24; lp = o.pa; led = 1; } o.ps += o.ia * 0.5; if (o.ps >= 1) o.ps -= 1; const double pa2 = o.pa, sub = std::sin(TAU * o.ps);
                double x = 0;
                if (e[36] > 0.001) { const double a = std::sin(TAU * pa2 + o.idx * b); x += e[36] * std::sin(a * 1.5708 * (1 + 4 * e[46] * (0.4 + 0.6 * o.vac))); }
                if (e[37] > 0.001) { const double fp = pa2 * o.fr * (1 + 0.12 * o.idx * b); if (fp < 1 && fp > 0) { const double w = 0.5 - 0.5 * std::cos(TAU * fp); x += e[37] * std::sin(TAU * fp * (1 + e[46])) * w * 1.5 * o.fd; } }
                if (e[38] > 0.001) { double ph = pa2 + 0.04 * o.idx * b; ph -= std::floor(ph); double saw = 2 * ph - 1; const double dtq = o.ia; if (ph < dtq) { const double t = ph / dtq; saw -= t + t - t * t - 1; } else if (ph > 1 - dtq) { const double t = (ph - 1) / dtq; saw -= t * t + t + t + 1; }
                    x += e[38] * tanhx((saw * 0.6 + sub * e[47] * 0.7) * (1 + e[46])) * 0.9; }
                x += sub * e[47] * 0.45 * (1 - e[38]); if (e[48] > 0) { o.nz += 0.25 * ((rng.next() * 2 - 1) - o.nz); x += o.nz * e[48] * 2; }
                o.lpg.run(x); const double out = o.lpg.lp * o.amp * 0.4, pn = o.pan * e[6]; l += out * (1 - pn); r += out * (1 + pn); }
            if (oan) { l += o0[i] * 4.5; r += o1[i] * 4.5; }
            if (! led) { lp += e[73]; if (lp >= 1) { lp -= 1; lc = (lc + 1) % 24; } } const double core = l + r;
            // the strummed ribs
            if (sex) { const double cin = core * 0.5, sh = e[66]; double sl = 0, srr = 0, en = 0;
                for (int j = 0; j < NH; ++j) { const double ex = spk[j] + cin * sw[j]; spk[j] = 0; double y = scf[j] * s1[j] - sqf[j] * s2[j] + ex * sgf[j]; s2[j] = s1[j]; s1[j] = y; en += y < 0 ? -y : y; const double pn = j & 1 ? 0.3 : -0.3; sl += y * (1 - pn); srr += y * (1 + pn);
                    const int k = j + NH; y = scf[k] * s1[k] - sqf[k] * s2[k] + ex * sh * sgf[k]; s2[k] = s1[k]; s1[k] = y; en += y < 0 ? -y : y; sl += y * (1 + pn * 2.4) * 0.7; srr += y * (1 - pn * 2.4) * 0.7; }
                sen = en; l += tanhx(sl * 0.4) * e[65]; r += tanhx(srr * 0.4) * e[65]; }
            // a rib breaking: one complex impact
            if (nl > 0 || fires != pf) { pf = fires; int live = 0; for (auto& c : cl) { if (! c.live) continue; double imp = 0; if (c.bi < c.bn) { if (c.bc >= c.bt[c.bi]) { imp = c.ba[c.bi]; c.bi++; } c.bc++; }
                    double bone = imp * 0.4, en = 0; for (int k = 0; k < 3; ++k) { const double y = c.rc[k] * c.r1[k] - c.rr[k] * c.r2[k] + imp * c.rg[k] * (k == 0 ? 1 : k == 1 ? 0.6 : 0.4); c.r2[k] = c.r1[k]; c.r1[k] = y; bone += y * 0.35; en += y < 0 ? -y : y; }
                    if (c.bi >= c.bn && en < 1e-4) c.live = 0; else live++; bone *= e[10]; l += bone * (1 - c.pan); r += bone * (1 + c.pan); } nl = live; }
            // the liquid in the breaks: rolls and bows
            if (na > 0) { int live = 0; for (auto& a : art) { if (! a.on) continue; if (a.t >= a.len) { a.on = 0; continue; } live++; const double u = (double) a.t / a.len, w = std::sin(PI * u); a.t++; double y;
                    if (a.type == 0) { double imp = 0; if (--a.hc <= 0) { a.hc = a.hi; imp = (a.alt ? 0.7 : 1) * (0.35 + 0.65 * w); a.alt ^= 1; }
                        const double y1 = a.c1 * a.r1 - a.q1 * a.r2 + imp * a.g1; a.r2 = a.r1; a.r1 = y1; const double y2 = a.c2 * a.r3 - a.q2 * a.r4 + imp * a.g2 * e[71]; a.r4 = a.r3; a.r3 = y2; y = (y1 + y2 * 0.5 + imp * 0.2 * e[71]) * std::min(1.0, (1 - u) * 8) * 0.5; }
                    else { const double wn = rng.next() * 2 - 1; a.nz += 0.02 * (wn - a.nz); a.ph += a.inc * (1 + 0.5 * a.dep * e[72] * a.nz); if (a.ph >= 1) a.ph -= 1; const double saw = 2 * a.ph - 1; a.lfo += a.lr; if (a.lfo >= 1) a.lfo -= 1;
                        a.sv.run(saw * (1 + e[72] * a.nz * 8)); a.ss.run(saw * wn * e[72]); y = (tanhx(a.sv.lp * 1.5) * 0.55 + a.ss.bp * a.dep * a.dep * 1.6) * w * (1 - a.dep * 0.5 * (0.5 + 0.5 * std::sin(TAU * a.lfo))); }
                    y *= e[10] * 0.6; l += y * (1 - a.pan); r += y * (1 + a.pan); } na = live; }
            // press, then the three filters
            if (e[7] > 1.001) { l = tanhx(l * e[7]) * e[8]; r = tanhx(r * e[7]) * e[8]; }
            if (e[56] > 0.001) { for (int c = 0; c < 2; ++c) { const double x = c ? r : l; const int o = c * 3; Svf& lo = sf[o]; Svf& ce = sf[o + 1]; Svf& hi = sf[o + 2];
                    if (e[59] > 0) { const double m = clamp(1 + e[59] * sc1[c] * 3, 0.2, 3); lo.setG(clamp(sg[o] * m, 0.001, 3)); hi.setG(clamp(sg[o + 2] * m, 0.001, 3)); }
                    // low: two lowpasses in a row, span pulling their corners apart; formant: three bands side by side; high: two highpasses in a row
                    double y; if (e[57] == 1) { lo.run(x); ce.run(x); hi.run(x); y = (lo.bp * lo.k + ce.bp * ce.k + hi.bp * hi.k) * e[60]; } else if (e[57] == 0) { lo.run(x); ce.run(lo.lp); y = ce.lp * e[60]; } else { ce.run(x); hi.run(ce.hp); y = hi.hp * e[60]; }
                    sc1[c] = clamp(ce.bp * ce.k, -1, 1); y = y * (1 - e[58]) + x * e[58]; y = tanhx(y * 0.7) / 0.7; const double o2 = x + e[56] * (y - x); if (c) r = o2; else l = o2; } }
            // sliced organs: a sub-bass locked to a division of the lead voice's cycle, its phase bent through zero by the voices
            if (oa) { double sum = 0; int any = 0; for (int k = 0; k < NO; ++k) { if (oe[k] < 1e-4) continue; any = 1; const int d = od[k]; const double ph = ((lc % d) + lp) / d, m = e[67] * core; oat[k] += (1 - oat[k]) * 0.004;
                    sum += tanhx((std::sin(TAU * ph + m) + e[70] * std::sin(TAU * 2 * ph + m * 0.5)) * e[68]) * oe[k] * oat[k]; oe[k] *= e[69]; } oa = any; sum *= e[11]; l += sum; r += sum; }
            // the cavity
            const double am = e[0]; if (am > 0.001) { double wl = fm[0].run(l) * fm[0].k; wl += fm[1].run(l) * fm[1].k * 0.8; wl += fm[2].run(l) * fm[2].k * 0.6; double wr = fm[3].run(r) * fm[3].k; wr += fm[4].run(r) * fm[4].k * 0.8; wr += fm[5].run(r) * fm[5].k * 0.6; l += am * (wl * 1.2 - l * 0.3); r += am * (wr * 1.2 - r * 0.3); }
            const int ai = api; const double gg1 = e[1]; if (gg1 > 0.001) { for (int c = 0; c < 2; ++c) { double x = c ? r : l; for (int k = 0; k < 2; ++k) { double* b = apb[c * 2 + k].data(); const int dly = k ? (c ? 353 : 337) : (c ? 127 : 113); const double z = b[(ai - dly) & 1023], w = x + gg1 * z; b[ai] = w; x = z - gg1 * w; } if (c) r = x; else l = x; } } api = (ai + 1) & 1023;
            if (e[3] > 0.001) { for (int c = 0; c < 2; ++c) { double* b = tb[c].data(); const double d = e[2] * (c ? 1 + 0.07 * e[6] : 1), ri = ai - d + 4096; const int i0 = (int) std::floor(ri); const double frc = ri - i0, z = b[i0 & 2047] + (b[(i0 + 1) & 2047] - b[i0 & 2047]) * frc; tl[c] += 0.45 * (z - tl[c]); const double x = (c ? r : l) + e[3] * tl[c]; b[ai & 2047] = x; if (c) r = x; else l = x; } } else { tb[0][(size_t) (ai & 2047)] = l; tb[1][(size_t) (ai & 2047)] = r; }
            fs[0] += 0.01 * (std::fabs(l) + std::fabs(r) - fs[0]); fs[1] += 0.0004 * (std::fabs(l) + std::fabs(r) - fs[1]); if (fs[0] > fs[1] * 2.2 + 0.01 && ping < 0.5) ping = 1;
            if (e[4] > 0) { const double a = e[4] * fs[0]; l += (rng.next() * 2 - 1) * a; r += (rng.next() * 2 - 1) * a; }
            fl[0] += e[5] * (l - fl[0]); fl[1] += e[5] * (r - fl[1]); l = fl[0]; r = fl[1];
            // swell
            if (e[19] > 0.001) { for (int c = 0; c < 2; ++c) { double* z = pz[c]; const double a = pa[c]; double x = (c ? r : l) + pfb[c] * e[20]; for (int k = 0; k < 12; ++k) { const double y = a * x + z[k]; z[k] = x - a * y; x = y; } pfl[c] += e[21] * (x - pfl[c]); pfb[c] = tanhx(pfl[c]); const double dry = c ? r : l, o2 = dry + e[19] * 0.5 * (x - dry); if (c) r = o2; else l = o2; } }
            // wet
            if (e[22] > 0.001) { const double m0 = (l + r) * 0.5; vm += m0 * m0; vpl += l * l; vpr += r * r; const double m = m0 + vx * tanhx(2.5 * m0 * vn) / vn; double wl = 0, wr = 0; for (int b = 0; b < NB; ++b) { vg[b] += vd[b]; const double y0 = vb[b].run(m); va[b] += y0 * y0; const double y = y0 * vg[b]; if (b & 1) { wl += y * 0.35; wr += y; } else { wl += y; wr += y * 0.35; } } l = l * (1 - e[22]) + wl * vo * vbl * e[22]; r = r * (1 - e[22]) + wr * vo * vbr * e[22]; }
            // crystal
            if (e[23] > 0.001) { cph += (1 - e[25] * e[30]) / (0.08 * sr); cph -= std::floor(cph); const double p1 = cph, p2 = p1 < 0.5 ? p1 + 0.5 : p1 - 0.5, w1 = std::sin(3.141592653589793 * p1), w2 = std::sin(3.141592653589793 * p2), G = 0.08 * sr; if (++chc >= e[27]) chc = 0;
                for (int c = 0; c < 2; ++c) { double* b = cb[c].data(); const double r1 = cw - (e[24] + G * p1) + CB, r2 = cw - (e[24] + G * p2) + CB; const int i1 = (int) std::floor(r1), i2 = (int) std::floor(r2); const double f1 = r1 - i1, f2 = r2 - i2; double y = (b[i1 & CM] + (b[(i1 + 1) & CM] - b[i1 & CM]) * f1) * w1 * w1 + (b[i2 & CM] + (b[(i2 + 1) & CM] - b[i2 & CM]) * f2) * w2 * w2;
                    y = cbp[c].run(y) * 1.2; if (chc == 0) ch[c] = y; y = ch[c]; cll[c] += e[28] * (tanhx(y * 1.5) / 1.5 + (rng.next() * 2 - 1) * e[29] - cll[c]); y = cll[c]; const double x = c ? r : l; b[cw] = x + e[26] * y; if (c) r = x + e[23] * y; else l = x + e[23] * y; } cw = (cw + 1) & CM; }
            // skin
            if (e[31] > 0.001) { for (int c = 0; c < 2; ++c) { double* b = kb[c].data(); const double ri = kw - e[32] * (c ? 1.003 : 1) + 8192; const int i0 = (int) std::floor(ri); const double frc = ri - i0, z = b[i0 & 4095] + (b[(i0 + 1) & 4095] - b[i0 & 4095]) * frc; kl[c] += e[34] * (z - kl[c]); const double x = c ? r : l, y = x + e[33] * kl[c]; b[kw] = tanhx(y); const double o2 = x + e[31] * 0.6 * (y * 0.6 - x); if (c) r = o2; else l = o2; } kw = (kw + 1) & 4095; }
            // squish: a limiter pushed too hard. It listens in decibels, lets go more slowly the deeper it was pressed, and keeps a little of the squeeze for a second
            if (e[12] > 0) { const double xl = l * e[13], xr = r * e[13], a = std::max(xl < 0 ? -xl : xl, xr < 0 ? -xr : xr); qe += (a - qe) * (a > qe ? e[9] : e[39]); const double ov = 8.6859 * std::log(qe + 1e-6) + 6, k = ov <= -6 ? 0 : ov < 6 ? (ov + 6) * (ov + 6) / 24 : ov, want = k * 0.92;
                if (want > qg) qg += (want - qg) * e[63]; else qg += (want - qg) * e[14] / (1 + e[15] * qg * 0.12); const double hold = qg * 0.3 * e[15]; qs += (hold - qs) * (hold > qs ? 0.002 : 1 / (1.3 * sr));
                const double tot = qg + qs, g = std::exp(-tot * 0.11513); gr = tot; l = l * e[16] + tanhx(xl * g * 1.2) * e[17] * 1.5; r = r * e[16] + tanhx(xr * g * 1.2) * e[17] * 1.5; } else gr = 0;
            l *= e[35]; r *= e[35]; l = l > 0.8 ? 0.8 + 0.2 * tanhx((l - 0.8) * 5) : l < -0.8 ? -0.8 + 0.2 * tanhx((l + 0.8) * 5) : l; r = r > 0.8 ? 0.8 + 0.2 * tanhx((r - 0.8) * 5) : r < -0.8 ? -0.8 + 0.2 * tanhx((r + 0.8) * 5) : r;
            if (! (l == l) || ! (r == r)) { l = 0; r = 0; panic(); flush(); } L[i] = (F) l; R[i] = (F) r; sq += l * l + r * r; }
        rms += 0.3 * (std::sqrt(sq / (2 * n + 1e-9)) - rms); if (oan && (int) jsround(p[K::tissue]) != 1 && old.act == 0 && old.rms < 1e-5) oact = 0; }

    void viz(Viz& o) const { o.rms = rms; o.act = act + (oact ? old.act : 0); o.stress = clamp(stress, 0, 1); o.fires = fires; o.pops = pops; o.T = T; o.th = th; o.lq = lq; o.sp = spos; o.sn = std::min(1.0, sen); o.ping = ping; o.gr = gr; for (int i = 0; i < NT; ++i) { o.tx[i] = tx[i]; o.ty[i] = ty[i]; o.mon[i] = mon[i]; o.mt[i] = mt[i]; }
        for (int i = 0; i < NV; ++i) { o.vn[i] = v[i].on ? v[i].note + (v[i].seq ? tr : 0) : -1; o.va[i] = v[i].on ? v[i].vac : 0; } for (int i = 0; i < NR; ++i) o.ab[i] = 0; for (const auto& a : art) if (a.on) o.ab[a.rib] = a.type + 1; for (int i = 0; i < NO; ++i) o.og[i] = oe[i];
        if (oact) for (int i = 0; i < NV && i < (int) old.v.size(); ++i) { const auto& q = old.v[(size_t) i]; if (q.on) { o.vn[i] = q.note + (q.seq ? tr : 0); o.va[i] = q.gate ? 0.7 : 0.25; } } o.sis[0] = e[61]; o.sis[1] = e[62];
        o.sb = sb; o.sc = sc; o.si = si; o.sstep = sstep; o.run = srun; for (int i = 0; i < NB; ++i) o.bands[i] = (float) vg[i]; for (int i = 0; i < 256; ++i) { o.ph[i] = sgot[i] ? sdeg[i] : -100; o.on[i] = (unsigned char) son[i]; } }

    double sr = 48000; Rng rng, srng; Voice v[NV]; int ct = 0, tr = 0;
    double tx[NT] {}, ty[NT] {}, mlen[NT] {}, mt[NT] {}; int mn[NT] {}, mon[NT] {}, mh[NT] {}; std::vector<double> mpts[NT];
    double thp = 0, th = 0, T = 0, pT = 0, pTw = 0, pPr = 0, stress = 0; int fires = 0, pops = 0; double lastF = 220, rms = 0; int act = 0;
    int ribs[NR] {}; double rbx[NR] {}, rby[NR] {}; int nrib = 0; Cluster cl[NC]; int cn = 0, nl = 0, pf = 0;
    double lq = 0; Art art[NA]; int an = 0, na = 0;
    double s1[NH * 2] {}, s2[NH * 2] {}, scf[NH * 2] {}, sqf[NH * 2] {}, sgf[NH * 2] {}, sw[NH] {}, spk[NH] {}, spos = 6, sen = 0; int sex = 0;
    double oe[NO] {}, oat[NO] {}; int od[NO] {}, oa = 0, lead = 0; double lp = 0; int lc = 0;
    flesh1::Flesh old; double op[flesh1::kNumParams] {}; std::vector<double> ob[2]; int oact = 0;
    Svf sf[6]; double sg[6] {}, sc1[2] {};
    Svf fm[6]; std::vector<double> apb[4]; int api = 0; std::vector<double> tb[2]; double tl[2] {}, fl[2] {}, fs[2] {};
    double pz[2][12] {}, pfb[2] {}, pfl[2] {}, pph = 0, prn = 0, prt = 0, prc = 0, ping = 0, pa[2] {};
    Svf vb[NB]; double ve[NB] {}, vg[NB] {}, vd[NB] {}, vph[NB] {}, va[NB] {}, mat[3][MATN] {}, vt = 0, vm = 0, vlev = 0, vx = 0, vn = 1, vo = 0.13, vpl = 0, vpr = 0, vbl = 1, vbr = 1; int ci = 0;
    std::vector<double> cb[2]; int cw = 0; double cph = 0; Svf cbp[2]; double ch[2] {}; int chc = 0; double cll[2] {}, cwob = 0; std::vector<double> kb[2]; int kw = 0; double kl[2] {};
    double qe = 0, qg = 0, qs = 0, gr = 0;
    int dots[4][64] {}, dn[4] {}, sb = 0; double sc = 0; int sp = 0, srun = 0; double hostBpm = 0; int hostOn = 0; int sdeg[256] {}, son[256] {}, svel[256] {}, srat[256] {}; double smic[256] {}; int sgot[256] {}, slast = 0;
    double qt[QN] {}; int qk[QN] {}, qn[QN] {}; double qv[QN] {}; int qc = 0, snote = -1, si = -1, sstep = 0;
    double e[96] {};
};
}
