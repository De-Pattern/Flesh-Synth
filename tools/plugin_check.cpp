// Runs the plugin's processor with no window: host automation, a taught MIDI control, recorded motion, the drawn sequence on its
// own tempo and on the host's, and the state round trip.
#include "../Source/Plugin/PluginProcessor.h"
#include <iostream>
juce::AudioProcessor* JUCE_CALLTYPE createPluginFilter();
static int fails = 0;
static void check(bool ok, const juce::String& what) { std::cout << (ok ? "ok    " : "FAIL  ") << what << "\n"; if (! ok) ++fails; }
static double run(FleshProcessor& p, int blocks, juce::MidiBuffer* first = nullptr) { juce::AudioBuffer<float> b(2, 256); double sum = 0; juce::MidiBuffer none;
    for (int i = 0; i < blocks; ++i) { b.clear(); p.processBlock(b, i == 0 && first ? *first : none); none.clear(); for (int s = 0; s < 256; ++s) sum += b.getSample(0, s) * b.getSample(0, s); p.serviceControls(); }
    return std::sqrt(sum / (blocks * 256.0)); }
static juce::var msg(const juce::String& json) { return juce::JSON::parse(json); }
static void set(FleshProcessor& p, const char* id, float v) { p.handleUiMessage(msg(juce::String("{\"type\":\"set\",\"id\":\"") + id + "\",\"v\":" + juce::String(v) + "}")); }
static std::unique_ptr<FleshProcessor> make() { std::unique_ptr<FleshProcessor> p(dynamic_cast<FleshProcessor*>(createPluginFilter())); p->setPlayConfigDetails(0, 2, 48000, 256); p->prepareToPlay(48000, 256); return p; }
struct Host : juce::AudioPlayHead { double ppq = 0, bpm = 120; bool playing = false;
    juce::Optional<PositionInfo> getPosition() const override { PositionInfo i; i.setPpqPosition(ppq); i.setBpm(bpm); i.setIsPlaying(playing); return i; } };
static flesh::Viz viz(FleshProcessor& p) { flesh::Viz v; p.readViz(v); return v; }

int main() {
    juce::ScopedJuceInitialiser_GUI init; auto p = make(); using namespace flesh;
    check(p->getParameters().size() == kNumParams, juce::String((int) kNumParams) + " host parameters");
    set(*p, "snap.y", 0.8f);
    juce::MidiBuffer on; on.addEvent(juce::MidiMessage::noteOn(1, 45, 0.9f), 0); on.addEvent(juce::MidiMessage::noteOn(1, 52, 0.9f), 100);
    const double open = run(*p, 100, &on); check(open > 0.005, "sounds: rms " + juce::String(open, 4)); check(viz(*p).act == 2, "two voices sounding");

    // host automation: the volume all the way down
    auto* vol = p->getParameters()[K::volume]; vol->setValueNotifyingHost(0.0f); const double shut = run(*p, 40); check(shut < open * 0.05, "automating the volume shuts it: rms " + juce::String(shut, 5)); vol->setValueNotifyingHost(0.8f);

    // MIDI learn: teach cc 74 to the cavity amount, then move it
    p->handleUiMessage(msg(R"({"type":"learn","id":"cav.amount"})")); juce::MidiBuffer cc; cc.addEvent(juce::MidiMessage::controllerEvent(1, 74, 127), 0); run(*p, 30, &cc);
    check(p->learned.load() == K::cav_amount, "cc 74 was taught to cav.amount"); check(std::abs(p->value(K::cav_amount) - 1.0f) < 0.01f, "moving cc 74 moves it: " + juce::String(p->value(K::cav_amount), 3));
    juce::MidiBuffer cc2; cc2.addEvent(juce::MidiMessage::controllerEvent(1, 74, 0), 0); run(*p, 30, &cc2); check(p->value(K::cav_amount) < 0.01f, "and back down");

    // a recorded tug, with no window anywhere: the tension follows it, connectors give again, the parameter under it stays
    p->handleUiMessage(msg(R"({"type":"ribs","mask":[0,0,1,0,0,1,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0],"u":[0,0,0.4,0,0,0.7],"bx":[0,0,0,0,0,0.5],"by":[0,0,0.8,0,0,-0.6],"quiet":0})")); run(*p, 4); check(viz(*p).fires == 2, "two ribs broken by hand crack at once: " + juce::String(viz(*p).fires));
    const int snaps0 = viz(*p).fires;
    p->handleUiMessage(msg(R"({"type":"motion","tool":0,"len":1.2,"pts":[[0,0,-1],[0.3,0,1],[0.6,0,-1],[0.9,0,1],[1.2,0,-1]]})"));
    double lo = 9, hi = -9; for (int i = 0; i < 80; ++i) { run(*p, 4); const auto v = viz(*p); lo = std::min(lo, v.ty[0]); hi = std::max(hi, v.ty[0]); }
    check(viz(*p).mon[0] == 1 && hi > 0.6 && lo < -0.6, "a recorded pull bends it with no window: " + juce::String(lo, 2) + " to " + juce::String(hi, 2));
    check(viz(*p).fires > snaps0, "and the liquid crosses the opened breaks meanwhile: " + juce::String(viz(*p).fires - snaps0) + " times");
    check(std::abs(p->value(K::pull_y)) < 1e-6f, "the parameter under the motion stays where it was");
    set(*p, "pull.y", 0.5f); p->handleUiMessage(msg(R"({"type":"hold","tool":0,"on":1})")); run(*p, 40); check(std::abs(viz(*p).ty[0] - 0.5) < 0.05, "holding the tool takes over from its motion");
    p->handleUiMessage(msg(R"({"type":"hold","tool":0,"on":0})")); p->handleUiMessage(msg(R"({"type":"motion","tool":0,"len":0,"pts":[]})")); set(*p, "pull.y", 0); run(*p, 40); check(viz(*p).mon[0] == 0 && std::abs(viz(*p).ty[0]) < 0.05, "clearing it stops it");
    juce::MidiBuffer off; off.addEvent(juce::MidiMessage::allNotesOff(1), 0); run(*p, 4, &off);

    // the sequence, running with no window: its own tempo, three dots in bar one
    p->handleUiMessage(msg(R"({"type":"dots","bar":0,"cells":[0,96,96,200,999]})")); set(*p, "seq.run", 1); const double sq = run(*p, 2400);
    check(viz(*p).sstep > 8 && sq > 0.003, "the sequence plays with no window: " + juce::String(viz(*p).sstep) + " dots reached, rms " + juce::String(sq, 4));
    check(viz(*p).ph[0] > -99 && viz(*p).ph[2] > -99 && viz(*p).ph[3] == -100, "bar one has three dots decided, no fourth");
    // on the host's clock: stopped while the host is stopped, running while it plays
    Host host; p->setPlayHead(&host); set(*p, "seq.clock", 1); run(*p, 20); const int s0 = viz(*p).sstep; run(*p, 200); check(viz(*p).sstep == s0, "following the host, it waits while the host is stopped");
    host.playing = true; host.bpm = 180; run(*p, 1500); check(viz(*p).sstep > s0 + 8, "and runs while the host plays: " + juce::String(viz(*p).sstep - s0) + " dots");
    host.playing = false; run(*p, 10); set(*p, "seq.run", 0); set(*p, "seq.clock", 0); p->setPlayHead(nullptr);

    // the state: parameters, dots, motion, controls and the name survive a save and a load into a fresh instance
    set(*p, "tissue", 6); set(*p, "cry.time", 0.77f); set(*p, "bar3.len", 9); p->handleUiMessage(msg(R"({"type":"name","name":"Gristle"})"));
    p->handleUiMessage(msg(R"({"type":"motion","tool":2,"len":0.9,"pts":[[0,-1,0],[0.3,1,0],[0.6,-1,0],[0.9,1,0]]})")); run(*p, 4);
    p->handleUiMessage(msg(R"({"type":"slice","i":1})")); run(*p, 4); check(viz(*p).pops == 1 && viz(*p).og[1] > 0.5, "a sliced organ sounds");
    juce::MemoryBlock mb; p->getStateInformation(mb); auto q = make(); q->setStateInformation(mb.getData(), (int) mb.getSize()); run(*q, 4);
    check(std::abs(q->value(K::tissue) - 6) < 1e-6f && std::abs(q->value(K::cry_time) - 0.77f) < 1e-3f && std::abs(q->value(K::bar3_len) - 9) < 1e-6f, "parameters come back");
    const auto st = q->fullState();
    check(st["dots"][0].size() == 3 && int(st["dots"][0][1]) == 96, "the dots come back"); check(st["motion"][2].isObject() && st["motion"][2]["pts"].size() == 4 && ! st["motion"][0].isObject(), "the recorded motion comes back");
    check(int(st["cc"]["cav.amount"]) == 74, "the taught control comes back"); check(st["name"].toString() == "Gristle", "the name comes back"); check(viz(*q).mon[2] == 1, "and the motion is playing again");
    check(int(st["body"]["ribs"][2]) == 1 && int(st["body"]["ribs"][3]) == 0 && std::abs(double(st["body"]["ribU"][5]) - 0.7) < 1e-6 && std::abs(double(st["body"]["by"][5]) + 0.6) < 1e-6 && std::abs(double(st["body"]["bx"][5]) - 0.5) < 1e-6, "what was broken, and how far it was pulled open, comes back"); check(q->engine.nrib == 2 && std::abs(q->engine.rby[2] - 0.8) < 1e-6, "and the engine has it");
    // nothing broken at the extremes
    for (int i = 0; i < kNumParams; ++i) q->getParameters()[i]->setValueNotifyingHost(1.0f); q->getParameters()[K::seq_clock]->setValueNotifyingHost(0.0f);
    juce::MidiBuffer many; for (int n = 0; n < 12; ++n) many.addEvent(juce::MidiMessage::noteOn(1, 36 + n * 5, 1.0f), n * 10); { juce::AudioBuffer<float> b(2, 256); bool bad = false; float pk = 0; for (int i = 0; i < 600; ++i) { b.clear(); q->processBlock(b, many); many.clear(); for (int s = 0; s < 256; ++s) { const float x = b.getSample(0, s); if (! (x == x)) bad = true; pk = std::max(pk, std::abs(x)); } } check(! bad && pk <= 1.001f, "every parameter at its top: bounded, peak " + juce::String(pk, 3)); }
    for (int i = 0; i < kNumParams; ++i) q->getParameters()[i]->setValueNotifyingHost(0.0f); { juce::AudioBuffer<float> b(2, 256); juce::MidiBuffer m; m.addEvent(juce::MidiMessage::noteOn(1, 60, 1.0f), 0); bool bad = false; for (int i = 0; i < 200; ++i) { b.clear(); q->processBlock(b, m); m.clear(); for (int s = 0; s < 256; ++s) if (! (b.getSample(0, s) == b.getSample(0, s))) bad = true; } check(! bad, "every parameter at its bottom: no broken samples"); }
    std::cout << (fails ? juce::String(fails) + " FAILED" : juce::String("all passed")) << "\n"; return fails ? 1 : 0;
}
