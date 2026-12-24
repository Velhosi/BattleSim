import {compareEfficiency, cost, costPerLevel, maxSize, mobGain, quantity} from './model.js?v=6';

// Give all purchase comparisons the dashboard's exact one-hit target.
// Keep the stepped win limit available for the separate gear comparison.
export function forInvestments(model) {
  if(!model || model.purchaseGoal==='recommended')return model;
  return {...model,purchaseGoal:'recommended',
    purchaseBaseline:model.recommended(model.purchaseBefore),
    project:factors=>model.recommended(model.build(factors))};
}

// If a later purchase clears the same round without an earlier upgrade,
// show what could be saved when stopping here. Keep the sequence intact
// because the skipped ranks can matter again at subsequent levels.
function stoppingAlternative(step,earlier,options,evaluate,model,subtotal) {
  // With five steps there are at most 15 ways to omit earlier groups.
  // Reprice from the starting build since the same stat may appear twice.
  let best=null;
  function check(index,counts) {
    if(index<earlier.length) {
      const {id,count}=earlier[index];
      check(index+1,counts);
      const reduced={...counts,[id]:counts[id]-count};
      if(!reduced[id])delete reduced[id];
      check(index+1,reduced);
      return;
    }
    if(counts===step.counts)return;
    let totalSpend=0n;
    const removed=[];
    for(const row of options) {
      const n=counts[row.id]||0, skipped=(step.counts[row.id]||0)-n;
      if(skipped)removed.push({name:row.name,count:skipped});
      if(n)totalSpend+=subtotal(row,n);
    }
    if(totalSpend>=(best?.totalSpend??step.totalSpend))return;
    const result=evaluate(counts),mob=model.project(result);
    if(mob?.level>=step.mob.level && !mob.capped)
      best={removed,counts,result,mob,totalSpend,saved:step.totalSpend-totalSpend};
  }
  check(0,step.counts);
  return best;
}

// When every one-increment shard purchase is flat on the selected mob
// grid, find the first larger gain for each boost in whole increments.
// Bracket and bisect to avoid iterating millions of ranks at tiny sizes.
function nextShardGain(row,available,project) {
  const limit=Math.floor(available/row.size);
  let lo=1,hi=1;
  while(hi<limit) {
    hi=Math.min(limit,hi*2);
    let choice=project(row,hi);
    if(choice.gain>0 || choice.mob?.capped) {
      while(hi-lo>1) {
        const mid=Math.floor((lo+hi)/2), probe=project(row,mid);
        if(probe.gain>0 || probe.mob?.capped){hi=mid;choice=probe;}
        else lo=mid;
      }
      return choice;
    }
    lo=hi;
  }
}

export function nextShardUpgrades(rows,evaluate,model) {
  return sequence(rows.filter(r=>r.type==='shard'),evaluate,model,3,Infinity,true);
}

export function nextUpgrades(rows,evaluate,model,maxGroups=5,maxPurchases=Infinity) {
  return sequence(rows,evaluate,model,maxGroups,maxPurchases,false);
}

// Each purchase competes on the cost of its additional mob levels from
// the current simulated build. Finish even the last run before stopping.
function sequence(rows,evaluate,model,maxGroups,maxPurchases,shards) {
  const subtotal=shards?quantity:cost;
  const baseline=model?.purchaseBaseline??model?.baseline;
  const steps=[],unpriced=[];
  const finish=(stop,next)=>{
    for(let i=1;i<steps.length;i++)
      steps[i].alternative=stoppingAlternative(steps[i],steps.slice(0,i),options,evaluate,model,subtotal);
    return {baseline,steps,stop,next,unpriced};
  };
  const options=rows.filter(r=>r.count!==0 && Number.isSafeInteger(r.size) && r.size>0 && r.size<=maxSize(r));
  if(baseline?.level==null)return finish('unknown');
  if(baseline.capped)return finish('range');
  if(!shards)for(const row of options)if(row.spend==null)unpriced.push(row.name);
  let previous=baseline, counts={}, totalSpend=0n, purchases=0;
  for(;;) {
    const candidates=[], flat=[];
    let reason='max';
    function project(row,blocks) {
      const prior=counts[row.id]||0, count=row.size*blocks;
      const changes={...counts,[row.id]:prior+count};
      const result=evaluate(changes);
      const mob=model.project(result);
      if(mob?.capped)reason='range';
      else if(reason==='max')reason='flat';
      const gain=mobGain(previous,mob);
      // MD midpoints can be half units. Reprice repeated lines by
      // subtracting the previous rounded subtotal at the original rank.
      const spend=subtotal(row,prior+count)-subtotal(row,prior);
      return {row,id:row.id,changes,result,mob,gain,spend,count};
    }
    for(const row of options) {
      const available=maxSize(row)-(counts[row.id]||0);
      if(row.size>available || (!shards && row.spend==null))continue;
      const candidate=project(row,1);
      if(candidate.gain>0 && candidate.spend>0n)candidates.push(candidate);
      else if(shards && candidate.gain===0 && available>=2*row.size)flat.push({row,available});
    }
    if(!candidates.length)for(const {row,available} of flat) {
      const candidate=nextShardGain(row,available,project);
      if(candidate?.gain>0 && candidate.spend>0n)candidates.push(candidate);
    }
    candidates.sort(compareEfficiency);
    const [best,second]=candidates;
    if(!best)return finish(reason==='max'&&unpriced.length?'unpriced':reason);
    const {row,spend,result,mob,changes}=best;
    let run=steps.at(-1);
    if(run?.id!==row.id) {
      if(steps.length===maxGroups)return finish('switch',row.name);
      run={id:row.id,type:row.type,name:row.name,item:row.item,size:row.size,
        level:row.level+(counts[row.id]||0),count:0,spend:0n,before:previous,tied:false,
        firstRate:costPerLevel(spend,best.gain),firstGain:best.gain,firstCount:best.count,bulk:[],
        runnerUp:second && {name:second.row.name,size:second.count,perLevel:costPerLevel(second.spend,second.gain)}};
      steps.push(run);
    }
    counts=changes;
    previous=mob;
    purchases++;
    totalSpend+=spend;
    run.tied ||= Boolean(second && spend*BigInt(second.gain)===second.spend*BigInt(best.gain));
    if(best.count>row.size)run.bulk.push({start:run.level+run.count,count:best.count,gain:best.gain});
    run.count+=best.count;
    run.spend+=spend;
    const gain=mob.level-run.before.level;
    Object.assign(run,{counts,result,mob,totalSpend,gain,perLevel:costPerLevel(run.spend,gain)});
    if(purchases>=maxPurchases)return finish('limit');
  }
}

// The first run alone is also useful for a single category comparison.
export function forecast(rows,evaluate,model,limit=Infinity) {
  const {steps,stop,next}=nextUpgrades(rows,evaluate,model,1,limit);
  const first=steps[0];
  if(!first)return null;
  return {...first,stop: first.count+first.size>maxSize(first) ? 'max' : stop,next,target:first.mob};
}
