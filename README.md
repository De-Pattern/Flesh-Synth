# flesh

A rib cage you play, by De-Pattern. Each voice is two oscillators working on each other, heard three ways and blended by one
control: as a complex pair (one bends the other, the result is folded), as a formant (each cycle lets out one shaped pulse)
and as a plain rich wave with a sub-octave and breath. Each voice passes a lowpass gate, then the sum goes through three
linked filters, a tuned cavity with a twelve-stage swell, three thin layers (wet, crystal, skin) and a limiter that squashes.
Break a rib and every note gets a cluster of cracks; cut an organ and it squelches. A four-bar sequence of dots decides its
own notes as it plays.

## Install

**Windows**: `flesh.exe` runs on its own. For the plugin, copy the `flesh.vst3` folder to `C:\Program Files\Common Files\VST3`.
Needs the Microsoft Edge WebView2 runtime, which Windows 10 and 11 already have.

**macOS** (11 or later, Apple silicon and Intel): copy `flesh.app` to Applications, `flesh.vst3` to
`~/Library/Audio/Plug-Ins/VST3` and `flesh.component` to `~/Library/Audio/Plug-Ins/Components`. The build is not signed by
Apple, so clear the download flag once in Terminal:
`xattr -dr com.apple.quarantine /Applications/flesh.app ~/Library/Audio/Plug-Ins/VST3/flesh.vst3 ~/Library/Audio/Plug-Ins/Components/flesh.component`

**Linux** (x86-64): run `flesh`; copy `flesh.vst3` to `~/.vst3`. Needs `libwebkit2gtk-4.1`.

## Playing

`flesh-quick-start.pdf` (in every download, source in `docs/quick-start.html`) covers the tissues, the four tools, the three
dials, the filter, fractures and organs, the sequence and the effects.

In short: pick a tissue, hold a note, and work the body with a tool. Pull: take hold anywhere and stretch (it bends the pitch,
opens the bite and springs back). Twist: drag across to wind it round the spine (the second oscillator slides, the fold
rises). Press: drag down to squash it (density, darker filters; it stays where you leave it). Cut: the ring shows where a rib
will break when you click; drag the blade through an organ to open it; double-click the ring on something broken to mend it.
Stress builds as you work it; past the limit every broken rib cracks again and the cut organs are wrung, so quick gestures
make trills of fractures. "Rec motion" loops one drag on the current tool, in the engine, so it plays with the window closed.

## Menu

Presets (fourteen built in; yours are files in `Documents/flesh/Presets`), the window size, and MIDI learn ("learn a control",
move something on screen, then a knob on your controller). Every control is also a host parameter, so a host can automate it.
`Z` and `X` slide the on-screen keys by octaves. `Reset` (asked twice) returns every control to where it starts and
makes the body whole. The grip in the bottom right corner resizes the window.

## Source

- `ui/`: the surface (HTML and JavaScript), the same in a browser and inside the plugin; `ui/engine.js` is the browser's
  engine (an AudioWorklet), `ui/model.js` draws the body. `python3 tools/build.py` makes `dist/flesh.html`, one page that
  runs in a browser.
- `Source/Engine/`: the engine in C++, a line-for-line port of `ui/engine.js`; `FleshParams.h` is generated from
  `ui/core.js` by `node tools/gen_params.js`.
- `Source/Plugin/`: the JUCE plugin and standalone app.
- `tools/`: checks. `test.js` checks tuning, level and bounds of the page's engine; `engine_check` compares the C++ engine
  with the page's sample by sample on 36 scenes (both draw their random numbers from the same generator); `plugin_check`
  runs the processor with no window.

The note-deciding sequence follows the CHANCE mode of the Ravel FM-1 firmware (github.com/De-Pattern/Ravel_FM1).

Build: `cmake -S . -B build -DCMAKE_BUILD_TYPE=Release` (fetches JUCE 8.0.4), then
`cmake --build build --target Flesh_Standalone Flesh_VST3`.
