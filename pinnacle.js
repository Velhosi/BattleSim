import {expectedCritMultiplier, manaReserve, manaState} from './model.js?v=7';

const stats = [40,41,42,43,44,45,46,47,48,49,50];
const range = Array.from({length:9},(_,i)=>i);
const empty = () => Object.fromEntries(stats.map(id=>[id,0]));
const compare = (a,b) => (b.level??0)-(a.level??0) || a.changes-b.changes || b.damage-a.damage;

// First solve for counts at the mean item strength. Direct damage and casting
// can be optimized separately for each line budget. Recalculate Overflow for
// every Mana count, since casting speed can otherwise be overvalued.
function grouped(ratio, direct, casting, project, current) {
  const values = Object.fromEntries(stats.map(id=>[id,range.map(n=>ratio(id,n))]));
  const spells=[], casts=range.map(()=>[]), candidates=[];
  function keep(group,n,value,a,b,c,d) {
    if (!group[n] || value>group[n].value) group[n]={value,a,b,c,d};
  }
  for (const a of range) for (const b of range) for (const c of range) for (const d of range) {
    const n=a+b+c+d;
    keep(spells,n,direct(values[40][a],values[42][b],values[43][c],values[47][d]),a,b,c,d);
    const rate=values[41][a]*values[44][b]*values[49][c];
    for (const m of range) keep(casts[m],n,casting(rate,values[50][d],values[48][m]),a,b,c,d);
  }
  for (const h of range) for (const w of range) for (const m of range) {
    const n=24-h-w-m;
    let damage=0, x, y;
    for(let i=0;i<=n;i++) {
      const value=spells[i].value*casts[m][n-i].value;
      if(value>damage) {
        damage=value;
        x=spells[i];
        y=casts[m][n-i];
      }
    }
    const counts={40:x.a,42:x.b,43:x.c,47:x.d,41:y.a,44:y.b,49:y.c,50:y.d,45:h,46:w,48:m};
    const changes=stats.reduce((sum,id)=>sum+Math.max(0,counts[id]-current[id]),0);
    const rate=values[41][y.a]*values[44][y.b]*values[49][y.c];
    candidates.push({...project(damage,values[45][h],values[46][w],values[48][m],rate,values[50][y.d],values[47][x.d]),counts,changes});
  }
  return candidates.sort(compare);
}

// Each stat can occur at most once per item. Place mandatory lines first,
// then prefer existing lines. The final search can exchange lines across items.
function assign(pieces,counts) {
  const remaining={...counts};
  return pieces.map(({ids},i)=>{
    const priority=id=>(remaining[id]===pieces.length-i?20:0)+(ids.includes(id)?10:0)+remaining[id];
    const choice=stats.filter(id=>remaining[id]).sort((a,b)=>priority(b)-priority(a)).slice(0,3);
    for (const id of choice) remaining[id]--;
    return choice;
  });
}

export function optimizePinnacle(player, settings, model) {
  const gear=player?.gear;
  if (!gear) return {reason:player?.combat?'Could not verify eight pieces with three equal-strength boost lines each. Load the profile in battle gear to check again.':'Refresh the player to load equipped battle gear.'};
  if (!gear.pinnacle || !(gear.spire>0)) return {reason:'Requires the Pinnacle star and at least one Spire level.'};
  const automatic=Boolean(model?.fitted);
  if (!model?.baseline || (automatic?typeof model.projectGear!=='function':
      !model.before || !model.hi || typeof model.build!=='function' || typeof model.ceiling!=='function')) {
    return {reason:'No mob projection is available for this profile and enemy.'};
  }
  const {pieces,spire}=gear;
  if (!Array.isArray(pieces) || pieces.length!==8 || pieces.some(p=>
    !Number.isInteger(p?.slot) || p.slot<1 || p.slot>8 || !Number.isSafeInteger(p.roll) || p.roll<=0 ||
    !Array.isArray(p.ids) || p.ids.length!==3 || new Set(p.ids).size!==3 || p.ids.some(id=>!stats.includes(id))) ||
    new Set(pieces.map(p=>p.slot)).size!==8) {
    return {reason:'Requires eight equipped items with three distinct battle boosts each.'};
  }
  const total=player.TotalBoosts;
  if (!Number.isFinite(spire) || stats.some(id=>!Number.isFinite(total?.[id]) || total[id]<1)) {
    return {reason:'Refresh the profile to load all eleven combat boost totals.'};
  }

  const current=empty(), equipped=empty();
  const mean=pieces.reduce((sum,p)=>sum+p.roll,0)/pieces.length;
  const perLine=spire*.00005, perRoll=(1+spire/100)*.0002;
  for (const {ids,roll} of pieces) for (const id of ids) {
    current[id]++;
    equipped[id]+=roll;
  }
  // Reverse the current Pinnacle multiplier before moving any flat gear.
  // Keeping the remainder also preserves innate critical chance and damage.
  const base=empty();
  for (const id of stats) {
    const bare=(total[id]-1)/(1+current[id]*perLine)-equipped[id]*perRoll;
    if (bare<-.01) return {reason:'The equipped items and boost totals disagree. Refresh the profile.'};
    base[id]=Math.max(0,bare);
  }
  const ratio=(id,n,roll=n*mean)=>(1+(base[id]+roll*perRoll)*(1+n*perLine))/total[id];
  const crit=expectedCritMultiplier(total[42],total[43]);
  const readings=automatic?model.readings:null;
  const enemyWard=((automatic?model.enemyWard:null)??settings?.enemyWard??model.hi?.ward)/100;
  const playerWard=((automatic?model.playerWard:null)??settings?.playerWard)/100;
  if (![enemyWard,playerWard].every(x=>x>=0 && x<=1)) return {reason:'Check the player and enemy ward percentages.'};
  const mana=manaState(player,{...settings,...readings,extraConduit:0});
  const overflow=mana.factor(mana.observed);
  const direct=(damage,chance,bonus,focus)=>damage*expectedCritMultiplier(total[42]*chance,total[43]*bonus)
    /crit/(1-enemyWard*(1-1/focus));
  // Time Dilation affects casts per enemy turn but leaves mana per second unchanged.
  const casting=(rate,time,pool)=>rate*time*(mana.observed==null ? 1 :
    mana.factor(mana.observed+Math.log2(pool/rate))/overflow);
  const {before}=model;
  // Reuse calibrated HP and shield fractions including purchases since capture.
  // The optional Conduit and Curse scenarios are independent of a gear reroll.
  const hpShare=automatic?null:model.build({damage:1,mitigation:1,heal:1,hp:1,shield:0}).durability;
  function project(damage,health,ward,pool,rate,time,focus,changes=0,incumbent=best) {
    const mitigation=1+playerWard*(ward-1);
    if(automatic) {
      // Reject losing candidates with a single worst-case replay before
      // searching their full range. A more disruptive reroll must beat a tie.
      const minimum=incumbent.level!=null && changes>incumbent.changes && model.step>0
        ? incumbent.level+model.step : incumbent.level;
      if(minimum>model.maxLevel) return {level:null,damage,mitigation};
      const target=model.projectGear({damage,health,ward,pool,rate,time,focus},minimum);
      return {...target,damage,mitigation};
    }
    const sustain=mana.observed==null ? null : mana.observed+Math.log2(pool/rate);
    const reserve=manaReserve(mana,sustain,rate*time,pool);
    const build={...before,reserve,power:before.power*damage,mitigation:before.mitigation*mitigation,
      durability:hpShare*health+(before.durability-hpShare)*pool,heal:before.heal*health};
    return {...model.ceiling(build),damage,mitigation};
  }
  const original=pieces.map(p=>p.ids.slice());
  let best={...model.baseline,changes:0,damage:1,mitigation:1,counts:current,layout:original};
  function evaluate(layout,incumbent) {
    const counts=empty(), rolls=empty();
    let changes=0;
    for (let i=0;i<pieces.length;i++) for (const id of layout[i]) {
      counts[id]++;
      rolls[id]+=pieces[i].roll;
      if (!pieces[i].ids.includes(id)) changes++;
    }
    const r=id=>ratio(id,counts[id],rolls[id]);
    const rate=r(41)*r(44)*r(49),time=r(50);
    const damage=direct(r(40),r(42),r(43),r(47))*casting(rate,time,r(48));
    return {...project(damage,r(45),r(46),r(48),rate,time,r(47),changes,incumbent),changes,counts};
  }

  // Different pieces have different rolls. Refine promising count allocations
  // on real items. This is a local search, not an exhaustive 165^8 enumeration.
  function refine(layout) {
    let pick={...evaluate(layout),layout};
    for(let pass=0;pass<8;pass++) {
      const prior=pick;
      layout=prior.layout;
      function consider() {
        const trial=evaluate(layout,compare(pick,best)<0?pick:best);
        if(automatic && trial.level==null) return;
        if(compare(trial,pick)<0) pick={...trial,layout:layout.map(ids=>ids.slice())};
      }
      for(let i=0;i<8;i++) for(let j=0;j<3;j++) {
        const a=layout[i][j];
        for(const b of stats) if(!layout[i].includes(b)) {
          layout[i][j]=b;
          consider();
          layout[i][j]=a;
        }
        for(let k=i+1;k<8;k++) if(!layout[k].includes(a)) for(let l=0;l<3;l++) {
          const b=layout[k][l];
          if(layout[i].includes(b)) continue;
          layout[i][j]=b;
          layout[k][l]=a;
          consider();
          layout[i][j]=a;
          layout[k][l]=b;
        }
      }
      if(pick===prior) break;
    }
    if(compare(pick,best)<0) best=pick;
  }
  if(!best.capped) {
    const candidates=grouped(ratio,direct,casting,project,current);
    // The API model replays each fight. Refine the two best distinct
    // alternatives after checking every local move on the equipped build.
    if (automatic) refine(original);
    const seeds=automatic?candidates.filter(c=>c.changes>0).slice(0,2):candidates.slice(0,6);
    for(const candidate of seeds) refine(assign(pieces,candidate.counts));
    if (!automatic) refine(original);
  }
  if(best.level==null) return {reason:'No winning level found in the tested range.'};
  const {layout,level,capped,damage,mitigation,counts}=best;
  return {level,capped,damage,mitigation,counts,
    pieces:pieces.map(({slot},i)=>({slot,ids:layout[i].slice().sort((a,b)=>a-b)}))};
}
