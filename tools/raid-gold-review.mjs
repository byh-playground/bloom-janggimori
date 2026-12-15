import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { spawn, execFileSync } from 'node:child_process';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
const root = '/tmp/gold-review';
mkdirSync(root, { recursive: true });
mkdirSync('gold-review', { recursive: true });
const server = spawn('python3', ['-m', 'http.server', '8765', '--bind', '127.0.0.1'], {stdio:'ignore'});
let browser;
try {
    for (let i = 0; i < 50; i++) {
        try { if ((await fetch('http://127.0.0.1:8765/')).ok) break; } catch {}
        await new Promise(r => setTimeout(r, 100));
    }
    browser = await chromium.launch({headless:true,args:['--enable-webgl','--use-angle=swiftshader','--enable-unsafe-swiftshader']});
    const page = await browser.newPage({viewport:{width:390,height:844},deviceScaleFactor:2, reducedMotion:'no-preference'});
    const errors=[];
    page.on('pageerror',e=>errors.push(e.message));
    await page.addInitScript(()=>{
        const raf=window.requestAnimationFrame.bind(window);
        window.requestAnimationFrame=(cb)=>raf(t=>{if(!window.__capturePause) cb(t);});
    });
    await page.goto('http://127.0.0.1:8765/?play=1');
    await page.waitForFunction(()=>window.__game?.renderStats().frame>0);
    const prepared=await page.evaluate(async ()=>{
        window.__capturePause=true;
        const g=window.__game;
        const model=await import('/src/game.js');
        const render=await import('/src/render.js');
        const {viewState}=await import('/src/view-state.js');
        g.reset(11);
        g.setSkin('cute');
        const s=g.state;
        s.augmentOffers=[[],[]]; s.augments=[[],[]];
        s.units=s.units.filter(u=>u.t==='k'||u.raidFor!=null);
        const rook=g.unit('r',0,1,null,null,'fire');
        s.units.push(rook);
        if(!g.place(rook,4,5)) throw Error('Fixture placement failed');
        g.selected=null;
        g.renderUI();
        const boss=model.bossFor(0);
        const prepared=[boss.id,boss.x,boss.y,boss.hp];
        const clocks=new WeakMap();
        function sampleAnimations(time) {
            const nodes=[...document.querySelectorAll('#goldFxLayer > *, #battleGold, #enemyTeam, #gold')];
            for (const node of nodes) for (const a of node.getAnimations()) {
                if(!clocks.has(a)) {clocks.set(a,time);a.pause();}
                const age=time-clocks.get(a);
                const end=a.effect.getComputedTiming().endTime;
                if(age>=end) a.finish(); else a.currentTime=age;
            }
        }
        function renderAt(time) {
            viewState.offsetMs=s.phase==='battle'?time-s.timeMs:0;
            viewState.frameTimeMs=time;
            render.drawBoard();
            g.renderUI();
            sampleAnimations(time);
            return {gold:s.gold[0],receipt:s.goldReceipts[0].at(-1)??null,phase:s.phase,round:s.round,
                clock:document.getElementById('clock').textContent,
                wallet:document.getElementById('battleGold').textContent,
                chip:document.querySelector('.gold-gain-chip')?.textContent??null,
                coins:document.querySelectorAll('.gold-flight-coin').length,
                stats:g.renderStats(),error:document.getElementById('board').getContext('webgl2').getError()};
        }
        window.__capture={g,model,render,viewState,s,boss,rook,prepared,renderAt,sampleAnimations};
        renderAt(0);
        return {prepared,visible:g.visibleBoard().includes(boss),charge:g.cdState(boss).progress,stats:g.renderStats()};
    });
    assert.ok(prepared.visible && prepared.charge===0);
    await page.screenshot({path:'gold-review/01-boss-prepared.png'});
    await page.evaluate(()=>{
        const {g,s,rook,boss,prepared,renderAt}=window.__capture;
        g.startBattle();
        if(boss.id!==prepared[0]||boss.x!==prepared[1]||boss.y!==prepared[2])throw Error('Boss replaced');
        for(const u of s.units)if(u!==rook)u.readyAtMs=40000;
        renderAt(0);
    });
    let firstGoldMs=null, peakCoins=0, keyframe=null;
    const frames=[];
    for(let i=0;i<96;i++){
        const time=i*50;
        const frame=await page.evaluate(time=>{
            const {g,s,renderAt}=window.__capture;
            while(s.phase==='battle'&&s.timeMs+100<=time)g.step();
            return renderAt(time);
        },time);
        assert.equal(frame.error,0);
        assert.equal(frame.stats.sceneDraws,1);
        assert.equal(frame.stats.imageTexUploadCount,prepared.stats.imageTexUploadCount);
        assert.equal(frame.stats.materialCount,prepared.stats.materialCount);
        if(frame.receipt?.source==='raid'&&firstGoldMs===null)firstGoldMs=time;
        peakCoins=Math.max(peakCoins,frame.coins);
        const path=root+'/'+String(i).padStart(4,'0')+'.png';
        await page.screenshot({path,animations:'allow'});
        if(firstGoldMs!==null&&time===firstGoldMs+300){
            keyframe=frame;
            writeFileSync('gold-review/02-boss-gold.png',readFileSync(path));
        }
        frames.push({time,gold:frame.gold,coins:frame.coins,receipt:frame.receipt});
    }
    assert.ok(firstGoldMs!==null&&peakCoins>=4&&keyframe?.chip==='보스 +1G');
    const mp4=root+'/gold.mp4';
    execFileSync('ffmpeg',['-v','error','-y','-framerate','20','-i',root+'/%04d.png','-c:v','libx264','-preset','fast','-crf','18','-pix_fmt','yuv420p',mp4]);
    execFileSync('ffmpeg',['-v','error','-y','-i',mp4,'-filter_complex_threads','1','-filter_complex','fps=15,scale=624:-1:flags=lanczos,split[a][b];[a]palettegen=max_colors=192:stats_mode=diff[p];[b][p]paletteuse=dither=bayer:bayer_scale=3:diff_mode=rectangle','-loop','0','gold-review/boss-gold.gif']);
    const income=await page.evaluate(()=>{
        const {g,s,rook,renderAt}=window.__capture;
        rook.readyAtMs=40000;
        rook.act=null;
        while(s.phase==='battle'&&s.tick<301)g.step();
        const first=renderAt(s.timeMs);
        renderAt(s.timeMs+300);
        return {...first,receipts:s.goldReceipts[0]};
    });
    assert.equal(income.phase,'shop');
    assert.equal(income.receipts.at(-1).source,'income');
    await page.screenshot({path:'gold-review/03-round-income.png'});
    const sale=await page.evaluate(()=>{
        const {g,render,viewState,sampleAnimations}=window.__capture;
        g.reset(11,false,7);
        if(!g.buy(0,0))throw Error('Sale purchase failed');
        const u=g.state.units.find(v=>v.s===0&&v.t!=='k'&&v.raidFor==null);
        if(!g.sell(u.id,0))throw Error('Sale failed');
        g.renderUI();
        viewState.offsetMs=0;
        render.drawBoard();
        sampleAnimations(40000);
        sampleAnimations(40300);
        return {gold:g.state.gold[0],receipt:g.state.goldReceipts[0].at(-1),chip:document.querySelector('.gold-gain-chip')?.textContent};
    });
    assert.equal(sale.receipt.source,'sell');
    await page.screenshot({path:'gold-review/04-sale.png'});
    assert.deepEqual(errors,[]);
    const result={source:'42e4f61ef1874654fa36316137b77fbc53109c0a',prepared,firstGoldMs,peakCoins,keyframe,income,sale,frames:frames.length,gifBytes:readFileSync('gold-review/boss-gold.gif').length};
    writeFileSync('gold-review/report.json',JSON.stringify(result,null,2));
    console.log('GOLD_REVIEW '+JSON.stringify({prepared:prepared.prepared,firstGoldMs,peakCoins,chip:keyframe.chip,wallet:keyframe.wallet,income:income.receipts.at(-1),sale,gifBytes:result.gifBytes,draws:keyframe.stats.sceneDraws,glError:keyframe.error}));
} finally {
    await browser?.close();
    server.kill();
}
