# flesh

A rib cage you play, by De-Pattern. Each voice is two oscillators working on each other, heard three ways and blended by one
control: as a complex pair, as a formant and as a plain rich wave, through a lowpass gate. The twelve pairs of ribs are tuned
resonators that the twist tool strums. A liquid pulses down the cage, and where it crosses a broken rib whose break has been
pulled open it bows or rolls on the note. A sliced organ lets out a sub-bass locked to the lead voice. Then three linked
filters, a tuned cavity with a twelve-stage swell, three thin layers (material, crystal, skin) and a limiter that squashes. A
four-bar sequence of dots decides its own notes as it plays.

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

In short: pick a tissue, hold a note, and work the body with a tool. Each tool does something different in each of four
directions, named on the edges of the screen. Pull: take hold anywhere and stretch (bend, bite, thicken, widen; springs back).
Twist: drag across to strum the ribs, up for shimmer, down to mute. Press: squash, brighten, or lean the form; it stays. Cut:
click the ring on a rib to break it, then drag the break's handle up to have it bowed or down to have it rolled on, each time
the liquid passes; double-click the handle to mend. Drag the blade through an organ for a sub-bass; it grows back in half a
second. "Rec motion" keeps ten seconds of the current tool from the first touch and loops them, in the engine, so it plays with the
window closed. Each of the four tools has its own loop; the blade's holds its handle pulls and the organs it opened.

## Menu

Presets (fifteen built in; yours are files in `Documents/flesh/Presets`), the window size, and MIDI learn ("learn a control",
move something on screen, then a knob on your controller). Every control is also a host parameter, so a host can automate it.
`Z` and `X` slide the on-screen keys by octaves. `Reset` (asked twice) returns every control to where it starts and
makes the body whole. The grip in the bottom right corner resizes the window.

## Source

- `ui/`: the surface (HTML and JavaScript), the same in a browser and inside the plugin; `ui/engine.js` is the browser's
  engine (an AudioWorklet), `ui/model.js` draws the body. `python3 tools/build.py` makes `dist/flesh.html`, one page that
  runs in a browser.
- `Source/Engine/`: the engine in C++, a line-for-line port of `ui/engine.js` (`Old/` and `ui/old_*.js` are the 0.1 engine, kept
  whole as the Sinew tissue's voice); `FleshParams.h` is generated from
  `ui/core.js` by `node tools/gen_params.js`.
- `Source/Plugin/`: the JUCE plugin and standalone app.
- `tools/`: checks. `test.js` checks tuning, level and bounds of the page's engine; `engine_check` compares the C++ engine
  with the page's sample by sample on 40 scenes (both draw their random numbers from the same generator); `plugin_check`
  runs the processor with no window.

The note-deciding sequence follows the CHANCE mode of the Ravel FM-1 firmware (github.com/De-Pattern/Ravel_FM1).

Build: `cmake -S . -B build -DCMAKE_BUILD_TYPE=Release` (fetches JUCE 8.0.4), then
`cmake --build build --target Flesh_Standalone Flesh_VST3`.
