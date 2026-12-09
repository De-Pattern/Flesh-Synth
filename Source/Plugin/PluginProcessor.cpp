#include "PluginProcessor.h"
#include "PluginEditor.h"

using namespace flesh;
static float num(const juce::var& v, float fallback = 0) {
    if (v.isBool()) return v ? 1.f : 0.f;
    if (v.isInt() || v.isInt64() || v.isDouble()) return float(double(v));
    return fallback;
}
namespace {
juce::NormalisableRange<float> rangeFor(const ParamDef& d) {
    if (d.kind == kStep) return { d.mn, d.mx, 1.0f };
    if (d.kind == kLog) return { d.mn, d.mx,
        [](float a, float b, float t) { return a * std::pow(b / a, t); },
        [](float a, float b, float v) { return std::log(juce::jlimit(a, b, v) / a) / std::log(b / a); } };
    return { d.mn, d.mx };
}
juce::var dotsToVar(const int* c, int n) { juce::Array<juce::var> a; for (int i = 0; i < n; ++i) a.add(c[i]); return juce::var(a); }
}

int FleshProcessor::indexOf(const juce::String& id) { const auto* d = paramDefs(); for (int i = 0; i < kNumParams; ++i) if (id == d[i].id) return i; return -1; }

FleshProcessor::FleshProcessor() : AudioProcessor(BusesProperties().withOutput("Output", juce::AudioChannelSet::stereo(), true)) {
    const auto* d = paramDefs();
    for (int i = 0; i < kNumParams; ++i) { auto* p = new juce::AudioParameterFloat(juce::ParameterID { d[i].id, 1 }, d[i].name, rangeFor(d[i]), d[i].def); params[(size_t) i] = p; addParameter(p); }
    motPend.reset(new Motion[kTools]);
    for (auto& c : ccMap) c = -1; for (auto& c : ccPending) c = -1.0f;
    engine.prepare(rate, (uint32_t) juce::Random::getSystemRandom().nextInt() | 1u);
    for (int b = 0; b < 4; ++b) { engine.setDots(b, DOTS0[b], DOTS0_N[b]); dotsVar[b] = dotsToVar(DOTS0[b], DOTS0_N[b]); dotsN[b] = DOTS0_N[b]; for (int i = 0; i < DOTS0_N[b]; ++i) dotsPend[b][i] = DOTS0[b][i]; }
    startTimerHz(60);
}
FleshProcessor::~FleshProcessor() { stopTimer(); }

void FleshProcessor::prepareToPlay(double sampleRate, int) {
    rate = sampleRate; engine.prepare(sampleRate, (uint32_t) juce::Random::getSystemRandom().nextInt() | 1u);
    // the engine starts empty: hand it the sequence and the motion again
    const juce::SpinLock::ScopedLockType l(pLock); for (int b = 0; b < 4; ++b) dotsDirty[b] = true; for (int t = 0; t < kTools; ++t) motDirty[t] = true; bodyDirty = 2; pDirty = true; }
bool FleshProcessor::isBusesLayoutSupported(const BusesLayout& layouts) const { return layouts.getMainOutputChannelSet() == juce::AudioChannelSet::stereo(); }

void FleshProcessor::pushEvent(int type, int note, float v) {
    const auto scope = evFifo.write(1);
    if (scope.blockSize1 > 0) evBuf[scope.startIndex1] = { type, note, v }; else if (scope.blockSize2 > 0) evBuf[scope.startIndex2] = { type, note, v };
}

// v is in the parameter's own units. A move from the window is wrapped in a gesture, which the timer closes once the moving stops,
// so a host recording automation sees one touch for one drag.
void FleshProcessor::setParam(int i, float v, bool gesture) {
    if (i < 0 || i >= kNumParams) return; auto* p = params[(size_t) i];
    if (gesture) { if (! inGesture[i]) { p->beginChangeGesture(); inGesture[i] = true; } lastSet[i] = juce::Time::getMillisecondCounter(); }
    p->setValueNotifyingHost(p->convertTo0to1(juce::jlimit(p->range.start, p->range.end, v)));
}

// 60 times a second, on the message thread: MIDI controls that moved, and gestures that have gone quiet
void FleshProcessor::serviceControls() {
    const auto now = juce::Time::getMillisecondCounter();
    for (int i = 0; i < kNumParams; ++i) {
        const float c = ccPending[i].exchange(-1.0f);
        if (c >= 0) { auto* p = params[(size_t) i]; p->setValueNotifyingHost(p->convertTo0to1(p->convertFrom0to1(c))); }
        if (inGesture[i] && now - lastSet[i] > 400) { params[(size_t) i]->endChangeGesture(); inGesture[i] = false; }
    }
}

// one bar's dots: up to 64 places out of 256
void FleshProcessor::setDots(int bar, const juce::var& cells) {
    if (bar < 0 || bar > 3) return; int c[64]; int n = 0;
    if (auto* a = cells.getArray()) for (int i = 0; i < a->size() && n < 64; ++i) { const int x = int(num(a->getReference(i), -1)); if (x < 0 || x > 255) continue; bool dup = false; for (int k = 0; k < n; ++k) if (c[k] == x) dup = true; if (! dup) c[n++] = x; }
    std::sort(c, c + n);
    { const juce::SpinLock::ScopedLockType l(pLock); for (int i = 0; i < n; ++i) dotsPend[bar][i] = c[i]; dotsN[bar] = n; dotsDirty[bar] = true; pDirty = true; }
    const juce::ScopedLock l(stateLock); dotsVar[bar] = dotsToVar(c, n);
}

// m is { len: seconds, pts: [[t, x, y], ...] }; anything else clears the tool's motion
void FleshProcessor::setMotion(int tool, const juce::var& m) {
    if (tool < 0 || tool >= kTools) return;
    auto mo = std::make_unique<Motion>(); juce::var kept;
    if (auto* a = m["pts"].getArray()) { const double len = num(m["len"]);
        if (len > 0.05 && a->size() > 3) { const int total = a->size(), stride = (total + kMaxPts - 1) / kMaxPts; juce::Array<juce::var> pts;
            for (int i = 0; i < total && mo->n < kMaxPts; i += stride) { const auto& p = a->getReference(i); if (auto* q = p.getArray(); q != nullptr && q->size() >= 3) {
                const double t = juce::jlimit(0.0, len, (double) num(q->getReference(0))), x = juce::jlimit(-1.0, 1.0, (double) num(q->getReference(1))), y = juce::jlimit(-1.0, 1.0, (double) num(q->getReference(2)));
                mo->pts[mo->n * 3] = t; mo->pts[mo->n * 3 + 1] = x; mo->pts[mo->n * 3 + 2] = y; ++mo->n; pts.add(juce::Array<juce::var> { std::round(t * 1000) / 1000.0, std::round(x * 10000) / 10000.0, std::round(y * 10000) / 10000.0 }); } }
            if (mo->n > 3) { mo->len = len; auto* o = new juce::DynamicObject(); o->setProperty("len", std::round(len * 1000) / 1000.0); o->setProperty("pts", pts); kept = juce::var(o); } else mo->n = 0; } }
    { const juce::SpinLock::ScopedLockType l(pLock); motPend[tool] = *mo; motDirty[tool] = true; pDirty = true; }
    { const juce::ScopedLock l(stateLock); motionVar[tool] = kept; }
}

// which ribs are broken, and how far each break has been pulled open. The window keeps the picture; the engine needs only this.
// A rib broken by hand cracks at once; one that comes with a loaded sound or a project does not.
void FleshProcessor::setBody(const juce::var& mask, const juce::var& where, const juce::var& bx, const juce::var& by, bool quiet) {
    const int n = (int) flesh::NR; int m[flesh::NR] {}; double x[flesh::NR] {}, y[flesh::NR] {}; juce::Array<juce::var> km, ku, kx, ky;
    auto r3 = [] (double v) { return std::round(v * 1000) / 1000.0; };
    if (auto* a = mask.getArray()) for (int i = 0; i < n && i < a->size(); ++i) m[i] = num(a->getReference(i)) > 0.5f ? 1 : 0;
    if (auto* a = bx.getArray()) for (int i = 0; i < n && i < a->size(); ++i) x[i] = m[i] ? juce::jlimit(-1.0, 1.0, (double) num(a->getReference(i))) : 0.0;
    if (auto* a = by.getArray()) for (int i = 0; i < n && i < a->size(); ++i) y[i] = m[i] ? juce::jlimit(-1.0, 1.0, (double) num(a->getReference(i))) : 0.0;
    for (int i = 0; i < n; ++i) { km.add(m[i]); kx.add(r3(x[i])); ky.add(r3(y[i])); }
    if (auto* a = where.getArray()) for (int i = 0; i < n && i < a->size(); ++i) ku.add(r3(juce::jlimit(0.0, 1.0, (double) num(a->getReference(i)))));
    { const juce::SpinLock::ScopedLockType l(pLock); for (int i = 0; i < n; ++i) { ribPend[i] = m[i]; rbxPend[i] = x[i]; rbyPend[i] = y[i]; } if (! (quiet && bodyDirty == 1)) bodyDirty = quiet ? 2 : 1; pDirty = true; }
    const juce::ScopedLock l(stateLock); ribsVar = km; ribUVar = ku; rbxVar = kx; rbyVar = ky;
}

void FleshProcessor::handleUiMessage(const juce::var& m) {
    const juce::String type = m["type"].toString();
    if (type == "set") setParam(indexOf(m["id"].toString()), num(m["v"]), true);
    else if (type == "on") pushEvent(evOn, int(num(m["n"])), num(m["v"], 0.8f));
    else if (type == "off") pushEvent(evOff, int(num(m["n"])));
    else if (type == "panic") pushEvent(evPanic);
    else if (type == "tr") pushEvent(evTr, int(num(m["n"])));
    else if (type == "rs") pushEvent(evSeqReset);
    else if (type == "seqNew") pushEvent(evSeqNew);
    else if (type == "seqMut") pushEvent(evSeqMut);
    else if (type == "dots") setDots(int(num(m["bar"], -1)), m["cells"]);
    else if (type == "motion") setMotion(int(num(m["tool"], -1)), m);
    else if (type == "ribs") setBody(m["mask"], m["u"], m["bx"], m["by"], num(m["quiet"]) > 0.5f);
    else if (type == "slice") slicePend[juce::jlimit(0, (int) flesh::NO - 1, int(num(m["i"])))].fetch_add(1);
    else if (type == "hold") { const int t = int(num(m["tool"], -1)); if (t >= 0 && t < kTools) { if (num(m["on"]) > 0.5f) motHold |= (1 << t); else motHold &= ~(1 << t); } }
    else if (type == "name") { const juce::ScopedLock l(stateLock); soundName = m["name"].toString().substring(0, 60); }
    else if (type == "learn") learnTarget = indexOf(m["id"].toString());
    else if (type == "forget") { const int i = indexOf(m["id"].toString()); for (auto& c : ccMap) if (i < 0 || c.load() == i) c = -1; }
}

juce::var FleshProcessor::ccMapVar() { auto* o = new juce::DynamicObject(); const auto* d = paramDefs(); for (int c = 0; c < 128; ++c) { const int i = ccMap[c].load(); if (i >= 0 && i < kNumParams) o->setProperty(d[i].id, c); } return juce::var(o); }

juce::var FleshProcessor::fullState() {
    auto* o = new juce::DynamicObject(); auto* p = new juce::DynamicObject(); const auto* d = paramDefs();
    for (int i = 0; i < kNumParams; ++i) p->setProperty(d[i].id, value(i));
    o->setProperty("params", juce::var(p)); o->setProperty("cc", ccMapVar()); o->setProperty("scale", uiScale.load());
    const juce::ScopedLock l(stateLock); juce::Array<juce::var> ds, ms; for (int b = 0; b < 4; ++b) ds.add(dotsVar[b]); for (int t = 0; t < kTools; ++t) ms.add(motionVar[t]);
    o->setProperty("dots", ds); o->setProperty("motion", ms); o->setProperty("name", soundName);
    { auto* b = new juce::DynamicObject(); b->setProperty("ribs", ribsVar); b->setProperty("ribU", ribUVar); b->setProperty("bx", rbxVar); b->setProperty("by", rbyVar); o->setProperty("body", juce::var(b)); }
    return juce::var(o);
}

bool FleshProcessor::readViz(Viz& out) { const juce::SpinLock::ScopedTryLockType l(vizLock); if (! l.isLocked()) return false; out = vizShared; return true; }

void FleshProcessor::render(const double* p, float* L, float* R, int from, int to) { for (int pos = from; pos < to; ) { const int c = std::min(512, to - pos); engine.process(p, L + pos, R + pos, c); pos += c; } }

void FleshProcessor::processBlock(juce::AudioBuffer<float>& buffer, juce::MidiBuffer& midi) {
    juce::ScopedNoDenormals noDenormals;
    const int n = buffer.getNumSamples();
    // anything the window drew or recorded
    if (pDirty.load()) { const juce::SpinLock::ScopedTryLockType l(pLock); if (l.isLocked()) {
        for (int b = 0; b < 4; ++b) if (dotsDirty[b]) { engine.setDots(b, dotsPend[b], dotsN[b]); dotsDirty[b] = false; }
        for (int t = 0; t < kTools; ++t) if (motDirty[t]) { engine.setMotion(t, motPend[t].len, motPend[t].pts, motPend[t].n); motDirty[t] = false; }
        if (bodyDirty) { double q[kNumParams]; for (int i = 0; i < kNumParams; ++i) q[i] = params[(size_t) i]->get(); engine.setRibs(ribPend, rbxPend, rbyPend, bodyDirty == 1 ? q : nullptr); bodyDirty = 0; }
        pDirty = false; } }
    for (int i = 0; i < flesh::NO; ++i) if (slicePend[i].exchange(0) > 0) engine.slice(i);
    { const int hold = motHold.load(); for (int t = 0; t < kTools; ++t) engine.setHold(t, (hold >> t) & 1); }
    double p[kNumParams]; for (int i = 0; i < kNumParams; ++i) p[i] = params[(size_t) i]->get();

    // the host's transport: when the sequence is set to follow it, it runs while the host plays, at the host's tempo
    double bpm = 0; bool playing = false, haveHost = false;
    if (auto* ph = getPlayHead()) if (auto pos = ph->getPosition()) { playing = pos->getIsPlaying(); if (auto b = pos->getBpm()) { bpm = *b; haveHost = bpm > 1; } }
    if (! haveHost) p[K::seq_clock] = 0;                 // nothing to follow (the standalone): its own tempo
    engine.setHost(haveHost ? bpm : 0, haveHost && playing);
    const bool seqOn = p[K::seq_run] >= 0.5;

    // the window's notes, keys and buttons
    { const auto scope = evFifo.read(evFifo.getNumReady());
      auto run = [&](const Ev& e) { switch (e.type) { case evOn: engine.noteOn(e.note, e.v, p, 0); break; case evOff: engine.noteOff(e.note); break; case evPanic: engine.panic(); break;
          case evTr: engine.transpose(e.note); break; case evSeqReset: engine.seqReset(); break; case evSeqNew: engine.seqNew(); break; case evSeqMut: engine.seqMutate(p); break; default: break; } };
      for (int i = 0; i < scope.blockSize1; ++i) run(evBuf[scope.startIndex1 + i]);
      for (int i = 0; i < scope.blockSize2; ++i) run(evBuf[scope.startIndex2 + i]); }

    // render, cut at each MIDI event so it lands on its sample
    float* L = buffer.getWritePointer(0); float* R = buffer.getNumChannels() > 1 ? buffer.getWritePointer(1) : nullptr;
    float spare[2048]; if (R == nullptr && n > 2048) { buffer.clear(); return; } if (R == nullptr) R = spare;
    int at = 0;
    for (const auto meta : midi) {
        const int pos = juce::jlimit(0, n - 1, meta.samplePosition); if (pos > at) { render(p, L, R, at, pos); at = pos; }
        const auto msg = meta.getMessage();
        if (msg.isNoteOn()) { if (seqOn) engine.transpose(msg.getNoteNumber() - 48); else engine.noteOn(msg.getNoteNumber(), msg.getFloatVelocity(), p, 0); }
        else if (msg.isNoteOff()) { if (! seqOn) engine.noteOff(msg.getNoteNumber()); }
        else if (msg.isAllNotesOff() || msg.isAllSoundOff()) engine.panic();
        else if (msg.isController() && msg.getControllerNumber() < 120) { const int cc = msg.getControllerNumber();
            const int target = learnTarget.exchange(-1);
            if (target >= 0) { for (auto& c : ccMap) if (c.load() == target) c = -1; ccMap[cc] = target; learned = target; }
            const int i = ccMap[cc].load(); if (i >= 0 && i < kNumParams) ccPending[i] = (float) msg.getControllerValue() / 127.0f; } }
    if (at < n) render(p, L, R, at, n);
    midi.clear();
    { const juce::SpinLock::ScopedTryLockType l(vizLock); if (l.isLocked()) engine.viz(vizShared); }
    for (int ch = 2; ch < buffer.getNumChannels(); ++ch) buffer.clear(ch, 0, n);
}

void FleshProcessor::getStateInformation(juce::MemoryBlock& destData) {
    auto root = fullState(); root.getDynamicObject()->setProperty("fleshState", 3);
    const auto text = juce::JSON::toString(root, true); destData.append(text.toRawUTF8(), text.getNumBytesAsUTF8());
}
void FleshProcessor::setStateInformation(const void* data, int sizeInBytes) {
    const auto root = juce::JSON::parse(juce::String::fromUTF8(static_cast<const char*>(data), sizeInBytes));
    if (! root.isObject() || int(num(root["fleshState"])) < 1) return;
    const auto* d = paramDefs(); const auto p = root["params"];
    for (int i = 0; i < kNumParams; ++i) { const auto x = p[d[i].id]; setParam(i, x.isVoid() ? d[i].def : num(x, d[i].def), false); }
    for (int b = 0; b < 4; ++b) setDots(b, root["dots"][b]);
    const bool now = int(num(root["fleshState"])) >= 2;   // a project saved by 0.1 had five other tools: its motion and its body are not this one's
    for (int t = 0; t < kTools; ++t) setMotion(t, now ? root["motion"][t] : juce::var());
    { const juce::var none, bd = now ? root["body"] : none; setBody(bd["ribs"], bd["ribU"], bd["bx"], bd["by"], true); }
    for (auto& c : ccMap) c = -1;
    if (auto* cc = root["cc"].getDynamicObject()) for (auto& e : cc->getProperties()) { const int i = indexOf(e.name.toString()), c = int(num(e.value, -1)); if (i >= 0 && c >= 0 && c < 120) ccMap[c] = i; }
    const float sc = num(root["scale"], 0); if (sc >= 0.5f && sc <= 3.0f) uiScale = sc;
    { const juce::ScopedLock l(stateLock); soundName = root["name"].toString().substring(0, 60); }
    ++stateSerial;
}

juce::AudioProcessorEditor* FleshProcessor::createEditor() { return new FleshEditor(*this); }
juce::AudioProcessor* JUCE_CALLTYPE createPluginFilter() { return new FleshProcessor(); }
