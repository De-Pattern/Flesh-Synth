// flesh 0.1 core, kept so the strung voice of 0.1 (the Sinew tissue) can still sound. Not the page's controls: see core.js.
(function () {
// flesh core: the tissues, the scales and every control. The engine reads the controls as one list of numbers in this order.
const TISSUES = [   // name, note, third strand's ratio, brightness, stiffness, bone pitch (Hz), bone ring (s), vesicle pitch (Hz), vesicle level, bone level, length
  ['Flesh', 'balanced', 2, 0.55, 0.15, 1700, 0.018, 320, 0.5, 0.5, 1],
  ['Sinew', 'tensile', 2, 0.8, 0.05, 2400, 0.010, 420, 0.25, 0.45, 1.2],
  ['Marrow', 'hollow', 0.5, 0.3, 0.10, 900, 0.030, 200, 0.5, 0.35, 1.4],
  ['Cartilage', 'rubbery', 2, 0.45, 0.45, 1400, 0.012, 520, 0.4, 0.7, 0.6],
  ['Bone', 'brittle', 3, 0.7, 0.6, 3100, 0.035, 600, 0.12, 1, 0.5],
  ['Blister', 'wet', 1.005, 0.4, 0.10, 1100, 0.008, 260, 1, 0.2, 0.9],
  ['Offal', 'unstable', 0.5, 0.5, 0.8, 700, 0.020, 150, 0.9, 0.6, 0.8],
  ['Membrane', 'papery', 2, 0.25, 0.3, 2000, 0.006, 800, 0.35, 0.3, 1.1]];
const SCALEN = ['minor', 'major', 'dorian', 'minor 5', 'major 5', 'whole', 'all 12'];
const SCALES = [[0, 2, 3, 5, 7, 8, 10], [0, 2, 4, 5, 7, 9, 11], [0, 2, 3, 5, 7, 9, 10], [0, 3, 5, 7, 10], [0, 2, 4, 7, 9], [0, 2, 4, 6, 8, 10], [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11]];
const FEELN = ['even', 'offbeat', 'syncop', 'free'], LOCKN = ['free', 'notes', 'rhythm', 'both'];
const FEEL = [[14, 7, 10, 7, 14, 7, 10, 7, 14, 7, 10, 7, 14, 7, 10, 7], [8, 6, 14, 6, 8, 6, 14, 6, 8, 6, 14, 6, 8, 6, 14, 6], [15, 6, 8, 14, 6, 8, 14, 6, 12, 6, 8, 14, 6, 8, 12, 7], [10, 10, 10, 10, 10, 10, 10, 10, 10, 10, 10, 10, 10, 10, 10, 10]];
const RATES = [0.25, 1 / 3, 0.5, 1, 2, 3, 4], RATEN = ['÷4', '÷3', '÷2', '×1', '×2', '×3', '×4'];
const TOOLS = ['tug', 'pinch', 'twist', 'split', 'crush'];
// [id, name, min, max, kind (0 straight, 1 logarithmic, 2 whole steps), default]. The order is permanent: new ones go at the end.
const PDEF = [['tissue', 'Tissue', 0, 7, 2, 1],
  ['snap.x', 'Snap attack trim', -1, 1, 0, 0], ['snap.y', 'Snap length', -1, 1, 0, 0], ['snap.r', 'Snap force', 0, 1, 0, 0.62],
  ['marrow.x', 'Marrow cavity', -1, 1, 0, 0], ['marrow.y', 'Marrow density', -1, 1, 0, 0], ['marrow.r', 'Marrow bone to vesicle', 0, 1, 0, 0.45],
  ['throb.x', 'Throb rate', -1, 1, 0, 0], ['throb.y', 'Throb reach', -1, 1, 0, 0], ['throb.r', 'Throb unrest', 0, 1, 0, 0.3]]
  .concat(...TOOLS.map(t => [[t + '.x', t[0].toUpperCase() + t.slice(1) + ' across', -1, 1, 0, 0], [t + '.y', t[0].toUpperCase() + t.slice(1) + ' up', -1, 1, 0, 0]]))
  .concat([['tendons', 'Tendons', 0, 1, 0, 0.7], ['stiffness', 'Stiffness', 0, 1, 0, 0.44], ['coupling', 'Coupling', 0, 1, 0, 0.58], ['drift', 'Drift', 0, 1, 0, 0.22], ['volume', 'Volume', 0, 1, 0, 0.8],
    ['cav.mode', 'Cavity tuning', 0, 2, 2, 0], ['cav.amount', 'Cavity amount', 0, 1, 0, 0.5], ['cav.ring', 'Cavity ring', 0, 1, 0, 0.48], ['cav.tilt', 'Cavity tilt', 0, 1, 0, 0.5], ['cav.membrane', 'Cavity membrane', 0, 1, 0, 0.3],
    ['cav.tube', 'Cavity tube', 0, 1, 0, 0.3], ['cav.air', 'Cavity air', 0, 1, 0, 0.2], ['cav.dampen', 'Cavity dampen', 0, 1, 0, 0.36], ['cav.spread', 'Cavity spread', 0, 1, 0, 0.6],
    ['sw.on', 'Swell', 0, 1, 2, 1], ['sw.rate', 'Swell rate', 0.01, 30, 1, 0.12], ['sw.depth', 'Swell depth', 0, 1, 0, 0.6], ['sw.colour', 'Swell colour', 0, 1, 0, 0.45], ['sw.glass', 'Swell glass', 0, 1, 0, 0.5], ['sw.motion', 'Swell motion', 0, 1, 0, 0.3], ['sw.mix', 'Swell amount', 0, 1, 0, 0.5],
    ['bone.brittle', 'Connectors brittle', 0, 1, 0, 0.58], ['bone.rebound', 'Connectors rebound', 0, 1, 0, 0.46], ['bone.splinter', 'Connectors splinter', 0, 1, 0, 0.34],
    ['ves.pressure', 'Vesicles pressure', 0, 1, 0, 0.52], ['ves.viscous', 'Vesicles viscous', 0, 1, 0, 0.66], ['ves.pulp', 'Vesicles pulp', 0, 1, 0, 0.4],
    ['voc.on', 'Wet', 0, 1, 2, 0], ['voc.source', 'Wet water', 0, 2, 0, 0], ['voc.depth', 'Wet depth', 0, 1, 0, 0.7], ['voc.shift', 'Wet shift', -1, 1, 0, 0], ['voc.rate', 'Wet rate', 0, 1, 0, 0.5], ['voc.mix', 'Wet amount', 0, 1, 0, 0.5],
    ['cry.on', 'Crystal', 0, 1, 2, 0], ['cry.time', 'Crystal time', 0.02, 1.5, 1, 0.3], ['cry.pitch', 'Crystal pitch', -12, 12, 2, 12], ['cry.fb', 'Crystal feedback', 0, 0.95, 0, 0.45], ['cry.crush', 'Crystal crush', 0, 1, 0, 0.3], ['cry.band', 'Crystal band', 0, 1, 0, 0.5], ['cry.mix', 'Crystal amount', 0, 1, 0, 0.35],
    ['comb.on', 'Skin', 0, 1, 2, 0], ['comb.tune', 'Skin tune', 40, 2000, 1, 220], ['comb.fb', 'Skin ring', 0, 0.95, 0, 0.6], ['comb.damp', 'Skin damp', 0, 1, 0, 0.4], ['comb.mix', 'Skin amount', 0, 1, 0, 0.4],
    ['seq.run', 'Sequence run', 0, 1, 2, 0], ['seq.tempo', 'Sequence tempo', 40, 240, 2, 96], ['seq.clock', 'Sequence clock', 0, 1, 2, 0], ['seq.auto', 'Sequence auto', 0, 1, 2, 0], ['seq.root', 'Sequence root', 24, 72, 2, 45], ['seq.scale', 'Sequence scale', 0, 6, 2, 2],
    ['seq.dens', 'Chance density', 0, 1, 0, 0.6], ['seq.range', 'Chance range', 0, 1, 0, 0.4], ['seq.drift', 'Chance drift', 0, 1, 0, 0.3], ['seq.memory', 'Chance memory', 0, 1, 0, 0.85], ['seq.center', 'Chance centre', -14, 14, 2, 0],
    ['seq.feel', 'Chance feel', 0, 3, 2, 0], ['seq.gate', 'Chance gate', 0.05, 1, 0, 0.5], ['seq.lock', 'Chance lock', 0, 3, 2, 0], ['seq.accent', 'Chance accent', 0, 1, 0, 0.4], ['seq.ratchet', 'Chance ratchet', 0, 1, 0, 0.1], ['seq.jitter', 'Chance jitter', 0, 1, 0, 0]])
  .concat(...[1, 2, 3, 4].map(b => [['bar' + b + '.rate', 'Bar ' + b + ' rate', 0, 6, 2, 3], ['bar' + b + '.len', 'Bar ' + b + ' length', 1, 16, 2, 16]]));
const PIDX = {}, K = {}; PDEF.forEach((d, i) => { PIDX[d[0]] = i; K[d[0].replace('.', '_')] = i; });
const NPAR = PDEF.length;
const pDefaults = () => { const p = new Float64Array(NPAR); PDEF.forEach((d, i) => { p[i] = d[5]; }); return p; };
const p01 = (id, v) => { const d = PDEF[PIDX[id]]; return d[4] === 1 ? Math.log(v / d[2]) / Math.log(d[3] / d[2]) : (v - d[2]) / (d[3] - d[2]); };
const pFrom01 = (id, t) => { const d = PDEF[PIDX[id]], v = d[4] === 1 ? d[2] * Math.pow(d[3] / d[2], t) : d[2] + (d[3] - d[2]) * t; return d[4] === 2 ? Math.round(v) : v; };
const DOTS0 = () => [[0, 32, 64, 80, 96, 128, 176, 192, 224], [0, 48, 64, 112, 128, 160, 168, 176, 208], [0, 32, 64, 80, 96, 128, 176, 192, 224], [0, 16, 32, 48, 96, 128, 144, 200, 216, 232, 240, 248]];
const FleshCore1 = { TISSUES, SCALEN, SCALES, FEEL, FEELN, LOCKN, RATES, RATEN, TOOLS, PDEF, PIDX, K, NPAR, pDefaults, p01, pFrom01, DOTS0 };
if (typeof module !== 'undefined') module.exports = FleshCore1; else globalThis.FleshCore1 = FleshCore1;
})();
