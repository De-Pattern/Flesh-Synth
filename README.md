# flesh

A small body you play, by De-Pattern. Each voice is three strings (tendons) joined by bone connectors that crack in quick
bursts, with vesicles that squeeze wet noise and burst. It sounds inside a tuned cavity with a twelve-stage swell, then
passes three thin layers: wet (a 48-band vocoder driven by water), crystal (a granular pitch delay) and skin (a comb).
A four-bar sequence of dots decides its own notes as it plays.

## Install

**Windows**: `flesh.exe` runs on its own. For the plugin, copy the `flesh.vst3` folder to `C:\Program Files\Common Files\VST3`.
Needs the Microsoft Edge WebView2 runtime, which Windows 10 and 11 already have.

**macOS** (11 or later, Apple silicon and Intel): copy `flesh.app` to Applications, `flesh.vst3` to
`~/Library/Audio/Plug-Ins/VST3` and `flesh.component` to `~/Library/Audio/Plug-Ins/Components`. The build is not signed by
Apple, so clear the download flag once in Terminal:
`xattr -dr com.apple.quarantine /Applications/flesh.app ~/Library/Audio/Plug-Ins/VST3/flesh.vst3 ~/Library/Audio/Plug-Ins/Components/flesh.component`

**Linux** (x86-64): run `flesh`; copy `flesh.vst3` to `~/.vst3`. Needs `libwebkit2gtk-4.1`.

## Playing

`flesh-quick-start.pdf` (in every download, source in `docs/quick-start.html`) covers the tissues, the five tools, the three
dials, the cavity and swell, the sequence and the three layers.

In short: pick a tissue, hold a note, and drag on the body with a tool. Tug bends and tightens, pinch sets the pluck, twist
winds the strands, split makes the connectors fragile, crush presses the vesicles. Stress builds as you pull; past the limit
the connectors crack again. "Rec motion" loops one drag on the current tool, in the engine, so it plays with the window closed.

## Menu

Presets (twelve built in; yours are files in `Documents/flesh/Presets`), the window size, and MIDI learn ("learn a control",
move something on screen, then a knob on your controller). Every control is also a host parameter, so a host can automate it.
`Z` and `X` slide the on-screen keys by octaves.

## Source

- `ui/`: the surface (HTML and JavaScript), the same in a browser and inside the plugin; `ui/engine.js` is the browser's
  engine (an AudioWorklet), `ui/model.js` draws the body. `python3 tools/build.py` makes `dist/flesh.html`, one page that
  runs in a browser.
- `Source/Engine/`: the engine in C++, a line-for-line port of `ui/engine.js`; `FleshParams.h` is generated from
  `ui/core.js` by `node tools/gen_params.js`.
- `Source/Plugin/`: the JUCE plugin and standalone app.
- `tools/`: checks. `test.js` checks tuning, level and bounds of the page's engine; `engine_check` compares the C++ engine
  with the page's sample by sample on 27 scenes (both draw their random numbers from the same generator); `plugin_check`
  runs the processor with no window.

The note-deciding sequence follows the CHANCE mode of the Ravel FM-1 firmware (github.com/De-Pattern/Ravel_FM1).

Build: `cmake -S . -B build -DCMAKE_BUILD_TYPE=Release` (fetches JUCE 8.0.4), then
`cmake --build build --target Flesh_Standalone Flesh_VST3`.
