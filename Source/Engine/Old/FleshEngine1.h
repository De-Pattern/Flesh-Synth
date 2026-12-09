// flesh engine. Tendons are three strings a voice; bone connectors crack in quick bursts of impulses into ringing splinters; vesicles
// squeeze wet noise and burst. All of it goes through the cavity (a tuned body, a twelve-stage swell), then three thin layers: wet,
// crystal, skin. This file is ui/engine.js line for line: the same numbers in the same order, the same random draws in the same
// order, so the plugin and the page make the same sound. tools/engine_check compares the two.
#pragma once
#include "FleshParams1.h"
#include <algorithm>
#include <cmath>
#include <cstdint>
#include <cstring>
#include <vector>

namespace flesh1 {
constexpr double TAU = 6.283185307179586;
enum { NV = 8, CT = 32, NB = 48, BS = 8192, BM = BS - 1, NS = 3, NQ = 12, EX = 4096, CB = 262144, CM = CB - 1, QN = 48, MP = 512 };
inline double clamp(double v, double a, double b) { return v < a ? a : v > b ? b : v; }
inline int clampi(int v, int a, int b) { return v < a ? a : v > b ? b : v; }
inline double jsround(double x) { return std::floor(x + 0.5); }   // Math.round
inline double tanhx(double x) { if (x > 4) return 1; if (x < -4) return -1; const double e = std::exp(2 * x); return (e - 1) / (e + 1); }
struct Rng { uint32_t s = 1; void seed(uint32_t v) { s = v ? v : 1u; } double next() { s ^= s << 13; s ^= s >> 17; s ^= s << 5; return (double) (s >> 8) / 16777216.0; } };
struct Svf { double a = 0, b = 0, g = 0, k = 1, a1 = 0, a2 = 0, a3 = 0, bp = 0, lp = 0;
    void set(double f, double q, double sr) { g = std::tan(3.141592653589793 * clamp(f, 10, sr * 0.45) / sr); k = 1 / q; a1 = 1 / (1 + g * (g + k)); a2 = g * a1; a3 = g * a2; }
    double run(double x) { const double v3 = x - b, v1 = a1 * a + a2 * v3, v2 = b + a2 * a + a3 * v3; a = 2 * v1 - a; b = 2 * v2 - b; bp = v1; lp = v2; return v1; } };
struct Voice { std::vector<double> buf[NS]; int wp = 0; double lp[NS] {}, ap[NS] {}, apx[NS] {}, y[NS] {}, d[NS] {}; std::vector<double> ex; int ep = 0, el = 0, on = 0, gate = 0, note = 60; double vel = 0, amp = 0, age = 0, f = 220, fol = 0, pan = 0; int seq = 0;
    int bt[NQ] {}; double ba[NQ] {}; int bn = 0, bi = 0, bc = 0; double r1[3] {}, r2[3] {}, rc[3] {}, rr[3] {}, rg[3] {};
    double pv = 0, pd = 0.999; Svf s1, s2; double pop = 0, popf = 0; int dt[6] {}; int dn = 0, dc = 0; double dr = 0, drf = 0, bow = 0, g = 0.5, apc = 0, fb = 0.99, es = 0, drift = 0, tw = 0;
    Voice() { for (auto& b : buf) b.assign(BS, 0.0); ex.assign(EX, 0.0); } };

// what the window draws from
struct Viz { double rms = 0; int act = 0; double stress = 0; int snaps = 0, pops = 0; double snapF = 0, T = 0, th = 0, pv = 0, ping = 0, tx[5] {}, ty[5] {}; int mon[5] {}; double mt[5] {}; int sb = 0; double sc = 0; int si = -1, sstep = 0, run = 0; float bands[NB] {}; int ph[256] {}; unsigned char on[256] {}; };

class Flesh {
public:
    Flesh() { prepare(48000, 0x9E3779B9u); }
    void prepare(double sampleRate, uint32_t seed) { sr = sampleRate; rng.seed(seed ? seed : 0x9E3779B9u); v.clear(); v.resize(NV); ct = 0; tr = 0;
        for (int i = 0; i < 5; ++i) { tx[i] = ty[i] = mlen[i] = mt[i] = 0; mn[i] = mon[i] = mh[i] = 0; mpts[i].assign(MP * 3, 0.0); }
        thp = th = T = pT = pTw = stress = 0; snaps = pops = 0; snapF = 0; lastF = 220; rms = 0; act = 0;
        for (auto& f : fm) f = Svf(); for (auto& b : apb) b.assign(1024, 0.0); api = 0; for (auto& b : tb) b.assign(2048, 0.0); tl[0] = tl[1] = dl[0] = dl[1] = fl[0] = fl[1] = fs[0] = fs[1] = 0;
        std::memset(pz, 0, sizeof(pz)); pfb[0] = pfb[1] = pfl[0] = pfl[1] = 0; pph = prn = prt = prc = ping = 0; pa[0] = pa[1] = 0;
        for (int i = 0; i < NB; ++i) { vb[i] = Svf(); ve[i] = vg[i] = vd[i] = 0; } for (int i = 0; i < NB; ++i) vph[i] = rng.next() * TAU; std::memset(bub, 0, sizeof(bub)); vsh = 99; vt = 0;
        for (auto& b : cb) b.assign(CB, 0.0); cw = 0; cph = 0; cbp[0] = cbp[1] = Svf(); ch[0] = ch[1] = 0; chc = 0; cl[0] = cl[1] = 0; cwob = 0; for (auto& b : kb) b.assign(4096, 0.0); kw = 0; kl[0] = kl[1] = 0;
        std::memset(dots, 0, sizeof(dots)); std::memset(dn, 0, sizeof(dn)); sb = 0; sc = 0; sp = 0; srun = 0; hostBpm = 0; hostOn = 0; std::memset(sdeg, 0, sizeof(sdeg)); std::memset(son, 0, sizeof(son)); std::memset(svel, 0, sizeof(svel)); std::memset(srat, 0, sizeof(srat));
        std::memset(smic, 0, sizeof(smic)); std::memset(sgot, 0, sizeof(sgot)); slast = 0; srng.seed((seed ? seed : 1u) ^ 0x85EBCA6Bu); qc = 0; snote = -1; si = -1; sstep = 0;
        std::memset(e, 0, sizeof(e)); const int d0[4] = { 0, 64, 128, 192 }; setDots(0, d0, 4); }

    // ---- notes
    int alloc() { int b = 0; double bs = 1e9; for (int i = 0; i < NV; ++i) { const Voice& o = v[(size_t) i]; if (! o.on) return i; const double s = (o.gate ? 2 : 0) + o.amp * (1 + o.fol) - o.age * 1e-7; if (s < bs) { bs = s; b = i; } } return b; }
    void noteOn(int n, double vel, const double* p, int seq = 0) { int vi = -1; for (int i = 0; i < NV; ++i) if (v[(size_t) i].on && v[(size_t) i].note == n && v[(size_t) i].gate) vi = i; if (vi < 0) vi = alloc(); Voice& o = v[(size_t) vi];
        if (! o.on) { for (int s = 0; s < NS; ++s) { std::fill(o.buf[s].begin(), o.buf[s].end(), 0.0); o.lp[s] = 0; o.ap[s] = 0; o.apx[s] = 0; o.y[s] = 0; } o.fol = 0; o.amp = 0; o.tw = 0; }
        o.on = 1; o.gate = 1; o.note = n; o.vel = vel; o.age = 0; o.seq = seq ? 1 : 0; o.pan = std::fmod(vi * 0.381966, 1.0) - 0.5; o.drift = rng.next() * 2 - 1; setVoice(o, p);
        const double force = clamp(vel * (0.35 + 0.65 * p[K::snap_r]) * (1 + 0.5 * ty[3]), 0, 1.3); const int per = clampi((int) jsround(sr / o.f), 8, EX - 1); const double hard = clamp(0.5 + 0.5 * ty[1] + 0.35 * (p[K::snap_r] - 0.5), 0, 1), hc = 0.06 + 0.92 * hard * hard; const int pos = std::max(1, (int) jsround(per * (0.08 + 0.21 * (tx[1] + 1))));
        double z = 0, sum = 0; for (int i = 0; i < per; ++i) { const double w = 0.5 - 0.5 * std::cos(TAU * (i + 0.5) / per), x = (rng.next() * 2 - 1) * w * (1 - 0.7 * hard) + (i == 0 ? 3 * hard : 0); z += hc * (x - z); o.ex[(size_t) i] = z; }
        for (int i = per - 1; i >= pos; --i) o.ex[(size_t) i] -= 0.8 * o.ex[(size_t) (i - pos)]; double pk = 0; for (int i = 0; i < per; ++i) { sum += o.ex[(size_t) i] * o.ex[(size_t) i]; if (std::fabs(o.ex[(size_t) i]) > pk) pk = std::fabs(o.ex[(size_t) i]); }
        const double scl = std::min(force * 0.35 / (std::sqrt(sum / per) + 1e-9), force * 2.5 / (pk + 1e-9)); for (int i = 0; i < per; ++i) o.ex[(size_t) i] *= scl; o.ep = 0; o.el = per;
        crack(o, force, p, 1); squeeze(o, vel, p, 1); lastF = o.f; }
    void noteOff(int n) { for (auto& o : v) if (o.on && o.note == n) o.gate = 0; }
    void panic() { for (auto& o : v) { o.on = 0; o.gate = 0; } qc = 0; snote = -1; }
    void transpose(int s) { tr = s; }
    // everything after the voices, emptied: called if a sample ever comes out broken, so the breakage cannot stay in a filter or a delay
    void flush() { for (auto& f : fm) { f.a = 0; f.b = 0; } for (auto& b : apb) std::fill(b.begin(), b.end(), 0.0); for (int c = 0; c < 2; ++c) { std::fill(tb[c].begin(), tb[c].end(), 0.0); tl[c] = 0; dl[c] = 0; fl[c] = 0; fs[c] = 0; for (auto& z : pz[c]) z = 0; pfb[c] = 0; pfl[c] = 0; std::fill(cb[c].begin(), cb[c].end(), 0.0); cbp[c].a = 0; cbp[c].b = 0; ch[c] = 0; cl[c] = 0; std::fill(kb[c].begin(), kb[c].end(), 0.0); kl[c] = 0; }
        for (auto& f : vb) { f.a = 0; f.b = 0; } for (auto& o : v) { for (int s = 0; s < NS; ++s) { std::fill(o.buf[s].begin(), o.buf[s].end(), 0.0); o.lp[s] = 0; o.ap[s] = 0; o.apx[s] = 0; o.y[s] = 0; } for (int k = 0; k < 3; ++k) { o.r1[k] = 0; o.r2[k] = 0; } o.s1.a = 0; o.s1.b = 0; o.s2.a = 0; o.s2.b = 0; o.pv = 0; o.fol = 0; o.es = 0; o.tw = 0; } rms = 0; }
    // a connector gives: a quick run of impulses, each a splinter set ringing. Past the threshold it snaps (many), under it it ticks (one).
    void crack(Voice& o, double force, const double* p, int fresh) { const double* Tt = TIS[clampi((int) jsround(p[K::tissue]), 0, 7)]; const double br = clamp(p[K::bone_brittle] + 0.4 * tx[3], 0, 1), thr = clamp(0.55 - 0.4 * ty[3], 0.08, 0.95); const int snap = force > thr ? 1 : 0; const double spl = p[K::bone_splinter];
        int n = 1; if (snap) n = 1 + (int) std::floor(spl * 7 * (0.6 + 0.4 * br) + rng.next() * 1.5); if (n > NQ) n = NQ;
        const double t0 = sr * (0.0006 + 0.011 * (1 - br)) * (0.7 + 0.6 * rng.next()), r = 0.5 + 0.45 * p[K::bone_rebound]; double t = 0; if (! fresh) t = std::floor(rng.next() * 64); double gap = t0;
        for (int k = 0; k < n; ++k) { o.bt[k] = (int) std::floor(t); o.ba[k] = (snap ? 1 : 0.35) * force * std::pow(0.85, k) * (0.7 + 0.6 * rng.next()) * (k % 2 ? -1 : 1); double m = 1; if (spl > 0.5) { if (rng.next() < 0.25) m = 1.8; } t += gap * m + 1; gap *= r; }
        o.bn = n; o.bi = 0; o.bc = 0; const double f0 = Tt[5] * std::pow(2, (br - 0.5) * 1.2) * (1 + 0.25 * p[K::marrow_x]), tau = Tt[6] * (0.5 + 1.5 * (1 - br)); const double rat[3] = { 1, 2.32, 3.86 + 0.3 * rng.next() };
        for (int i = 0; i < 3; ++i) { const double w = TAU * clamp(f0 * rat[i], 60, sr * 0.42) / sr, rr = std::exp(-1 / (tau * (1 - 0.25 * i) * sr)); o.rc[i] = 2 * rr * std::cos(w); o.rr[i] = rr * rr; o.rg[i] = std::sin(w); }
        if (snap) { snaps++; snapF = force; } }
    // a vesicle is squeezed: pressure that leaks away, and past the limit it bursts and drips
    void squeeze(Voice& o, double vel, const double* p, int fresh) { const double cy = 0.5 + 0.5 * ty[4], P = clamp(vel * (0.3 + 0.7 * p[K::ves_pressure]) * (0.6 + 0.6 * cy), 0, 1.2), vis = clamp(p[K::ves_viscous] + 0.4 * tx[4], 0, 1); o.pv = std::max(o.pv, P); o.pd = std::exp(-1 / ((0.03 + 0.5 * vis * vis) * sr));
        if (P * (0.7 + 0.6 * cy) > 0.8) { bool go = fresh != 0; if (! go) go = rng.next() < 0.5; if (go) { o.pop = 1; o.popf = 0; o.dn = 2 + (int) std::floor(rng.next() * 4); double t = 0; for (int i = 0; i < o.dn; ++i) { t += sr * (0.07 + 0.3 * rng.next()); o.dt[i] = (int) std::floor(t); } o.dc = 0; pops++; } } }
    void setVoice(Voice& o, const double* p) { const double* Tt = TIS[clampi((int) jsround(p[K::tissue]), 0, 7)]; const double ten = T, bend = std::pow(2, (ten * 35 + p[K::drift] * 9 * o.drift) / 1200), f = 440 * std::pow(2, (o.note + (o.seq ? tr : 0) - 69) / 12.0) * bend; o.f = f;
        const double bright = clamp(Tt[3] + 0.35 * ten + 0.25 * (p[K::snap_r] - 0.5), 0.02, 1), g = clamp(1 - std::exp(-TAU * std::max(300 * std::pow(2, bright * 5.5), 4.5 * f) / sr), 0.03, 0.99), stiff = clamp(Tt[4] * 0.6 + p[K::stiffness] * 0.7 + 0.25 * std::fabs(tx[2]), 0, 0.98), a = -0.75 * stiff;
        o.g = g; o.apc = a; const double det = 1 + (0.0012 + 0.006 * p[K::drift] + 0.012 * std::max(0.0, tx[0])); const double rat[3] = { 1, det, Tt[2] * (1 - 0.004 * tx[0]) }; const double q1 = 1 - g;
        for (int s = 0; s < NS; ++s) { const double fs2 = f * rat[s], w = TAU * std::min(fs2, sr * 0.3) / sr, comp = (std::atan2(q1 * std::sin(w), 1 - q1 * std::cos(w)) - std::atan2(-std::sin(w), a + std::cos(w)) + std::atan2(-a * std::sin(w), 1 + a * std::cos(w))) / w; o.d[s] = clamp(sr / fs2 - comp + 0.02, 2, BS - 4); }
        const double len = 0.9 * std::pow(2, p[K::snap_y] * 3) * Tt[10], t60 = o.gate ? len * (1 + 2.5 * std::max(0.0, p[K::snap_y])) : std::min(len, 0.25 * std::pow(2, p[K::snap_y] * 2.5)); o.fb = std::exp(-6.908 / (f * t60)); o.bow = o.gate ? std::max(0.0, p[K::snap_y]) * 0.02 * o.vel : 0;
        const double pvn = clamp(o.pv, 0, 1), vis = clamp(p[K::ves_viscous] + 0.4 * tx[4], 0, 1), sf = Tt[7] * (0.7 + 1.6 * pvn) * (1.3 - 0.6 * vis); o.s1.set(sf, 2.2 + 3 * (1 - vis), sr); o.s2.set(sf * 2.7, 3, sr); }

    // ---- what the page and the host hand over
    void setDots(int bar, const int* cells, int count) { const int b = clampi(bar, 0, 3); int a[64]; int n = 0; for (int i = 0; i < count && n < 64 * 4; ++i) { const int c = cells[i]; if (c < 0 || c >= 256) continue; bool dup = false; for (int k = 0; k < n; ++k) if (a[k] == c) dup = true; if (! dup && n < 64) a[n++] = c; }
        std::sort(a, a + n); for (int i = 0; i < n; ++i) dots[b][i] = a[i]; dn[b] = n; }
    void setMotion(int tool, double len, const double* pts, int count) { const int t = clampi(tool, 0, 4), n = std::min((int) MP, count); for (int i = 0; i < n * 3; ++i) mpts[t][(size_t) i] = pts[i]; mn[t] = n; mlen[t] = len; mt[t] = 0; mon[t] = n > 1 && len > 0.05 ? 1 : 0; }
    void setHold(int tool, int on) { mh[clampi(tool, 0, 4)] = on ? 1 : 0; }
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
        while (left > 0 && guard++ < 16) { const int b = sb; const double rate = RATES[clampi((int) jsround(p[K::bar1_rate + b * 2]), 0, 6)]; const int end = clampi((int) jsround(p[K::bar1_len + b * 2]), 1, 16) * 16; const double cpb = 64 * rate, to = sc + left * cpb; const int n = au ? 16 : dn[b];
            while (sp < n) { const int c = au ? sp * 16 : dots[b][sp]; if (c >= end || c > to) break; const int nx = sp + 1 < n ? (au ? (sp + 1) * 16 : dots[b][sp + 1]) : end; dot(p, b * 64 + sp, au ? sp : c >> 4, (std::min(nx, end) - c) / cpb * 60 / bpm, ! au); sp++; }
            if (to >= end) { left -= (end - sc) / cpb; sc = 0; sp = 0; sb = (b + 1) & 3; } else { sc = to; left = 0; } } }

    // ---- the slow part: once every 32 samples
    void control(const double* p) { const double dt = CT / sr;
        for (int t = 0; t < 5; ++t) { double x = p[K::tug_x + t * 2], y = p[K::tug_x + t * 2 + 1]; if (mon[t] && ! mh[t]) { mt[t] += dt; if (mt[t] >= mlen[t]) mt[t] -= mlen[t]; const double* m = mpts[t].data(); const int n = mn[t]; int i = 0; while (i < n - 1 && m[(i + 1) * 3] <= mt[t]) i++; const int j = std::min(n - 1, i + 1); const double t0 = m[i * 3], t1 = m[j * 3], f = t1 > t0 ? clamp((mt[t] - t0) / (t1 - t0), 0, 1) : 0; x = m[i * 3 + 1] + (m[j * 3 + 1] - m[i * 3 + 1]) * f; y = m[i * 3 + 2] + (m[j * 3 + 2] - m[i * 3 + 2]) * f; }
            tx[t] += (x - tx[t]) * 0.2; ty[t] += (y - ty[t]) * 0.2; }
        thp += 0.05 * std::pow(2, (p[K::throb_x] + 1) * 4) * dt; thp -= std::floor(thp); th = std::sin(TAU * thp) * p[K::throb_r];
        T = clamp(ty[0] + th * (0.5 + 0.5 * p[K::throb_y]) * 0.5, -1, 1);
        // stress builds as things are pulled and twisted, and leaks away; over the limit a connector gives again
        stress = stress * std::exp(-dt / 2.5) + std::fabs(T - pT) * 1.4 + std::fabs(tx[2] - pTw) * 0.9; pT = T; pTw = tx[2]; const double lim = clamp(0.75 - 0.5 * ty[3], 0.15, 1.2);
        if (stress > lim) { int any = 0; for (int i = 0; i < NV; ++i) { Voice& o = v[(size_t) i]; if (o.on && o.amp > 0.02) { crack(o, clamp(0.45 + 0.4 * stress, 0, 1) * (0.5 + 0.5 * o.vel), p, 0); if (ty[4] > -0.5) squeeze(o, 0.5 * o.vel, p, 0); any = 1; } } stress = any ? 0 : lim; }
        seqTick(p);
        int a2 = 0; for (int i = 0; i < NV; ++i) { Voice& o = v[(size_t) i]; if (! o.on) continue; o.age += CT; setVoice(o, p); a2++; if (! o.gate && o.amp < 1e-4) o.on = 0; if (o.age > sr * 0.2 && o.fol < 2e-5 && o.pv < 1e-3 && o.bi >= o.bn) o.on = 0; } act = a2;
        // the cavity's three resonances: after the note, the scale's root, or a fixed throat
        const int mode = (int) jsround(p[K::cav_mode]); const double mx = p[K::marrow_x], tilt = std::pow(2, (p[K::cav_tilt] - 0.5) * 2), base = mode == 0 ? lastF : mode == 1 ? 440 * std::pow(2, (jsround(p[K::seq_root]) - 69) / 12) : 0, q = 2 + 26 * p[K::cav_ring] * p[K::cav_ring];
        double fr[3]; if (mode == 2) { fr[0] = 420 * std::pow(2, mx * 1.2); fr[1] = 1150 * std::pow(2, mx * 0.8); fr[2] = 2600 * std::pow(2, mx * 0.4); } else { fr[0] = base * (mx < -0.33 ? 1 : 2); fr[1] = base * (mx > 0.33 ? 4 : 3); fr[2] = base * (5 + jsround(mx * 2)); }
        for (int i = 0; i < 3; ++i) { double f = fr[i] * tilt; if (! (f > 0)) f = 90; while (f > 7000) f *= 0.5; while (f < 90) f *= 2; fm[i].set(f, q, sr); fm[i + 3].set(f * (1 + 0.012 * p[K::cav_spread]), q, sr); }
        e[0] = p[K::cav_amount]; e[1] = 0.6 * p[K::cav_membrane]; e[2] = clamp(sr * (0.0035 + 0.006 * (1 - 0.5 * (mx + 1))), 8, 2000); e[3] = 0.72 * p[K::cav_tube]; e[4] = p[K::cav_air] * 0.05; e[5] = 1 - std::exp(-TAU * (18000 * std::pow(0.066, p[K::cav_dampen])) / sr); e[6] = p[K::cav_spread];
        const double my = p[K::marrow_y]; e[7] = 1 + 4 * std::max(0.0, my); e[8] = 1 / std::pow(e[7], 0.6); e[9] = my < 0 ? 1 - std::exp(-TAU * (16000 * std::pow(0.05, -my)) / sr) : 1;
        const double* Tt = TIS[clampi((int) jsround(p[K::tissue]), 0, 7)]; const double mr = p[K::marrow_r]; e[10] = Tt[9] * std::cos(mr * 1.5708) * 0.9; e[11] = Tt[8] * std::sin(mr * 1.5708) * 1.1; e[12] = 0.25 + 0.75 * p[K::tendons]; e[13] = p[K::coupling] * 0.02; e[14] = 0.16 * std::fabs(tx[2]) + 0.08 * std::max(0.0, ty[2]); e[15] = 0.03 * std::max(0.0, ty[2]) + 0.012 * std::max(0.0, T);
        e[16] = std::exp(-1 / (sr * (0.001 * std::pow(2, p[K::snap_x] * 5) + (1 - p[K::snap_r]) * 0.02))); e[17] = std::exp(-1 / (sr * 0.25 * std::pow(2, p[K::snap_y] * 2.5))); e[18] = 30 + 500 * p[K::ves_pulp];
        // swell: where the twelve stages sit, and how they move (a slow wave, a wander, or a ping from each hit)
        const double rate = p[K::sw_rate], mo = p[K::sw_motion], w1 = clamp(1 - std::fabs(mo - 0.5) * 2, 0, 1), w2 = clamp(mo * 2 - 1, 0, 1), w0 = clamp(1 - mo * 2, 0, 1); pph += rate * dt; pph -= std::floor(pph);
        prc -= rate * dt * 2; if (prc <= 0) { prc += 1; prt = rng.next() * 2 - 1; } prn += (prt - prn) * clamp(rate * dt * 6, 0, 1); ping *= std::exp(-dt * (2 + rate * 3));
        const double cen = 80 * std::pow(30, p[K::sw_colour]), dep = p[K::sw_depth] * 3;
        for (int c = 0; c < 2; ++c) { const double m = w0 * std::sin(TAU * (pph + c * 0.25 * e[6])) + w1 * prn * (c ? 0.8 : 1) + w2 * (ping * 2 - 0.6), f = clamp(cen * std::pow(2, dep * m * 0.5), 20, sr * 0.3), tn = std::tan(3.141592653589793 * f / sr); pa[c] = (tn - 1) / (tn + 1); }
        e[19] = p[K::sw_on] >= 0.5 ? p[K::sw_mix] : 0; e[20] = 0.72 * p[K::sw_glass]; e[21] = 1 - std::exp(-TAU * 3000 / sr);
        // wet: 48 bands opened by water that is made up here (rain, bubbles, a stream), not listened to
        e[22] = p[K::voc_on] >= 0.5 ? p[K::voc_mix] : 0; if (e[22] > 0) { const double sh = p[K::voc_shift]; if (std::fabs(sh - vsh) > 0.002) { vsh = sh; for (int b = 0; b < NB; ++b) vb[b].set(90 * std::pow(100, (double) b / (NB - 1)) * std::pow(2, sh * 0.5), 7, sr); }
            const double src = p[K::voc_source], wr = clamp(1 - src, 0, 1), wb = clamp(1 - std::fabs(src - 1), 0, 1), ws = clamp(src - 1, 0, 1), vr = 0.25 * std::pow(16, p[K::voc_rate]), dep2 = p[K::voc_depth]; vt += dt * vr;
            const double dk = std::exp(-dt / (0.012 + 0.05 * (1 - p[K::voc_rate]))); for (int b = 0; b < NB; ++b) ve[b] *= dk;
            if (wr > 0) { if (rng.next() < dt * 60 * vr) { const int b = (int) std::floor(NB * (1 - std::pow(rng.next(), 1.6))); ve[clampi(b, 0, NB - 1)] = 1; if (b > 0) ve[b - 1] = std::max(ve[b - 1], 0.5); if (b < NB - 1) ve[b + 1] = std::max(ve[b + 1], 0.5); } }
            for (int k = 0; k < 4; ++k) { const int o = k * 3; if (bub[o + 2] <= 0) { if (wb > 0) { if (rng.next() < dt * 9 * vr) { bub[o] = rng.next() * NB * 0.7; const double nu = 8 + 30 * rng.next(), de = 0.04 + 0.11 * rng.next(); bub[o + 1] = nu / de; bub[o + 2] = 1; } } } else { bub[o] += bub[o + 1] * dt; bub[o + 2] -= dt * 7; if (bub[o] >= NB) bub[o + 2] = 0; } }
            for (int b = 0; b < NB; ++b) { double bu = 0; for (int k = 0; k < 4; ++k) { const int o = k * 3; if (bub[o + 2] > 0) { const double d = b - bub[o]; bu += std::exp(-d * d * 0.35) * bub[o + 2]; } }
                vph[b] += dt * vr * TAU * (0.35 + 0.9 * std::fmod(b * 0.6180339, 1.0)); const double st = std::pow(0.5 + 0.5 * std::sin(vph[b]), 3) * 0.7 + std::pow(0.5 + 0.5 * std::sin(TAU * (b * 0.11 - vt * 0.7)), 2) * 0.6;
                const double env = clamp(wr * ve[b] + wb * std::min(1.0, bu) + ws * st, 0, 1.5), tg = (1 - dep2) + dep2 * env * 2.2; vd[b] = (tg - vg[b]) / CT; } }
        // crystal and skin
        e[23] = p[K::cry_on] >= 0.5 ? p[K::cry_mix] : 0; const double ctm = std::min((double) p[K::cry_time], (CB - 16384) / sr - 0.1); e[24] = ctm * sr; e[25] = std::pow(2, jsround(p[K::cry_pitch]) / 12); e[26] = p[K::cry_fb]; e[27] = 1 + std::floor(p[K::cry_crush] * p[K::cry_crush] * 23); e[28] = 1 - std::exp(-TAU * (6000 / (1 + ctm * 4)) / sr); e[29] = 0.0004 * ctm;
        const double cf = 200 * std::pow(25, p[K::cry_band]); cbp[0].set(cf, 1.2, sr); cbp[1].set(cf, 1.2, sr); cwob += dt * 0.7; e[30] = 1 + 0.0015 * std::sin(TAU * cwob) * (0.3 + ctm);
        e[31] = p[K::comb_on] >= 0.5 ? p[K::comb_mix] : 0; e[32] = clamp(sr / p[K::comb_tune], 4, 4090); e[33] = p[K::comb_fb]; e[34] = 1 - std::exp(-TAU * (14000 * std::pow(0.05, p[K::comb_damp])) / sr); e[35] = p[K::volume] * p[K::volume] * 1.5; }

    template <typename F> void process(const double* p, F* L, F* R, int n) { double sq = 0;
        for (int i = 0; i < n; ++i) { if (ct <= 0) { control(p); ct = CT; } ct--; double l = 0, r = 0;
            for (int vi = 0; vi < NV; ++vi) { Voice& o = v[(size_t) vi]; if (! o.on) continue;
                double ex = 0; if (o.ep < o.el) ex = o.ex[(size_t) o.ep++]; if (o.bow > 0) { o.es += 0.2 * ((rng.next() * 2 - 1) - o.es); ex += o.es * o.bow; }
                // connectors
                double imp = 0; if (o.bi < o.bn) { if (o.bc >= o.bt[o.bi]) { imp = o.ba[o.bi]; o.bi++; } o.bc++; } double bone = imp * 0.5; for (int k = 0; k < 3; ++k) { const double y = o.rc[k] * o.r1[k] - o.rr[k] * o.r2[k] + imp * o.rg[k] * (k == 0 ? 1 : k == 1 ? 0.6 : 0.4); o.r2[k] = o.r1[k]; o.r1[k] = y; bone += y * 0.35; }
                // vesicles
                double sac = 0; if (o.pv > 1e-4) { double x = (rng.next() * 2 - 1) * 0.35; if (rng.next() * sr < e[18] * o.pv) x += (rng.next() * 2 - 1) * 4; const double b1 = o.s1.run(x), b2 = o.s2.run(x); sac = (b1 + 0.6 * b2) * o.pv * 2.2; o.pv *= o.pd; }
                if (o.pop > 0) { o.popf += TAU * (70 + 350 * o.pop * o.pop) / sr; sac += std::sin(o.popf) * o.pop * 0.9 + (rng.next() * 2 - 1) * o.pop * o.pop * 0.3; o.pop -= 1 / (0.06 * sr); if (o.pop < 0) o.pop = 0; }
                if (o.dc < o.dn || o.dr > 1e-4) { if (o.dc < o.dn) { o.dt[o.dc]--; if (o.dt[o.dc] <= 0) { o.dc++; o.dr = 0.5 + 0.4 * rng.next(); o.drf = 0; } } if (o.dr > 1e-4) { o.drf += TAU * (900 + 1800 * o.dr) / sr; sac += std::sin(o.drf) * o.dr * 0.5; o.dr *= 0.9985; } }
                // tendons
                const int wp = o.wp; const double bend = 1 - e[15] * std::min(1.0, o.fol * 3); const double ysum = o.y[0] + o.y[1] + o.y[2], pr = o.y[1] * o.y[2] * 2; o.tw += 0.02 * (pr - o.tw); const double tw = clamp(pr - o.tw, -0.4, 0.4); double str = 0;
                for (int s = 0; s < NS; ++s) { const double d = o.d[s] * (s == 1 ? 1 : bend), ri = wp - d + BS; const int i0 = (int) std::floor(ri); const double frc = ri - i0; double* b = o.buf[s].data(); const double x = b[i0 & BM] + (b[(i0 + 1) & BM] - b[i0 & BM]) * frc; o.lp[s] += o.g * (x - o.lp[s]); const double a = o.apc, y = a * o.lp[s] + o.apx[s] - a * o.ap[s]; o.apx[s] = o.lp[s]; o.ap[s] = y; o.y[s] = y;
                    b[wp] = clamp((y * (1 - 2 * e[13]) - (ysum - o.y[s]) * e[13]) * o.fb + (ex + imp * 0.3) * (s == 0 ? 1 : s == 1 ? 0.8 : 0.6 * e[12]) + (s == 0 ? e[14] * tw : 0), -3, 3); str += y * (s == 2 ? e[12] : 1); }
                o.wp = (wp + 1) & BM;
                if (o.gate) o.amp = 1 - (1 - o.amp) * e[16]; else o.amp *= e[17];
                const double out = (str * 0.5 + bone * e[10] + sac * e[11]) * o.amp; o.fol += 0.002 * (std::fabs(str) - o.fol); const double pn = o.pan * e[6]; l += out * (1 - pn); r += out * (1 + pn); }
            // marrow: density, then the cavity
            if (e[7] > 1.001) { l = tanhx(l * e[7]) * e[8]; r = tanhx(r * e[7]) * e[8]; } dl[0] += e[9] * (l - dl[0]); dl[1] += e[9] * (r - dl[1]); if (e[9] < 1) { l = dl[0]; r = dl[1]; }
            const double am = e[0]; if (am > 0.001) { double wl = fm[0].run(l) * fm[0].k; wl += fm[1].run(l) * fm[1].k * 0.8; wl += fm[2].run(l) * fm[2].k * 0.6; double wr = fm[3].run(r) * fm[3].k; wr += fm[4].run(r) * fm[4].k * 0.8; wr += fm[5].run(r) * fm[5].k * 0.6; l += am * (wl * 1.6 - l * 0.35); r += am * (wr * 1.6 - r * 0.35); }
            const int ai = api; const double g1 = e[1]; if (g1 > 0.001) { for (int c = 0; c < 2; ++c) { double x = c ? r : l; for (int k = 0; k < 2; ++k) { double* b = apb[c * 2 + k].data(); const int dly = k ? (c ? 353 : 337) : (c ? 127 : 113); const double z = b[(ai - dly) & 1023], w = x + g1 * z; b[ai] = w; x = z - g1 * w; } if (c) r = x; else l = x; } } api = (ai + 1) & 1023;
            if (e[3] > 0.001) { for (int c = 0; c < 2; ++c) { double* b = tb[c].data(); const double d = e[2] * (c ? 1 + 0.07 * e[6] : 1), ri = ai - d + 4096; const int i0 = (int) std::floor(ri); const double frc = ri - i0, z = b[i0 & 2047] + (b[(i0 + 1) & 2047] - b[i0 & 2047]) * frc; tl[c] += 0.45 * (z - tl[c]); const double x = (c ? r : l) + e[3] * tl[c]; b[ai & 2047] = x; if (c) r = x; else l = x; } } else { tb[0][(size_t) (ai & 2047)] = l; tb[1][(size_t) (ai & 2047)] = r; }
            fs[0] += 0.01 * (std::fabs(l) + std::fabs(r) - fs[0]); fs[1] += 0.0004 * (std::fabs(l) + std::fabs(r) - fs[1]); if (fs[0] > fs[1] * 2.2 + 0.01 && ping < 0.5) ping = 1;
            if (e[4] > 0) { const double a = e[4] * fs[0]; l += (rng.next() * 2 - 1) * a; r += (rng.next() * 2 - 1) * a; }
            fl[0] += e[5] * (l - fl[0]); fl[1] += e[5] * (r - fl[1]); l = fl[0]; r = fl[1];
            // swell
            if (e[19] > 0.001) { for (int c = 0; c < 2; ++c) { double* z = pz[c]; const double a = pa[c]; double x = (c ? r : l) + pfb[c] * e[20]; for (int k = 0; k < 12; ++k) { const double y = a * x + z[k]; z[k] = x - a * y; x = y; } pfl[c] += e[21] * (x - pfl[c]); pfb[c] = tanhx(pfl[c]); const double dry = c ? r : l, o2 = dry + e[19] * 0.5 * (x - dry); if (c) r = o2; else l = o2; } }
            // wet
            if (e[22] > 0.001) { const double m = (l + r) * 0.5; double wl = 0, wr = 0; for (int b = 0; b < NB; ++b) { vg[b] += vd[b]; const double y = vb[b].run(m) * vg[b]; if (b & 1) { wl += y * 0.35; wr += y; } else { wl += y; wr += y * 0.35; } } l = l * (1 - e[22] * 0.6) + wl * 0.11 * e[22]; r = r * (1 - e[22] * 0.6) + wr * 0.11 * e[22]; }
            // crystal
            if (e[23] > 0.001) { cph += (1 - e[25] * e[30]) / (0.08 * sr); cph -= std::floor(cph); const double p1 = cph, p2 = p1 < 0.5 ? p1 + 0.5 : p1 - 0.5, w1 = std::sin(3.141592653589793 * p1), w2 = std::sin(3.141592653589793 * p2), G = 0.08 * sr; if (++chc >= e[27]) chc = 0;
                for (int c = 0; c < 2; ++c) { double* b = cb[c].data(); const double r1 = cw - (e[24] + G * p1) + CB, r2 = cw - (e[24] + G * p2) + CB; const int i1 = (int) std::floor(r1), i2 = (int) std::floor(r2); const double f1 = r1 - i1, f2 = r2 - i2; double y = (b[i1 & CM] + (b[(i1 + 1) & CM] - b[i1 & CM]) * f1) * w1 * w1 + (b[i2 & CM] + (b[(i2 + 1) & CM] - b[i2 & CM]) * f2) * w2 * w2;
                    y = cbp[c].run(y) * 1.2; if (chc == 0) ch[c] = y; y = ch[c]; cl[c] += e[28] * (tanhx(y * 1.5) / 1.5 + (rng.next() * 2 - 1) * e[29] - cl[c]); y = cl[c]; const double x = c ? r : l; b[cw] = x + e[26] * y; if (c) r = x + e[23] * y; else l = x + e[23] * y; } cw = (cw + 1) & CM; }
            // skin
            if (e[31] > 0.001) { for (int c = 0; c < 2; ++c) { double* b = kb[c].data(); const double ri = kw - e[32] * (c ? 1.003 : 1) + 8192; const int i0 = (int) std::floor(ri); const double frc = ri - i0, z = b[i0 & 4095] + (b[(i0 + 1) & 4095] - b[i0 & 4095]) * frc; kl[c] += e[34] * (z - kl[c]); const double x = c ? r : l, y = x + e[33] * kl[c]; b[kw] = tanhx(y); const double o2 = x + e[31] * 0.6 * (y * 0.6 - x); if (c) r = o2; else l = o2; } kw = (kw + 1) & 4095; }
            l *= e[35]; r *= e[35]; l = l > 0.8 ? 0.8 + 0.2 * tanhx((l - 0.8) * 5) : l < -0.8 ? -0.8 + 0.2 * tanhx((l + 0.8) * 5) : l; r = r > 0.8 ? 0.8 + 0.2 * tanhx((r - 0.8) * 5) : r < -0.8 ? -0.8 + 0.2 * tanhx((r + 0.8) * 5) : r;
            if (! (l == l) || ! (r == r)) { l = 0; r = 0; panic(); flush(); } L[i] = (F) l; R[i] = (F) r; sq += l * l + r * r; }
        rms += 0.3 * (std::sqrt(sq / (2 * n + 1e-9)) - rms); }

    void viz(Viz& o) const { double pv = 0; for (const auto& x : v) if (x.on && x.pv > pv) pv = x.pv; const double lim = clamp(0.75 - 0.5 * ty[3], 0.15, 1.2);
        o.rms = rms; o.act = act; o.stress = clamp(stress / lim, 0, 1); o.snaps = snaps; o.pops = pops; o.snapF = snapF; o.T = T; o.th = th; o.pv = pv; o.ping = ping; for (int i = 0; i < 5; ++i) { o.tx[i] = tx[i]; o.ty[i] = ty[i]; o.mon[i] = mon[i]; o.mt[i] = mt[i]; }
        o.sb = sb; o.sc = sc; o.si = si; o.sstep = sstep; o.run = srun; for (int i = 0; i < NB; ++i) o.bands[i] = (float) vg[i]; for (int i = 0; i < 256; ++i) { o.ph[i] = sgot[i] ? sdeg[i] : -100; o.on[i] = (unsigned char) son[i]; } }

    double sr = 48000; Rng rng, srng; std::vector<Voice> v; int ct = 0, tr = 0;
    double tx[5] {}, ty[5] {}, mlen[5] {}, mt[5] {}; int mn[5] {}, mon[5] {}, mh[5] {}; std::vector<double> mpts[5];
    double thp = 0, th = 0, T = 0, pT = 0, pTw = 0, stress = 0; int snaps = 0, pops = 0; double snapF = 0, lastF = 220, rms = 0; int act = 0;
    Svf fm[6]; std::vector<double> apb[4]; int api = 0; std::vector<double> tb[2]; double tl[2] {}, dl[2] {}, fl[2] {}, fs[2] {};
    double pz[2][12] {}, pfb[2] {}, pfl[2] {}, pph = 0, prn = 0, prt = 0, prc = 0, ping = 0, pa[2] {};
    Svf vb[NB]; double ve[NB] {}, vg[NB] {}, vd[NB] {}, vph[NB] {}, bub[12] {}, vsh = 99, vt = 0;
    std::vector<double> cb[2]; int cw = 0; double cph = 0; Svf cbp[2]; double ch[2] {}; int chc = 0; double cl[2] {}, cwob = 0; std::vector<double> kb[2]; int kw = 0; double kl[2] {};
    int dots[4][64] {}, dn[4] {}, sb = 0; double sc = 0; int sp = 0, srun = 0; double hostBpm = 0; int hostOn = 0; int sdeg[256] {}, son[256] {}, svel[256] {}, srat[256] {}; double smic[256] {}; int sgot[256] {}, slast = 0;
    double qt[QN] {}; int qk[QN] {}, qn[QN] {}; double qv[QN] {}; int qc = 0, snote = -1, si = -1, sstep = 0;
    double e[40] {};
};
}
