import asyncio, sys, http.server, threading, functools, os
from playwright.async_api import async_playwright
root=sys.argv[1]; out=sys.argv[2]
h=functools.partial(http.server.SimpleHTTPRequestHandler, directory=root)
class Q(http.server.ThreadingHTTPServer):
    def handle_error(self,*a): pass
s=Q(('127.0.0.1',8765),h); threading.Thread(target=s.serve_forever,daemon=True).start()
async def main():
    async with async_playwright() as p:
        b=await p.chromium.launch(args=['--autoplay-policy=no-user-gesture-required'])
        pg=await b.new_page(viewport={'width':1280,'height':830})
        errs=[]; pg.on('console',lambda m: errs.append(m.text) if m.type in('error','warning') else None); pg.on('pageerror',lambda e: errs.append('PAGEERR '+str(e)))
        await pg.goto('http://127.0.0.1:8765/'+(sys.argv[3] if len(sys.argv)>3 else 'index.html')); await pg.wait_for_timeout(600)
        await pg.click('#bWake'); await pg.wait_for_timeout(700)
        await pg.keyboard.down('a'); await pg.keyboard.down('d'); await pg.keyboard.down('g')
        await pg.mouse.move(700,250); await pg.mouse.down(); await pg.mouse.move(760,170,steps=8); await pg.wait_for_timeout(500)
        await pg.screenshot(path=out+'-body.png'); await pg.mouse.up()
        v=await pg.evaluate('JSON.stringify({rms:fleshPage.viz.rms,act:fleshPage.viz.act,snaps:fleshPage.viz.snaps,stress:fleshPage.viz.stress})'); print('viz',v)
        await pg.keyboard.up('a'); await pg.keyboard.up('d'); await pg.keyboard.up('g')
        await pg.click('#tSeq'); await pg.click('#bRun'); await pg.wait_for_timeout(2500); await pg.mouse.move(500,400); await pg.wait_for_timeout(100); await pg.screenshot(path=out+'-seq.png')
        print('seq', await pg.evaluate('JSON.stringify({sb:fleshPage.viz.sb,sstep:fleshPage.viz.sstep,rms:fleshPage.viz.rms})'))
        await pg.click('#tFx'); await pg.click('#on_voc'); await pg.click('#on_cry'); await pg.click('#on_comb'); await pg.wait_for_timeout(1200); await pg.screenshot(path=out+'-fx.png')
        await pg.click('#bMenu'); await pg.wait_for_timeout(200); await pg.screenshot(path=out+'-menu.png')
        print('errors',errs[:12]); await b.close()
asyncio.run(main())
