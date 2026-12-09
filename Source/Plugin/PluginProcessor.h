// flesh plugin processor. Every control on the three pages is a host parameter, so a host can automate it, a MIDI control can be
// taught to it, and the sound is right whether or not the window is open. The drawn sequence, the recorded motion of each tool,
// the MIDI assignments and the sound's name are kept in the state beside the parameters. Recorded motion and the sequence play in
// the engine, not in the window.
#pragma once
#include <juce_audio_utils/juce_audio_utils.h>
#include "../Engine/FleshEngine.h"

class FleshProcessor : public juce::AudioProcessor, private juce::Timer {
public:
    enum { kTools = 4, kMaxPts = flesh::MP };
    FleshProcessor();
    ~FleshProcessor() override;
    void prepareToPlay(double sampleRate, int samplesPerBlock) override;
    void releaseResources() override {}
    bool isBusesLayoutSupported(const BusesLayout& layouts) const override;
    void processBlock(juce::AudioBuffer<float>&, juce::MidiBuffer&) override;
    juce::AudioProcessorEditor* createEditor() override;
    bool hasEditor() const override { return true; }
    const juce::String getName() const override { return "flesh"; }
    bool acceptsMidi() const override { return true; }
    bool producesMidi() const override { return false; }
    bool isMidiEffect() const override { return false; }
    double getTailLengthSeconds() const override { return 10.0; }
    int getNumPrograms() override { return 1; }
    int getCurrentProgram() override { return 0; }
    void setCurrentProgram(int) override {}
    const juce::String getProgramName(int) override { return {}; }
    void changeProgramName(int, const juce::String&) override {}
    void getStateInformation(juce::MemoryBlock& destData) override;
    void setStateInformation(const void* data, int sizeInBytes) override;

    // message thread, for the window
    void handleUiMessage(const juce::var& message);
    juce::var fullState();                              // everything the window needs to draw itself
    juce::var ccMapVar();
    void serviceControls();                             // MIDI controls that moved, gestures that went quiet; the timer calls it 60 times a second
    float value(int i) const { return params[(size_t) i]->get(); }
    static int indexOf(const juce::String& id);
    bool readViz(flesh::Viz& out);                      // false when the audio thread has it just now
    std::atomic<int> stateSerial { 0 };                 // goes up when a project state was loaded
    std::atomic<int> learned { -1 };                    // parameter a control was just taught to, or -1
    std::atomic<float> uiScale { 1.0f };
    flesh::Flesh engine;

private:
    struct Motion { int n = 0; double len = 0; double pts[kMaxPts * 3]; };
    struct Ev { int type, note; float v; }; enum { evOn = 1, evOff, evPanic, evTr, evSeqReset, evSeqNew, evSeqMut };
    void timerCallback() override { serviceControls(); }
    void setParam(int i, float v, bool gesture);
    void setDots(int bar, const juce::var& cells);
    void setMotion(int tool, const juce::var& m);
    void setBody(const juce::var& mask, const juce::var& where, const juce::var& bx, const juce::var& by, bool quiet);   // which ribs are broken, where, and how far each break is pulled open
    void pushEvent(int type, int note = 0, float v = 0);
    void render(const double* p, float* L, float* R, int from, int to);
    std::array<juce::AudioParameterFloat*, flesh::kNumParams> params {};
    juce::SpinLock pLock; std::atomic<bool> pDirty { false };
    int dotsPend[4][64] {}, dotsN[4] {}; bool dotsDirty[4] {};
    std::unique_ptr<Motion[]> motPend; bool motDirty[kTools] {}; std::atomic<int> motHold { 0 };
    int ribPend[flesh::NR] {}, bodyDirty = 0; double rbxPend[flesh::NR] {}, rbyPend[flesh::NR] {};   // bodyDirty: 0 no, 1 tell the engine and let it sound, 2 tell it quietly
    std::atomic<int> slicePend[flesh::NO] {};                                   // organs sliced since the last block
    std::atomic<int> ccMap[128]; std::atomic<float> ccPending[flesh::kNumParams]; std::atomic<int> learnTarget { -1 };
    bool inGesture[flesh::kNumParams] {}; juce::uint32 lastSet[flesh::kNumParams] {};
    juce::AbstractFifo evFifo { 1024 }; Ev evBuf[1024];
    juce::CriticalSection stateLock; juce::var dotsVar[4], motionVar[kTools], ribsVar, ribUVar, rbxVar, rbyVar; juce::String soundName { "Flesh" };
    juce::SpinLock vizLock; flesh::Viz vizShared;
    double rate = 48000;
    JUCE_DECLARE_NON_COPYABLE_WITH_LEAK_DETECTOR(FleshProcessor)
};
