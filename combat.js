import {affordableIncrement, allocate, ariesFactor, compareGain, cost, enemyHitMultiplier, evaluator, mobGain} from './model.js?v=6';

// Enemy growth is a local fit to two victories on the same build. Work in
// fractions of the upper fight's health so late-game HP never becomes a counter.
const maxHits = 1000;
export const settingsDefaults = {step:25, spread:1};
// Farming margin in individual strengths, independent of the navigation step.
export const attackGap=25;
export const combatKeys = ['curse','poison','raging','reckless','enrage','aries','libra','sagittarius'];

export function capture(player, settings, fights) {
  if (!player.combat) throw new Error('Refresh this profile to load active pets, equipment and stars first.');
  return {...player.combat, zone:player.Zone, element:settings.element, enemy:settings.enemy,
    ranks:Object.fromEntries([1,2,21,22,23,24,40,41,42,43,44,45,46,47,48,49,50,83,84,85]
      .map(id=>[id,player.BaseBoosts[id]||0])),
    fights:[...fights].sort((a,b)=>a.level-b.level)};
}

export function validateCalibration(cal) {
  const [lo,hi]=cal.fights;
  if (!lo || !hi || lo.level>=hi.level) throw new Error('Use two different strengths of the same enemy.');
  if (lo.enemyHP>=hi.enemyHP) throw new Error('Enemy max HP should rise with strength. Check both reports.');
  for(const f of [lo,hi]) {
    if (!Number.isInteger(f.hits) || f.hits<1 || f.hits>maxHits || f.avgHit<=0 ||
        ![f.hp,f.enemyHP,f.left,f.avgHit,f.spells,f.avgSpell].every(v=>Number.isFinite(v)&&v>0)) {
      throw new Error('Use victories with 1–1,000 enemy attacks and positive HP, casts and damage.');
    }
    const error = Math.abs(f.hp+f.shield+f.heal-f.avgHit*f.hits-f.left);
    if (error > .025*(f.hp+f.shield+f.heal)) throw new Error('Health totals do not match. Use fights without resurrects or nullified attacks.');
  }
  if (Math.abs((lo.hp+lo.shield)/(hi.hp+hi.shield)-1)>.025) throw new Error('Starting HP and shield differ. Use two fights with the same build.');
}

export function makeProjection(cal, settings, player, conduitChange=1) {
  validateCalibration(cal);
  const [lo,hi]=cal.fights;
  const gap=hi.level-lo.level;
  const {step,spread,incomingSpread=spread}={...settingsDefaults,...settings};
  if (!Number.isInteger(step) || step<1 || step>1000 || !validSpreads(spread,incomingSpread))
    throw new Error('Check the mob step and damage range.');
  const pool=hi.hp+hi.shield;
  const shieldRank=cal.ranks?.[24]??player.BaseBoosts[24]??0;
  // Scale the observed shield by rank, using a proxy only when no shield
  // was measured. This is a shield estimate, separate from castable mana.
  const shieldScaleBase=shieldRank?hi.shield*100/shieldRank:(player.TotalBoosts[7]||0)*(player.TotalBoosts[48]||1)*player.Level;
  const rage=.003*cal.raging*2**cal.reckless;
  const poison=cal.poison*.002;
  const hitWeight=n=>enemyHitMultiplier(cal,n);
  // Row n is the player's volley AFTER n incoming hits. The first volley is
  // free. Each survived hit applies poison once, followed by the next volley.
  const turns=[{cast:1, hit:0, incoming:0, weighted:1, residual:1, casts:1}];
  for(let n=1;n<=maxHits;n++) {
    const last=turns[n-1];
    const hit=hitWeight(n);
    const cast=(1+n*rage)*ariesFactor(cal,n);
    turns.push({cast,hit,incoming:last.incoming+hit,weighted:last.weighted*(1-poison)+cast,
      residual:last.residual*(1-poison),casts:last.casts+cast});
  }
  // Reconstruct the captured ranks from today's profile before fitting the
  // opening spell volley. The reports may include a period of mana depletion.
  const revert=Object.fromEntries(Object.entries(cal.ranks||{}).map(([id,value])=>
    [id,value-(player.BaseBoosts[id]||0)]));
  const evaluate=evaluator(player,{...settings,extraConduit:0});
  const reference=evaluate(revert);
  const current=evaluate({});
  const staged=settings.extraConduit ? evaluator(player,settings)({}) : current;

  // Marginal ranking uses steady-state damage. Recover the initial full pool
  // in actual fights and resupply after the enemy turn. The half-damage floor,
  // regeneration pet decay and timing of mana recovery remain provisional.
  function manaCurve(reserve) {
    const {capacity,recovery,factor}=reserve;
    let pool=capacity;
    return n=>{
      if (n>0) {
        const pet=.01*(cal.regen||0)*Math.max(0,1-n/200);
        pool=Math.min(capacity,Math.max(0,pool-1)+recovery+capacity*pet);
      }
      return Math.max(.5,Math.min(1,pool))/factor;
    };
  }
  function fit(f) {
    const t=turns[f.hits];
    let {weighted,casts}=t;
    if (reference.reserve) {
      const supply=manaCurve(reference.reserve);
      weighted=casts=0;
      for(let n=0;n<=f.hits;n++) {
        const cast=turns[n].cast*supply(n);
        weighted=weighted*(1-poison)+cast;
        casts+=cast;
      }
    }
    // Solve enemyRemaining = initialHP × (1−poison)^n − openingVolley × weighted.
    const volley=(f.enemyHP*t.residual+f.overkill)/weighted;
    const incoming=f.avgHit*f.hits/t.incoming;
    return {incoming,volley,check:volley*casts/(f.spells*f.avgSpell)};
  }
  const upper=fit(hi), lower=fit(lo);
  const hpRate=Math.log(hi.enemyHP/lo.enemyHP)/gap;
  const attackRate=Math.log(upper.incoming/lower.incoming)/gap;
  const volleyRate=Math.log(upper.volley/lower.volley)/gap;
  if (!(attackRate>0 && hpRate>volleyRate)) {
    throw new Error('These fights do not show increasing difficulty. Try two strengths farther apart with the same gear.');
  }
  const start=upper.volley/hi.enemyHP;
  const damage=upper.incoming/pool;
  const healing=hi.heal/hi.hits/pool;
  const limit=Math.min(100000,Math.max(5000,10*gap));
  const minStep=Math.max(Math.ceil((1-hi.level)/step),-Math.floor(limit/step));
  const maxStep=Math.floor(limit/step);
  const maxLevel=hi.level+maxStep*step, minLevel=hi.level+minStep*step;
  const shieldScale=shieldRank && reference.shield ? shieldRank/100/reference.shield : 1;
  const currentCurse=player.combat?.curse??cal.curse;
  // Screen HP already reflects Curse. Only a change relative to the captured
  // rank modifies it. Direct damage has already passed through enemy ward.
  function build(factors,after) {
    const f=after?factors:current;
    const curse=after?(settings.testCurse??currentCurse):currentCurse;
    const curseRatio=.8**(curse-cal.curse);
    return {power:f.damage/reference.damage*(after?conduitChange:1)/curseRatio,
      reserve:f.reserve,durability:(hi.hp*f.hp/reference.hp+shieldScaleBase*f.shield*shieldScale)/pool,
      mitigation:f.mitigation/reference.mitigation,heal:f.heal/reference.heal*healing,curseRatio};
  }
  function encounter(level, b, outgoing=0, incoming=0, trace=false) {
    const delta=level-hi.level;
    const direct=start*b.power*Math.exp((volleyRate-hpRate)*delta)*(1+outgoing);
    const hit=damage*Math.exp(attackRate*delta)*(1+incoming)/b.mitigation;
    // The required direct damage declines monotonically as attacks accumulate.
    // With Libra the HP trajectory is concave, so surviving the last hit is
    // sufficient. This is the same calculation as the detailed turn replay.
    if (!trace && cal.libra && !b.reserve) {
      let left=0, right=maxHits;
      while(left<right) {
        const mid=(left+right)>>1;
        if (turns[mid].residual<=direct*turns[mid].weighted) right=mid;
        else left=mid+1;
      }
      return turns[left].residual<=direct*turns[left].weighted &&
        (left===0 || b.durability+(left-1)*b.heal > hit*turns[left].incoming);
    }
    let health=b.durability, enemy=1, hits=0, poisoned=0, healed=0, dealt=0;
    const supply=b.reserve && manaCurve(b.reserve);
    const history=trace===true?[{health:100,enemy:100}]:null;
    for(let n=0;n<=maxHits;n++) {
      const turn=turns[n];
      if(n>0) {
        hits++;
        health-=hit*turn.hit;
        const restore=cal.libra?b.heal:Math.min(b.heal,b.durability-health);
        // The combat log counts poison and healing even on a fatal attack.
        // A lethal hit stays lethal regardless of that round's regeneration.
        healed+=restore;
        poisoned+=poison*enemy;
        enemy*=1-poison;
        if(health<=0) {
          health=0;
          history?.push({health:0,enemy:100*enemy});
          break;
        }
        health+=restore;
      }
      const volley=direct*turn.cast*(supply?supply(n):1);
      dealt+=volley;
      enemy-=volley;
      history?.push({health:100*health/b.durability,enemy:100*Math.max(0,enemy)});
      if(enemy<=0) break;
    }
    if(!trace)return enemy<=0;
    const enemyHP=hi.enemyHP*Math.exp(hpRate*delta)*b.curseRatio;
    // A hypothetical extra attack lands before any further healing.
    const nextHit=enemy<=0?hit*hitWeight(hits+1)*pool:null;
    return {win:enemy<=0,health:health*pool,hits,nextHit,enemyHP,enemy:Math.max(0,enemy)*enemyHP,
      shieldAndHp:b.durability*pool,poison:poisoned*enemyHP,direct:dealt*enemyHP,healed:healed*pool,history};
  }
  return {lo,hi,hpRate,attackRate,volleyRate,lower,upper,
    ...projectionRange({minLevel,maxLevel,minStrength:Math.max(1,hi.level-limit),maxStrength:hi.level+limit,
      step,spread,incomingSpread,encounter,before:build(null,false),
      purchaseBefore:build(staged,true),build:f=>build(f,true)})};
}

export const validSpreads=(...widths)=>widths.every(w=>Number.isFinite(w) && w>=0 && w<=25);

// Profile replays can have a block or a full-health revive left. Optional
// report replays have no such information and use the raw HP comparison.
export const hasSpareHit=f=>Number.isFinite(f.nextHit) && (f.health>f.nextHit || !!f.nextProtection);

// The historical spread setting covers outgoing spells. Older report
// settings remain symmetric until a separate incoming margin is supplied.
export function projectionRange({minLevel,maxLevel,minStrength=minLevel,maxStrength=maxLevel,
  step,spread,incomingSpread=spread,encounter,before,purchaseBefore,build}) {
  const checks=w=>w===0 ? [0] : [-w/100,0,w/100];
  const outgoing=checks(spread), incoming=checks(incomingSpread);
  const quantity=outgoing.length*incoming.length;
  // Optional ranges compare a wider stress test without changing the
  // active build, ceilings or upgrade order.
  function test(level,b,spellMargin=spread,enemyMargin=incomingSpread) {
    const spells=checks(spellMargin), hits=checks(enemyMargin);
    let wins=0;
    for(const out of spells) for(const inc of hits) wins+=Number(encounter(level,b,out,inc));
    return {wins,total:spells.length*hits.length,normal:encounter(level,b,0,0,true),
      worst:encounter(level,b,spells[0],hits.at(-1),true)};
  }
  function highest(min,max,stride,clears) {
    const maxStep=Math.round((max-min)/stride);
    let first=-1, last=maxStep+1;
    while (first+1<last) {
      const mid=Math.floor((first+last)/2);
      if(clears(min+mid*stride)) first=mid; else last=mid;
    }
    return {level:first<0?null:min+first*stride,capped:first===maxStep};
  }
  function ceiling(b,requireSpareHit=false,hitLimit=Infinity) {
    // Keep the upgrade comparison grid fast by testing the hardest corner.
    return highest(minLevel,maxLevel,step,level=>{
      const result=encounter(level,b,outgoing[0],incoming.at(-1),requireSpareHit?'summary':false);
      return requireSpareHit ? result.win && hasSpareHit(result) && result.hits<=hitLimit : result;
    });
  }
  // Check every scenario at single-level precision. Each fight may end
  // on a different round, so compare against that fight's own next hit,
  // including enrage and before any further healing.
  function exactCeiling(b,requireSpareHit=false) {
    const survives=(level,out,inc)=>{
      if(!requireSpareHit)return encounter(level,b,out,inc);
      const f=encounter(level,b,out,inc,'summary');
      return f.win && hasSpareHit(f);
    };
    const clearsAll=level=>{
      for(const out of outgoing)for(const inc of incoming) {
        if(!survives(level,out,inc))return false;
      }
      return true;
    };
    if(!requireSpareHit || quantity===1)return highest(minStrength,maxStrength,1,clearsAll);
    // Every valid recommendation must pass this corner. Find its upper
    // bound first, then verify every other case at that strength. Another
    // round can change healing, so fall back to the full search if needed.
    const bound=highest(minStrength,maxStrength,1,level=>survives(level,outgoing[0],incoming.at(-1)));
    if(bound.level==null || clearsAll(bound.level))return bound;
    return highest(minStrength,maxStrength,1,clearsAll);
  }
  function recommended(b) {
    const normal=n=>encounter(n,b,0,0,'summary');
    const reserve=n=>{
      const f=normal(n);
      return f.win && hasSpareHit(f);
    };
    const qualifies=n=>{
      if(!reserve(n))return false;
      for(const out of outgoing)for(const inc of incoming) {
        if((out || inc) && !encounter(n,b,out,inc))return false;
      }
      return true;
    };
    // Bound the search cheaply for each upgrade. Verify every scenario
    // before returning, including after moving to a lower hit count.
    let target=highest(minStrength,maxStrength,1,n=>reserve(n) &&
      (quantity===1 || encounter(n,b,outgoing[0],incoming.at(-1))));
    while(target.level!=null) {
      const n=target.level;
      if(!qualifies(n)) {
        target={...highest(minStrength,n-1,1,qualifies),capped:false};
        continue;
      }
      // The distance to the next attack resets each time the hit count
      // increases. Search only the next 24 strengths of this build, not
      // the API mob's interval, which can be several attacks behind it.
      const hits=normal(n).hits;
      let lo=n,hi=Math.min(n+attackGap-1,maxStrength);
      if(hi===lo || normal(hi).hits<=hits)break;
      while(hi-lo>1) {
        const mid=Math.floor((lo+hi)/2);
        if(normal(mid).hits>hits)hi=mid; else lo=mid;
      }
      const level=hi-attackGap;
      target={level:level<minStrength?null:level,capped:false};
    }
    return target;
  }
  return {quantity,step,spread,incomingSpread,maxLevel,minLevel,minStrength,maxStrength,exactCeiling,recommended,
    baseline:ceiling(before),before,
    purchaseBefore,purchaseBaseline:ceiling(purchaseBefore),build,ceiling,
    bufferedCeiling:(b,hitLimit)=>ceiling(b,true,hitLimit),test,encounter,project:f=>ceiling(build(f))};
}

// Whole hits create plateaus. Explore different damage and durability mixes
// and score complete builds by the actual all-scenarios ceiling.
export function mobPlan(options, evaluate, budget, model) {
  const choices=options.map(o=>({...o,size:o.size??1,max:affordableIncrement(o,budget)})).filter(o=>o.max);
  // The empty build includes any hypothetical pet or guild changes. A purchase
  // must increase that same all-scenarios ceiling to justify spending MD.
  const current=evaluate({});
  let best={counts:{},spend:0n,result:current,mob:model.purchaseBaseline??model.project(current)};
  const starting=best.mob;
  function consider(counts,spend) {
    const result=evaluate(counts), mob=model.project(result);
    const level=mob.level??0, previous=best.mob.level??0;
    if (level>previous || (level===previous && spend<best.spend)) {
      best={counts:{...counts},spend,result,mob};
    }
    return level;
  }
  // Seed the search with the best affordable row, including the same
  // price and ID tiebreaks. Keep it unless a better plan is actually found.
  const singles=choices.map(o=>({id:o.id,spend:cost(o,o.size),count:o.size,
    mob:model.project(evaluate({[o.id]:o.size}))})).sort(compareGain);
  if(singles.length){
    const single=singles[0];
    consider({[single.id]:single.count},single.spend);
  }
  // Small budgets or large increments often leave just a handful of builds.
  // Search those exhaustively, independently of the displayed comparison rows.
  const combinations=choices.reduce((n,o)=>n*(1+o.max/o.size),1);
  if (combinations<=256) {
    const counts={};
    function visit(index,spent) {
      if (index===choices.length) {
        if (spent) consider({...counts},spent);
        return;
      }
      const o=choices[index];
      visit(index+1,spent);
      for(let n=o.size;n<=o.max;n+=o.size) {
        const total=spent+cost(o,n);
        if(total>budget) break;
        counts[o.id]=n;
        visit(index+1,total);
      }
      delete counts[o.id];
    }
    visit(0,0n);
  } else {
    // For larger searches, sample offense/defense mixes and both ends of
    // each affordable single-upgrade range. Only the combat model ranks them.
    for (const o of choices) {
      if (o.max>o.size) consider({[o.id]:o.max},cost(o,o.max));
    }
    const balanced=allocate(choices,evaluate,'balanced',budget);
    consider(balanced.counts,balanced.spend);
    for (const weight of [0,.2,.35,.45,.55,.65,.75,.9,1]) {
      const score = counts=>{
        const f=evaluate(counts), b=model.build(f);
        const durability=Math.log(b.durability+b.heal*((model.hi?.hits??model.referenceHits)-1))+Math.log(b.mitigation);
        const utility=weight===0?durability:weight===1?f.log.damage:
          weight*f.log.damage+(1-weight)*durability;
        return {log:{utility}};
      };
      const plan=allocate(choices,score,'utility',budget,125);
      consider(plan.counts,plan.spend);
    }
    // Check the budget left after an expensive rank, then try exchanging
    // one purchase for the affordable alternatives. This can improve a plan
    // even if every individual step was slower than buying a spell rank.
    for(let pass=0;pass<3 && choices.length>1;pass++) {
      const prior=best;
      for(const remove of [null,...choices.filter(o=>prior.counts[o.id])]) {
        const base={...prior.counts};
        let spent=prior.spend;
        if(remove) {
          const n=base[remove.id];
          base[remove.id]-=remove.size;
          spent-=cost(remove,n)-cost(remove,base[remove.id]);
          if(!base[remove.id])delete base[remove.id];
        }
        for(const add of choices) {
          if(remove===add)continue;
          const n=base[add.id]||0;
          const otherSpend=spent-cost(add,n);
          const max=affordableIncrement(add,budget-otherSpend);
          if(max<=n)continue;
          consider({...base,[add.id]:max},otherSpend+cost(add,max));
          if(max>n+add.size)consider({...base,[add.id]:n+add.size},otherSpend+cost(add,n+add.size));
        }
      }
      if(best===prior)break;
    }
    // An entire increment may be redundant on a plateau. Binary search each
    // line for a cheaper count that still clears the winning mob in every test.
    for (const o of choices) {
      const n=best.counts[o.id];
      if (!n) continue;
      const other=best.spend-cost(o,n);
      let lo=-1,hi=n/o.size;
      while (hi-lo>1) {
        const mid=Math.floor((lo+hi)/2);
        const counts={...best.counts,[o.id]:mid*o.size};
        if (!mid) delete counts[o.id];
        const level=consider(counts,other+cost(o,mid*o.size));
        if (level===(best.mob.level??0)) hi=mid;
        else lo=mid;
      }
    }
  }
  // Use the same one-purchase ordering as the investment table. Only
  // the winning mix is shown, with cumulative results in that order.
  const funded=new Map(options.filter(o=>best.counts[o.id]).map(o=>[o.id,o]));
  const lines=[], purchased={};
  let prior=starting;
  for(const {id} of singles) {
    const option=funded.get(id);
    if(!option)continue;
    const count=best.counts[id];
    purchased[id]=count;
    const stepTarget=model.project(evaluate(purchased));
    lines.push({...option,count,spend:cost(option,count),stepGain:mobGain(prior,stepTarget),stepTarget});
    prior=stepTarget;
  }
  return {...best,lines,remaining:budget-best.spend};
}
