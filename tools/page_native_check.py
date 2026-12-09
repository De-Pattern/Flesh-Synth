#!/usr/bin/env python3
"""The page's half of the plugin conversation, in a browser: a stand-in for JUCE's bridge records what the page sends and plays
the plugin's part (state, parameters moved by the host, presets, MIDI learn). tools/plugin_check.cpp checks the other half.
Needs Playwright and a built dist/flesh.html."""
import asyncio, os, subprocess, sys, time
from playwright.async_api import async_playwright
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
FAKE = r"""(() => { const sent = [], L = {}; window.__sent = sent;
  window.__JUCE__ = { initialisationData: { __juce__platform: ['test'] }, backend: { emitEvent(n, m) { sent.push(JSON.parse(JSON.stringify(m))); }, addEventListener(n, f) { L[n] = f; } } };
  window.__host = d => L.fleshOut(d); })();"""
fails = 0
def check(ok, what):
    global fails; print(('ok    ' if ok else 'FAIL  ') + what); fails += 0 if ok else 1
async def main():
    srv = subprocess.Popen([sys.executable, '-m', 'http.server', '8792', '-d', os.path.join(ROOT, 'dist')], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL); time.sleep(1)
    try:
        async with async_playwright() as p:
            b = await p.chromium.launch(); pg = await b.new_page(viewport={'width': 1280, 'height': 830}); errs = []
            pg.on('pageerror', lambda e: errs.append(str(e))); pg.on('console', lambda m: errs.append(m.text) if m.type in ('error', 'warning') else None)
            await pg.add_init_script(FAKE); await pg.goto('http://localhost:8792/flesh.html'); await pg.wait_for_timeout(400)
            sent = lambda: pg.evaluate('window.__sent.splice(0)')
            first = await sent(); check([m['type'] for m in first] == ['ready'], 'inside the plugin the page asks for the state and sends nothing else: ' + str([m['type'] for m in first]))
            check(await pg.evaluate("getComputedStyle(document.getElementById('wake')).display") == 'none', 'no "wake it" screen inside the plugin')
            state = {'type': 'state', 'version': '0.3.2', 'scale': 1.25, 'cc': {'cav.amount': 74}, 'name': 'Gristle', 'params': {'tissue': 6, 'snap.r': 0.9, 'seq.tempo': 133, 'bar2.rate': 5, 'voc.on': 1},
                     'dots': [[0, 100, 200], [], [8], [16, 32]], 'motion': [None, {'len': 0.9, 'pts': [[0, -1, 0], [0.3, 1, 0], [0.6, -1, 0], [0.9, 1, 0]]}, None, None],
                     'body': {'ribs': [0, 0, 0, 0, 0, 0, 0, 0, 1] + [0] * 15, 'ribU': [0] * 8 + [0.6] + [0] * 15, 'bx': [0] * 24, 'by': [0] * 8 + [0.7] + [0] * 15}}
            await pg.evaluate('s => window.__host(s)', state); await pg.wait_for_timeout(200)
            check(await pg.evaluate("fleshPage.P[PIDX['tissue']]") == 6 and await pg.evaluate("document.querySelectorAll('.mat')[6].getAttribute('aria-pressed')") == 'true', 'the state sets the controls: tissue Offal')
            check(await pg.evaluate("document.getElementById('pnm').textContent") == 'Gristle', "the sound's name shows")
            check(await pg.evaluate("document.querySelectorAll('#tools button')[1].classList.contains('mo')"), 'the twist tool shows its recorded motion')
            check(await pg.evaluate("fleshPage.model.masks().ribs[8] === 1 && fleshPage.model.masks().by[8] === 0.7 && document.getElementById('rRibs').textContent === '1 broken'"), 'the state breaks the rib it names and opens it as far')
            s = await sent(); check(all(m['type'] == 'ribs' and m['quiet'] == 1 for m in s), 'taking the state sends nothing back but the body, quietly: ' + str([m['type'] for m in s]))
            await pg.evaluate("window.__host({ type: 'params', v: { 'cav.ring': 0.9 } })"); await pg.wait_for_timeout(100)
            check(abs(await pg.evaluate("fleshPage.P[PIDX['cav.ring']]") - 0.9) < 1e-6 and await sent() == [], 'a parameter the host moved is shown and not echoed')
            box = await pg.locator('#vs .hit').nth(0).bounding_box(); await pg.mouse.click(box['x'] + box['width'] * 0.25, box['y'] + box['height'] / 2); await pg.wait_for_timeout(100)
            s = await sent(); check(len(s) == 1 and s[0]['type'] == 'set' and s[0]['id'] == 'fold' and 0.15 < s[0]['v'] < 0.35, 'moving a slider sends that one parameter: ' + str(s))
            # the blade: a click on a rib's ring breaks it, a double-click there mends it
            await pg.keyboard.press('4'); pt = await pg.evaluate("(() => { const m = fleshPage.model, c = document.getElementById('cv'), r = c.getBoundingClientRect(), k = r.width / c.width, q = m.ribs[11]; return [r.left + q.scr[60] * k, r.top + q.scr[61] * k]; })()")
            await pg.mouse.move(pt[0], pt[1]); await pg.wait_for_timeout(80); await pg.mouse.down(); await pg.mouse.up(); await pg.wait_for_timeout(100); s = await sent()
            rb = [m for m in s if m['type'] == 'ribs']; check(len(rb) == 1 and rb[0]['quiet'] == 0 and sum(rb[0]['mask']) == 2, 'a click on the ring breaks a rib and tells the plugin: ' + str(sorted(set(m['type'] for m in s))))
            await pg.wait_for_timeout(600); pt = await pg.evaluate("(() => { const m = fleshPage.model, c = document.getElementById('cv'), r = c.getBoundingClientRect(), k = r.width / c.width, i = m.ribs.findIndex((q, j) => q.brk > 0 && j !== 8), q = m.ribs[i], n = Math.round(q.brk * 36); return [r.left + q.scr[n * 3] * k, r.top + q.scr[n * 3 + 1] * k]; })()")
            await pg.mouse.move(pt[0], pt[1]); await pg.mouse.down(); await pg.mouse.move(pt[0], pt[1] - 40, steps=5); await pg.mouse.up(); await pg.wait_for_timeout(80); s = await sent(); rb = [m for m in s if m['type'] == 'ribs']
            check(rb and rb[-1]['quiet'] == 1 and max(rb[-1]['by']) > 0.5 and sum(rb[-1]['mask']) == 2, 'dragging the handle up opens the break, and the plugin is told quietly: ' + str(rb[-1]['by'] if rb else None))
            pt = await pg.evaluate("(() => { const m = fleshPage.model, c = document.getElementById('cv'), r = c.getBoundingClientRect(), k = r.width / c.width, i = m.ribs.findIndex((q, j) => q.brk > 0 && j !== 8), h = m.handle(i); return [r.left + h[0] * k, r.top + h[1] * k]; })()")
            await pg.mouse.dblclick(pt[0], pt[1]); await pg.wait_for_timeout(100); s = await sent(); rb = [m for m in s if m['type'] == 'ribs']; check(rb and sum(rb[-1]['mask']) == 1, 'a double-click on its handle mends it')
            og = await pg.evaluate("(() => { const m = fleshPage.model, c = document.getElementById('cv'), r = c.getBoundingClientRect(), k = r.width / c.width, g = m.orgs[3].scr; return [r.left + g[0] * k, r.top + g[1] * k, g[2] * k]; })()")
            await pg.mouse.move(og[0] - og[2] - 15, og[1]); await pg.mouse.down(); await pg.mouse.move(og[0] + og[2] + 15, og[1] + 6, steps=12); await pg.mouse.up(); s = await sent(); check([m for m in s if m['type'] == 'slice'] == [{'type': 'slice', 'i': 3}], 'the blade drawn through an organ slices it once: ' + str([m for m in s if m['type'] == 'slice']))
            await pg.wait_for_timeout(700); check(await pg.evaluate("fleshPage.model.orgs[3].cut") == 0, 'and it has grown back within 0.7 s'); await pg.keyboard.press('1')
            await pg.keyboard.down('a'); await pg.wait_for_timeout(50); await pg.keyboard.up('a'); await pg.wait_for_timeout(50); s = await sent()
            check([m['type'] for m in s] == ['on', 'off'] and s[0]['n'] == 48, 'a key plays a note: ' + str(s))
            await pg.keyboard.press('x'); await pg.keyboard.down('a'); await pg.keyboard.up('a'); await pg.wait_for_timeout(50); s = await sent()
            check(s and s[0]['n'] == 60 and await pg.evaluate("document.querySelector('#keys em').textContent") == 'C3', 'X slides the keys up an octave, labels and all')
            await pg.click('#tSeq'); await pg.wait_for_timeout(100); cb = await pg.locator('#chart').bounding_box(); await pg.mouse.click(cb['x'] + 300, cb['y'] + cb['height'] * 3 / 8); await pg.wait_for_timeout(100); s = await sent()
            check(len(s) == 1 and s[0]['type'] == 'dots' and s[0]['bar'] == 1 and len(s[0]['cells']) == 1, 'a click on bar two places a dot: ' + str(s))
            await pg.click('#bMenu'); await pg.evaluate("window.__host({ type: 'presets', names: ['Mine'] })"); await pg.wait_for_timeout(100)
            check(await pg.evaluate("getComputedStyle(document.getElementById('pname')).color") == 'rgb(255, 255, 255)', 'the preset name is typed in white')
            check(await pg.locator('#menu [data-v]').count() == 5 and await pg.evaluate("document.querySelector('#menu [data-v=\"1.25\"]').getAttribute('aria-pressed')") == 'true', 'the window sizes are offered, 125 chosen')
            await pg.click('#pSave'); s = await sent(); check(any(m['type'] == 'presetSave' and m['name'] == 'Gristle' and '"flesh":2' in m['json'] and '"body"' in m['json'] for m in s), 'saving sends the sound to the plugin')
            await pg.click('#mLearn'); check(not await pg.evaluate("document.getElementById('menu').classList.contains('on')"), 'learn closes the menu so any control can be touched'); await pg.click('#tFx'); box = await pg.locator('#cvs .hit').nth(0).bounding_box(); await pg.mouse.click(box['x'] + 30, box['y'] + 10); await pg.wait_for_timeout(100); s = await sent()
            check(any(m['type'] == 'learn' and m['id'] == 'cav.amount' for m in s), 'learn: touching a control names it to the plugin')
            # readouts must not move their neighbours
            await pg.click('#tBody'); check(await pg.evaluate("getComputedStyle(document.getElementById('grip')).display") != 'none' and await pg.locator('#bReset').count() == 1 and await pg.locator('#vol .hit').count() == 1, 'the corner grip, the reset button and the master volume are there')
            def pos(): return pg.evaluate("['bHold','bQuiet','bReset','bMenu','tBody','bRec','vol'].map(i => document.getElementById(i).getBoundingClientRect().left)")
            a = await pos(); await pg.evaluate("document.getElementById('rVoices').textContent='8'; document.getElementById('rOut').textContent='−100.0'; document.getElementById('rVal').textContent='100'; document.getElementById('rStress').textContent='100'; document.getElementById('pnm').textContent='A very long name for a sound indeed yes'"); c = await pos()
            check(a == c, 'the readouts keep their width: nothing beside them moves')
            check(not errs, 'no page errors: ' + str(errs[:3])); await b.close()
    finally: srv.terminate()
    print('all passed' if not fails else str(fails) + ' FAILED'); sys.exit(1 if fails else 0)
asyncio.run(main())
