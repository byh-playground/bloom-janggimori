import { cp, mkdtemp, readFile, writeFile, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { pathToFileURL } from 'node:url';
const root = await mkdtemp(join(tmpdir(), 'progression-balance-'));
const variants = [
    { label: 'candidate', score: 1.5 },
    { label: 'synergy-tie-break', score: 0.25 },
    { label: 'no-synergy-ai-weight', score: 0 },
    { label: 'synergy-priority', score: 3 },
];
try {
    for (const variant of variants) {
        const folder = join(root, variant.label);
        await cp('src', join(folder, 'src'), { recursive: true });
        await cp('vendor', join(folder, 'vendor'), { recursive: true });
        await writeFile(join(folder, 'package.json'), '{"type":"module"}');
        const file = join(folder, 'src/game.js');
        const source = await readFile(file, 'utf8');
        await writeFile(file, source.replace('distinct.size && !distinct.has(t) ? 1.5 : 0', 'distinct.size && !distinct.has(t) ? ' + variant.score + ' : 0'));
        const g = await import(pathToFileURL(file));
        const c = await import(pathToFileURL(join(folder, 'src/combat.js')));
        const results = [];
        for (const seed of [11,22,33,44,55]) {
            g.reset(seed);
            const s = g.S;
            let steps = 0;
            const trace = [];
            while(s.phase !== 'end' && s.round <= 16) {
                if(s.phase === 'shop') {
                    if (s.augmentOffers[0].length) g.chooseAugment(0,s.augmentOffers[0][0]);
                    for(let i=0;i<5;i++){
                        if(s.shops[0][i] && s.gold[0]>=g.TYPES[s.shops[0][i].t].cost){
                            g.buy(0,i);
                            while(g.mergePending) g.chooseMerge(g.mergePending.eligible[0]);
                        }
                    }
                    for(const u of s.units.filter(u=>u.s===0&&!u.dead&&u.x===null)){
                        const positions=[];
                        for(let y=5;y<10;y++) for(let x=0;x<9;x++) if(g.canPlace(u,x,y)) positions.push([x,y]);
                        positions.sort((a,b)=>u.t==='g'?Math.abs(a[0]-4)+Math.abs(a[1]-8)-Math.abs(b[0]-4)-Math.abs(b[1]-8):a[1]-b[1]||Math.abs(a[0]-4)-Math.abs(b[0]-4));
                        if(positions.length) g.place(u,...positions[0]);
                    }
                    g.startBattle();
                }
                c.step();
                steps++;
                if(s.phase==='shop'&&seed===33)trace.push({round:s.round,gold:s.gold,king:[g.king(0).hp,g.king(1).hp],board:[0,1].map(side=>g.allBoard().filter(u=>u.s===side).length),stats:structuredClone(s.stats)});
                if(steps>1650)throw Error('budget');
            }
            results.push({seed,round:s.round,winner:s.winner,steps,phase:s.phase,augments:s.augments,...(seed===33?{trace}:{})});
        }
        console.log('BALANCE '+JSON.stringify({variant,results}));
    }
}finally{await rm(root,{recursive:true,force:true});}
