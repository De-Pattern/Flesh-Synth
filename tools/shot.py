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
        await pg.click('#bWake'); await pg.wait_for_timeout(700); await pg.screenshot(path=out+'-rest.png')
        V=lambda: pg.evaluate('JSON.stringify({rms:+fleshPage.viz.rms.toFixed(4),act:fleshPage.viz.act,fires:fleshPage.viz.fires,pops:fleshPage.viz.pops,stress:fleshPage.viz.stress,body:fleshPage.model.masks().ribs.join(""),by:fleshPage.model.masks().by.filter(x=>x).join(","),ab:(fleshPage.viz.ab||[]).join(""),og:(fleshPage.viz.og||[]).map(x=>+x.toFixed(2)).join(","),cut:fleshPage.model.orgs.map(o=>o.cut).join("")})')
        await pg.keyboard.down('a'); await pg.keyboard.down('d'); await pg.keyboard.down('g')
        await pg.mouse.move(700,250); await pg.mouse.down(); await pg.mouse.move(790,170,steps=8); await pg.wait_for_timeout(400)
        await pg.screenshot(path=out+'-pull.png'); print('pull', await V()); await pg.mouse.up()
        await pg.keyboard.press('2'); await pg.mouse.move(600,300); await pg.mouse.down(); await pg.mouse.move(760,260,steps=8); await pg.wait_for_timeout(300); await pg.screenshot(path=out+'-twist.png'); await pg.mouse.up()
        await pg.keyboard.press('3'); await pg.mouse.move(600,200); await pg.mouse.down(); await pg.mouse.move(600,330,steps=8); await pg.wait_for_timeout(300); await pg.screenshot(path=out+'-press.png'); await pg.mouse.up()
        await pg.keyboard.press('4')
        hit=await pg.evaluate('''(()=>{const m=fleshPage.model,c=document.getElementById("cv"),r=c.getBoundingClientRect(),k=r.width/c.width;const o=[];for(const ri of [9,12,6]){const q=m.ribs[ri];o.push([r.left+q.scr[20*3]*k,r.top+q.scr[20*3+1]*k]);}const g=m.orgs[3].scr;o.push([r.left+g[0]*k,r.top+g[1]*k,g[2]*k]);return o})()''')
        await pg.mouse.move(hit[0][0],hit[0][1]); await pg.wait_for_timeout(150); await pg.screenshot(path=out+'-target.png')
        for x,y in hit[:3]: await pg.mouse.move(x,y); await pg.mouse.down(); await pg.mouse.up(); await pg.wait_for_timeout(120)
        await pg.wait_for_timeout(500)
        H=lambda ri: pg.evaluate("(ri=>{const m=fleshPage.model,c=document.getElementById('cv'),r=c.getBoundingClientRect(),k=r.width/c.width,h=m.handle(ri);return [r.left+h[0]*k,r.top+h[1]*k]})(%d)"%ri)
        h=await H(9); await pg.mouse.move(h[0],h[1]); await pg.mouse.down(); await pg.mouse.move(h[0]+10,h[1]-44,steps=6); await pg.mouse.up()
        h=await H(12); await pg.mouse.move(h[0],h[1]); await pg.mouse.down(); await pg.mouse.move(h[0]-20,h[1]+40,steps=6); await pg.mouse.up()
        await pg.wait_for_timeout(1500); await pg.screenshot(path=out+'-break.png'); print('broken, two pulled', await V())
        for i in range(12):
            await pg.wait_for_timeout(250); v=await V()
            if '1' in v.split('"ab":"')[1][:24] or '2' in v.split('"ab":"')[1][:24]: await pg.screenshot(path=out+'-liquid.png'); print('liquid in a break', v); break
        ox,oy,orx=hit[3]; await pg.mouse.move(ox-orx-20,oy-10); await pg.mouse.down(); await pg.mouse.move(ox+orx+20,oy+10,steps=14); await pg.wait_for_timeout(120); await pg.screenshot(path=out+'-slice.png'); print('sliced', await V()); await pg.mouse.up(); await pg.wait_for_timeout(900); print('0.9 s later', await V())
        await pg.keyboard.press('2'); await pg.mouse.move(500,250); await pg.mouse.down()
        for i in range(8): await pg.mouse.move(820 if i%2==0 else 420,250,steps=6); await pg.wait_for_timeout(50)
        await pg.screenshot(path=out+'-strum.png'); print('strum', await pg.evaluate('JSON.stringify({sp:fleshPage.viz.sp,sn:fleshPage.viz.sn})')); await pg.mouse.up()
        await pg.keyboard.press('4'); await pg.wait_for_timeout(300); h=await H(9); await pg.mouse.dblclick(h[0],h[1]); await pg.wait_for_timeout(300); print('mended one', await V())
        await pg.keyboard.up('a'); await pg.keyboard.up('d'); await pg.keyboard.up('g')
        await pg.click('#tSeq'); await pg.click('#bRun'); await pg.wait_for_timeout(2500); await pg.mouse.move(500,400); await pg.wait_for_timeout(100); await pg.screenshot(path=out+'-seq.png')
        print('seq', await pg.evaluate('JSON.stringify({sb:fleshPage.viz.sb,sstep:fleshPage.viz.sstep,rms:fleshPage.viz.rms})'))
        await pg.click('#tFx'); await pg.click('#on_voc'); await pg.click('#on_cry'); await pg.click('#on_comb'); await pg.click('#cpOn'); await pg.wait_for_timeout(1200); await pg.screenshot(path=out+'-fx.png')
        await pg.click('#bMenu'); await pg.wait_for_timeout(200); await pg.screenshot(path=out+'-menu.png'); await pg.click('#bMenu')
        await pg.click('#bReset'); await pg.click('#bReset'); await pg.wait_for_timeout(300); print('after reset', await V(), await pg.evaluate('document.getElementById("pnm").textContent'))
        print('errors',errs[:12]); await b.close()
asyncio.run(main())
