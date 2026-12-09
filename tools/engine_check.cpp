// Renders the scenes tools/engine_check.js wrote with the C++ engine, for that script to compare with the page's engine.
//   flesh_engine_check DIR   reads DIR/scene_N.txt, writes DIR/scene_N.cpp.f32 (stereo, interleaved) and DIR/scene_N.cpp.txt
#include "../Source/Engine/FleshEngine.h"
#include <cstdio>
#include <fstream>
#include <memory>
#include <sstream>
#include <string>
using namespace flesh;
int main(int argc, char** argv) {
    if (argc < 2) { std::printf("usage: flesh_engine_check DIR\n"); return 2; }
    const std::string dir = argv[1]; int scenes = 0;
    for (int i = 0;; ++i) {
        std::ifstream in(dir + "/scene_" + std::to_string(i) + ".txt"); if (! in) break;
        auto e = std::make_unique<Flesh>(); e->prepare(48000, 12345u);
        double p[kNumParams]; for (int k = 0; k < kNumParams; ++k) p[k] = paramDefs()[k].def; int blocks = 0; struct Ev { int b; std::string what; double n, v; }; std::vector<Ev> ev; std::string line;
        while (std::getline(in, line)) { std::istringstream ls(line); std::string key; ls >> key;
            if (key == "blocks") ls >> blocks;
            else if (key == "p") { for (int k = 0; k < kNumParams; ++k) ls >> p[k]; }
            else if (key == "dots") { int b; ls >> b; std::vector<int> c; int x; while (ls >> x) c.push_back(x); e->setDots(b, c.data(), (int) c.size()); }
            else if (key == "motion") { int t; double len; ls >> t >> len; std::vector<double> c; double x; while (ls >> x) c.push_back(x); e->setMotion(t, len, c.data(), (int) c.size() / 3); }
            else if (key == "ev") { Ev q; ls >> q.b >> q.what >> q.n >> q.v; ev.push_back(q); } }
        std::vector<float> out((size_t) blocks * 256); float L[128], R[128]; size_t k = 0;
        for (int b = 0; b < blocks; ++b) { while (k < ev.size() && ev[k].b <= b) { const Ev& q = ev[k++];
                if (q.what == "set") p[(int) q.n] = q.v; else if (q.what == "on") e->noteOn((int) q.n, q.v, p, 0); else if (q.what == "off") e->noteOff((int) q.n); else if (q.what == "tr") e->transpose((int) q.n); else if (q.what == "rs") e->seqReset(); else if (q.what == "mut") e->seqMutate(p); else if (q.what == "new") e->seqNew(); else if (q.what == "host") e->setHost(q.n, q.v > 0.5);
                else if (q.what == "ribs" || q.what == "ribsq") { int m[NR]; double bx[NR], by[NR]; for (int j = 0; j < NR; ++j) { m[j] = ((long) q.n >> j) & 1; bx[j] = ((j * 5) % 5 - 2) * 0.5; by[j] = (j % 3 == 0 ? -1 : 1) * q.v; } e->setRibs(m, bx, by, q.what == "ribs" ? p : nullptr); } else if (q.what == "slice") e->slice(q.n); }
            e->process(p, L, R, 128); for (int s = 0; s < 128; ++s) { out[((size_t) b * 128 + (size_t) s) * 2] = L[s]; out[((size_t) b * 128 + (size_t) s) * 2 + 1] = R[s]; } }
        std::ofstream(dir + "/scene_" + std::to_string(i) + ".cpp.f32", std::ios::binary).write((const char*) out.data(), (std::streamsize) (out.size() * 4));
        std::ofstream(dir + "/scene_" + std::to_string(i) + ".cpp.txt") << e->sstep << " " << e->fires << " " << e->pops << "\n"; ++scenes; }
    std::printf("rendered %d scenes\n", scenes); return scenes ? 0 : 1;
}
