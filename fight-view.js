import {icon, compact, fmt, choice, esc, pct, md, cap} from './ui.js';
import {mobGain} from './model.js?v=7';
import {compatibleReports} from './profile-settings.js?v=2';
import {enemyCurve} from './enemy-curve.js?v=16';
import {attackGap,hasSpareHit} from './combat.js?v=10';
import {immunityHits} from './estimates.js?v=20';

export function testScore(wins,total) {
  return `${wins}/${total} ${total===1?'test':'tests'} passed`;
}

export function levelLabel(model, result,minimum=model.minLevel) {
  if(result.level==null)return '&lt; '+fmt(minimum);
  return (result.capped?'≥ ':'')+fmt(result.level);
}
export function deltaLabel(model,result,base=model.baseline) {
  const gain=mobGain(base,result);
  if(gain==null)return '';
  return `<small class="${gain>0?'positive':gain<0?'negative':''}">${gain>0?'+':''}${fmt(gain)} ${Math.abs(gain)===1?'level':'levels'}</small>`;
}

function input(name,label,value,min,max,step=1) {
  return `<label>${label}<input type="number" required name="${name}" min="${min}" max="${max}" step="${step}" value="${value}"></label>`;
}
export function reportDialog(s) {
  return `<form id="report-form"><p>Use two wins at different strengths in the same zone, with the same pets, gear and spell. Copy the English battle text from the enemy name through the full Player and Enemy summaries.</p>
    <p>Use the enemy HP exactly as shown. Curse has already reduced it. Choose fights without nullified attacks or resurrection.</p>
    <label for="lower">First battle</label><textarea id="lower" name="lower" placeholder="Paste the first victory here" required maxlength="32000"></textarea>
    <label for="higher">Second battle</label><textarea id="higher" name="higher" placeholder="Paste the second victory here" required maxlength="32000"></textarea>
    ${input('ward','Your ward (%)',s.settings.playerWard,0,100,'any')}
    <p>For abbreviated ward with many nines, 100 is a close approximation. The reports replace the saved calibration for ${esc(s.player.Name)} in this browser.</p>
    <div class="error" role="alert" id="report-error"></div>
    <button class="btn primary wide">Use these battles</button></form>`;
}

function enrageSummary(c) {
  const pieces=c.relentlessPieces,nodes=c.relentlessNodes;
  const split=Number.isInteger(pieces) && Number.isInteger(nodes)
    ? `200 base + ${pieces} Relentless gear ${pieces===1?'piece':'pieces'} × 5 + ${nodes} star ${nodes===1?'node':'nodes'} × 1`
    : 'Each Relentless piece adds 5 rounds and each star node adds 1.';
  return `<p><strong>Enrage after round ${fmt(c.enrage)}</strong><br>${split}</p>`;
}

function logComparison(s) {
  const m=s.model, log=m.benchmark;
  if(!log) {
    const reset=m.fitted && m.customRanges?'<button type="button" class="text-btn" data-act="auto-spread">Restore automatic ranges</button>':'';
    if(m.incomingLog) {
      const sample=m.incomingLog;
      const matched=m.calibrated && sample.spellSpread!=null;
      return `<details class="battle-log" ${matched?'open':''}>
        <summary>${fmt(sample.fights)} fights at Worldshaper #${fmt(sample.strength)}</summary>
        <p>Each recorded fight took ${sample.hits} hits. Enemy damage averaged ${compact(sample.avgHit,3)} per hit. The highest fight average was ${compact(sample.maxHit,3)} (${pct(sample.maxHit/sample.avgHit)}). The logger missed ${fmt(sample.skipped)} results.</p>
        ${sample.losses?`<p>The reference build with ${sample.referencePet} won ${fmt(sample.fights-sample.losses)} fights and lost ${fmt(sample.losses)}. ${sample.referencePet==='Resurrect'?
          'Resurrect can trigger on different turns even with the same average damage.':
          'Every loss occurred on the usual final attack.'}
          Both the Resistance and Resurrect samples support the same ±${sample.spread}% enemy damage test. We use it across all three bosses for teams without Sagittarius. Individual rolls can still cause losses.</p>`:
          `<p>Spell damage changed during this run. We use these fights to check the enemy damage range. The ±${sample.spread}% automatic range leaves room above the highest fight average. Higher rolls are still possible.</p>`}
        ${m.base.fight.hits && m.incomingSpread?`<p>At your current mob #${fmt(s.player.Enemy)}, the normal replay averages ${compact(m.base.fight.avgHit,3)} per hit. The high test increases each attack by ${fmt(m.incomingSpread)}%.</p>`:''}
        ${matched?`<p>Your build also wins in ${sample.hits} hits at #${fmt(sample.strength)}. Automatic checks use ±${sample.spellSpread}% spell damage and ±${sample.spread}% enemy damage. The log only covers that strength.</p>
          ${m.spread!==1?'<button type="button" class="text-btn" data-act="stress-spread">Test ±1% spell damage</button>':''}`:''}
      </details>`+reset;
    }
    const ref=m.base?.observationLog;
    if(!ref)return reset;
    const f=m.base.fight;
    const high=m.encounter(ref.strength,m.before,0,ref.maxHit/ref.avgHit-1,'summary');
    const highResult=high.win?`${compact(high.health)} HP left. Another hit would deal about ${compact(high.nextHit)}.`:
      high.win===false?`defeat on hit ${fmt(high.hits)}.`:'turn limit reached.';
    return `<details class="battle-log" open>
      <summary>${fmt(ref.fights)} fights at Worldshaper #${fmt(ref.strength)}</summary>
      <p>The reference build took ${ref.hits} hits in every recorded fight. Damage per hit averaged ${compact(ref.avgHit,3)}. Fight averages ranged from ${compact(ref.minHit)} to ${compact(ref.maxHit)}.</p>
      <p>Your normal replay at this strength takes ${f.hits} hits averaging ${compact(f.avgHit,3)}.</p>
      <p>With normal spells and ${pct(ref.maxHit/ref.avgHit)} incoming damage, your replay shows ${highResult} The stress tests can go beyond this range.</p>
    </details>`+reset;
  }
  const active=s.player.Enemy;
  const replay=m.encounter(log.strength,m.before,0,0,'summary');
  const change=log.spellChange;
  const drift=change
    ? `Spell damage rose ${change.increase}% between consecutive wins. It varied by ${change.earlyDrift}% over the first ${fmt(change.after)} fights and ${change.lateDrift}% over the last ${fmt(log.fights-change.after)}.`
    : `Spell damage shifted by ${log.spellDrift.toFixed(6)}% in the log.`;
  const score=(name,width)=>{
    const result=m.test(active,m.before,width,log.spread);
    const worst=result.worst;
    const detail=worst.win ? worst.hits+' hits · '+(hasSpareHit(worst)?'1 spare':'no spare') : 'lost on hit '+worst.hits;
    return `<div><dt>${name} ±${width}%</dt><dd>${result.wins}/${result.total} · ${detail}</dd></div>`;
  };
  return `<details class="battle-log" ${m.calibrated?'open':''}>
    <summary>${fmt(log.fights)} fights at Worlddrowner #${fmt(log.strength)}</summary>
    <p>The reference build won all ${fmt(log.fights)} recorded fights, taking ${log.hits} enemy hits each time.${log.skipped?' The logger missed '+fmt(log.skipped)+' fights.':''} Fight averages ranged from ${pct(log.minHit/log.avgHit)} to ${pct(log.maxHit/log.avgHit)} around ${compact(log.avgHit,3)} per hit.</p>
    <div class="between text-xs text-zinc-400">Mean HP left <b class="text-zinc-200">${compact(log.meanHP,3)}</b></div>
    <div class="between mt-1 text-xs text-zinc-400">Lowest HP left <b class="text-zinc-200">${compact(log.minHP)}</b></div>
    <p>At the same strength, your current build ${replay.win?'wins after '+fmt(replay.hits)+' hits with '+compact(replay.health)+' HP left':replay.win===false?'falls on hit '+fmt(replay.hits):'reaches the turn limit'} in the normal replay.</p>
    ${m.calibrated?`<h3>Current build at ${fmt(active)}</h3>
      <p>${drift} Both comparisons use ±${fmt(log.spread)}% enemy damage.</p>
      <dl class="my-2">${score('Spells',m.defaultSpread)}${score('Spells',1)}</dl>
      <p>These comparisons show the toughest test. A spare hit is optional.</p>`:
      '<p>The measured spell range only applies to similar builds and strengths. The wider default allows for model error.</p>'}
    <div class="grid justify-items-start gap-2">
      ${m.customRanges?'<button type="button" class="text-btn" data-act="auto-spread">Restore automatic ranges</button>':''}
      ${m.calibrated && m.spread!==1?'<button type="button" class="text-btn" data-act="stress-spread">Test ±1% spell damage</button>':''}
      <button type="button" class="text-btn" data-act="log-spread">Set spells to 0% and enemy to ±${fmt(log.spread)}%</button>
    </div>
  </details>`;
}

function controls(s) {
  const m=s.model, c=m.fitted?s.player.combat:s.calibration;
  const curse=s.settings.testCurse??c.curse;
  const same=curse===c.curse;
  return `<aside class="combat-settings">
    <form id="mob-form" class="panel encounter">
      <h2>${icon('sliders')}Projection settings</h2>
      <div class="fields">
        ${input('spread','Your spells (±%)',m.spread,0,25,.001)}
        ${input('incomingSpread','Enemy damage (±%)',m.incomingSpread,0,25,.1)}
        ${input('step','Mob step',m.step,1,1000)}
        ${input('testCurse','Curse rank',curse,0,100)}
      </div>
      <p>Each range tests the whole fight. Set either to 0 to hold that side steady.</p>
      ${logComparison(s)}
      <p>Current Curse rank ${c.curse}. ${same?'Enemy HP already includes Curse.':`Test enemy HP ×${(.8**(s.settings.testCurse-c.curse)).toPrecision(4)}. Other pet effects stay fixed.`} Use 0 to test without it.</p>
      <button class="btn primary wide">Update simulation</button>
      <button type="button" class="manual" data-act="manual">${icon('sliders')}Mana Conduit &amp; combat readings${icon('right',16)}</button>
    </form>
    <section class="panel reports">
      <h2>${icon('guide')}${m.fitted?'Automatic simulation':'Battle reports'}</h2>
      ${enrageSummary(c)}
      ${m.fitted?`<p>${esc(m.source)} · ${fmt(m.minStrength)}–${fmt(m.maxStrength)}.</p>
      <p>This matchup uses your ${esc(cap(m.readings.element))} spell and ${esc(cap(m.readings.enemy))} resistance.</p>
      <p>${m.base.shieldSize?'Shield '+compact(m.base.shieldSize)+' · ':''}Mana regen ${compact(m.readings.manaRegen)}/s. Both are estimated unless you entered readings.</p>
      <details><summary>Optional calibration</summary>
        <p>Use two victories to compare your own measured enemy scaling. Loading a player always returns to automatic simulation.</p>
        ${compatibleReports(s.player,s.settings,s.calibration)?'<button class="btn wide" data-act="saved-reports">Compare saved battles</button>':''}
        <button class="btn wide" data-act="reports">Import battle reports</button>
      </details>`:`${[m.hi,m.lo].map(f=>`<button class="report" data-act="target" data-id="${f.level}"><span><b>#${fmt(f.level)}</b><small>${fmt(f.hits)} hits · ${compact(f.left)} left</small></span><span>${f.wins!=null&&f.deaths!=null?`${fmt(f.wins)}W / ${fmt(f.deaths)}L`:'Win'}</span>${icon('right',14)}</button>`).join('')}
      <p>These are the recorded counters. Select a report to replay its strength.</p>
      <button class="btn wide" data-act="profile-model">Use automatic simulation</button>
      <button class="btn wide" data-act="reports">Replace battle reports</button>`}
    </section>
  </aside>`;
}

function outcome(title,result) {
  const f=result.normal, worst=result.worst;
  const margin=fight=>fight.nextProtection ? `<span class="tight">${fight.nextProtection} covers the next hit</span>` : hasSpareHit(fight)
    ? '<span class="positive">Can take one more hit</span>'
    : '<span class="tight">Another hit would be fatal</span>';
  return `<div><small>${title}</small><h2 class="${result.wins===result.total?'positive':'negative'}">${testScore(result.wins,result.total)}</h2>
    <span>${f.hits} enemy ${f.hits===1?'hit':'hits'} · ${f.win?compact(f.health)+' HP left':f.health>0?'Hit limit':'Defeat'}</span>
    ${f.blocked||f.revives?`<small>${[f.blocked?fmt(f.blocked)+' blocked':'',f.revives?fmt(f.revives)+(f.revives===1?' revive':' revives'):''].filter(Boolean).join(' · ')}</small>`:''}
    ${f.win?`<small>Next hit ≈ ${compact(f.nextHit)}<br>${margin(f)}</small>`:''}
    ${result.total>1?`<small class="worst">Worst case · ${worst.win?compact(worst.health)+' HP left<br>'+margin(worst):`Lost on hit ${worst.hits}`}</small>`:''}
  </div>`;
}

function chart(base,next) {
  const max=Math.max(base.hits,next.hits,1);
  const height=Math.ceil(Math.max(...base.history.map(v=>v.health),...next.history.map(v=>v.health),100)/50)*50;
  const line=(fight,key,color,dash)=>{
    const points=fight.history.map((v,i)=>`${(Math.max(0,i-1)/max*590).toFixed(2)},${(204-200*v[key]/height).toFixed(2)}`);
    return `<polyline fill="none" stroke="${color}" stroke-width="2.6" ${dash?'stroke-dasharray="7 5" opacity=".6"':''} points="${points.join(' ')}"/>`;
  };
  return `<div class="legend"><span>Player HP</span><span>Enemy HP</span><span>Current build</span></div>
    <svg class="plot" viewBox="-58 -10 670 241" role="img" aria-label="Normal damage replay. Current build dashed and upgraded solid, showing percent of starting HP and shield by enemy hit.">
      ${[0,.25,.5,.75,1].map(n=>`<text x="-10" y="${209-n*200}" text-anchor="end">${fmt(height*n)}%</text><path stroke="#343342" d="M0 ${204-n*200}h590"/>`).join('')}
      ${[0,.25,.5,.75,1].filter(v=>max>=4||[0,1].includes(v)).map(n=>`<text x="${590*n}" y="227" text-anchor="middle">${Math.round(n*max)}</text>`).join('')}
      ${[base,next].map(v=>line(v,'health','#69dbb2',v===base)+line(v,'enemy','#df9a74',v===base)).join('')}
    </svg>
    <div class="caption">Enemy hits · Normal damage · HP includes shield and healing</div>`;
}

function comparison(s) {
  const mdSteps=s.sequence?.steps??[], shardSteps=s.shardSequence?.steps??[];
  const shards=Boolean(s.solo?.shards);
  const steps=shards?shardSteps:mdSteps;
  const rows=(s.rows??[]).filter(r=>r.count);
  const index=s.solo?s.solo.stepIndex:0;
  const lowerCost=s.solo?.lowerCost;
  const step=lowerCost?steps[index]?.alternative:steps[index];
  const selected=step??s.solo??rows[0];
  const stepKey=(i,isShard,save)=>{
    if(isShard)return (save?'shard-save-':'shard-')+i;
    if(save)return 'save-'+i;
    return i?'step-'+i:'top';
  };
  const key=step?stepKey(index,shards,lowerCost):s.solo?.petKey??s.solo?.id??'top';
  const title=r=>r.name+' +'+fmt(r.count);
  // The first recommendation is the default option. Later entries replay
  // all preceding steps, including repeated purchases of the same upgrade.
  const sequence=(list,isShard)=>list.map((r,i)=>choice(stepKey(i,isShard,false),
    (i?'Through step '+(i+1):'Step 1')+' · '+title(r),key)+
    (r.alternative?choice(stepKey(i,isShard,true),'Step '+(i+1)+' · Save '+compact(r.alternative.saved)+
      (isShard?' shards':' MD'),key):'')).join('');
  const singles=rows.map(r=>choice(r.id,title(r),key)).join('');
  const primary=mdSteps.length?`<optgroup label="Recommended upgrades">${sequence(mdSteps,false)}</optgroup>`:
    choice('top',rows.length?'Top purchase · '+title(rows[0]):'Current build',key);
  const shardGroup=shardSteps.length?`<optgroup label="Shard upgrades">${sequence(shardSteps,true)}</optgroup>`:'';
  const pets=s.petPlan?.alternatives??[];
  const petOptions=pets.map(t=>choice(t.petKey,t.team.map(p=>p.name).join(' · ')+' — '+fmt(t.mob.level),key));
  const options=primary+shardGroup+(mdSteps.length||shardSteps.length?
    `<optgroup label="Individual upgrades">${singles}</optgroup>`:singles)+
    (pets.length?`<optgroup label="Combat pet teams">${petOptions.join('')}</optgroup>`:'');
  let summary='';
  if(selected?.petKey) {
    const names=list=>list.map(p=>esc(p.name)+' Lv. '+fmt(p.level)).join(', ');
    const c=selected.build.combat;
    summary=`<p><strong>Current pets</strong> · ${names(s.petPlan.active)||'None'}<br>
      <strong>Test team</strong> · ${names(selected.team)}<br>
      Current gear and Conduit. No upgrades applied.
      ${c.immunity?`Immunity blocks up to ${immunityHits(c)} hits after the Reckless penalty.`:''}
      ${c.resurrect?`Resurrect can restore full health ${c.resurrect} times. This estimate excludes shield restoration.`:''}</p>`;
  }
  if(step) {
    const names=new Map(steps.slice(0,index+1).map(r=>[r.id,r.name]));
    const totals=[...names].filter(([id])=>step.counts[id]).map(([id,name])=>esc(name)+' +'+fmt(step.counts[id])).join(' · ');
    const label=lowerCost?'Lower cost for step '+(index+1):index?'Steps 1–'+(index+1):'Step 1';
    const total=step.totalSpend;
    const price=total==null?'unavailable':shards?
      `<span title="${fmt(total)} shards">${compact(total)} shards</span>`:md(total);
    summary=`<p><strong>${shards?'Shard upgrades · ':''}${label}</strong> · ${totals}
      <br>Total cost ${price}</p>`;
  }
  return {selected,options,summary};
}

function targetReason(m,build,target,jump,label) {
  const {level,nextHitLevel}=target;
  if(level==null)return `<p>${label} · No qualifying step in the modeled range.</p>`;
  if(!nextHitLevel)return `<p>${label} · No higher attack count in range. Using the win limit.</p>`;
  const path=[`Next hit at ${jump(nextHitLevel,fmt(nextHitLevel))}`];
  // Keep long descents readable. Link the first and final failed checks.
  const steps=(nextHitLevel-level)/attackGap;
  const failed=steps>4?[1,2,null,steps-1]:Array.from({length:steps-1},(_,i)=>i+1);
  for(const step of failed) {
    if(step==null){path.push('…');continue;}
    const n=nextHitLevel-step*attackGap;
    const {wins,total}=m.test(n,build);
    path.push(`${jump(n,fmt(n))} <span class="tight">${wins}/${total}</span>`);
  }
  path.push(`${jump(level,fmt(level))} <span class="positive">${m.quantity}/${m.quantity}</span>`);
  return `<div class="step-comparison"><strong>${label}</strong><span>${path.join(' → ')}</span></div>`;
}

function checkBreakdown(level,base,next,label,upgraded) {
  if(!base.cases)return '';
  const percent=x=>(100*(1+x)).toLocaleString('en-US',{maximumFractionDigits:6})+'%';
  const table=(title,{cases})=>{
    const spells=[...new Set(cases.map(c=>c.out))], damage=[...new Set(cases.map(c=>c.inc))];
    const cell=c=>`<td class="${c.win?'positive':'negative'}">${c.win?'Win':c.win===false?'Loss':'Limit'} · ${fmt(c.hits)}</td>`;
    return `<table class="checks"><caption>${title} · #${fmt(level)}</caption>
      <thead><tr><th scope="col">Spells</th>${damage.map(inc=>`<th scope="col">Enemy<br>${percent(inc)}</th>`).join('')}</tr></thead>
      <tbody>${spells.map(out=>`<tr><th scope="row">${percent(out)}</th>${cases.filter(c=>c.out===out).map(cell).join('')}</tr>`).join('')}</tbody>
    </table>`;
  };
  const same=base.cases.every((c,i)=>c.win===next.cases[i].win && c.hits===next.cases[i].hits);
  return `<details class="check-breakdown"><summary>${base.total===1?'What does this check test?':'What do the '+base.total+' checks test?'}</summary>
    <p>Each cell shows the result and enemy hit count for one fight. Rows change your spell damage. Columns change incoming damage. Both stay at the indicated percentage of their estimates for the whole fight.</p>
    ${table(same?label+' and '+upgraded:label,base)}${same?'':table(upgraded,next)}
    <p>100% uses normal damage. The ranges test how sensitive the result is to estimation errors. Passing every check cannot guarantee a win in game.</p>
  </details>`;
}

function attackSummary(m,active,jump) {
  if(!m.timing)return '';
  const {edge,weak,strong,spellGain,spellDrop,overkill}=m.timing;
  const {level,hits,nextHits}=edge;
  const mob=n=>jump(n,fmt(n));
  const count=n=>fmt(n)+(n===1?' hit':' hits');
  const percent=x=>(x*100).toLocaleString('en-US',{maximumSignificantDigits:4})+'%';
  const end=m.test(level,m.before), next=m.test(level+1,m.before);
  const score=result=>`${result.wins}/${result.total} ${result.total===1?'test':'tests'} passed`;
  const sameCount=end.wins===end.total && end.worst.hits<=hits;
  const timing=weak===strong?'All tested spell strengths give the same cutoff.':
    `With the weakest spells, the last mob within ${count(hits)} is ${weak==null?'below the modeled range':mob(weak)}. With the strongest spells it is ${strong===m.maxStrength?'at least ':''}${mob(strong)}. These two limits only check spell damage.`;
  return `<div class="step-comparison"><strong>Current build · normal spells</strong>
    <span>${count(hits)} through ${mob(level)} → ${count(nextHits)} at ${mob(level+1)}</span></div>
    <p>At ${fmt(level)}, ${score(end)}${sameCount?' within '+count(hits):''}. At ${fmt(level+1)}, ${score(next)}${edge.fatal?' and the normal replay loses':''}.</p>
    <details><summary>What changes the attack count?</summary>
      <p>At the profile mob ${mob(active)}, the finishing spell volley deals ${compact(overkill)} excess damage. A drop of more than ${percent(spellDrop)} in spell damage would let the enemy attack again.</p>
      <p>To finish ${mob(level+1)} within ${count(hits)}, the current build needs about ${percent(spellGain)} more spell damage. This includes Poison and the change in enemy Ward.</p>
      <p>${timing} The spell range tests uncertainty in the estimate. Incoming damage affects survival and the spare hit.</p>
    </details>`;
}

export function fightPage(s) {
  const m=s.model, c=m.fitted?s.player.combat:s.calibration;
  const {selected,options,summary}=comparison(s);
  const before=selected && !selected.petKey?m.purchaseBefore:m.before;
  const after=selected?.petKey?selected.build:selected?m.build(selected.result??s.evaluate(selected.counts??{[selected.id]:selected.count})):m.purchaseBefore;
  const label=before.power!==m.before.power || before.curseRatio!==m.before.curseRatio?'Before purchase':'Current';
  const upgraded=selected?.petKey?'Pet swap':selected?'Upgraded':'Test settings';
  const recommended=m.recommended(before), projected=m.recommended(after);
  const limit=m.exactCeiling(before), upgradedLimit=m.exactCeiling(after);
  // Purchase replays start at the exact target shown in the plan. The
  // mob step only controls manual navigation and the gear comparison.
  const predicted=selected?.mob??projected;
  const target=Math.max(m.minStrength,Math.min(m.maxStrength,s.target??predicted.level??m.hi?.level??s.player.Enemy));
  const base=m.test(target,before), next=m.test(target,after);
  const note=m.fitted && target!==s.player.Enemy && enemyCurve(s.player.Zone,target)?.projectionNote;
  const above=limit.level!=null && !limit.capped?m.test(limit.level+1,before):null;
  const jump=(to,label)=>`<button type="button" class="text-btn" data-act="target" data-id="${to}" ${to<m.minStrength||to>m.maxStrength?'disabled':''}>${label}</button>`;
  const mob=result=>result.level==null?'—':jump(result.level,levelLabel(m,result));
  const span=m.fitted?0:m.hi.level-m.lo.level;
  return `<div class="layout battle-layout"><section class="panel sim">
    <div class="between"><h2>Battle simulator</h2><button class="text-btn" data-act="back">Investments</button></div>
    <label for="build">Compare current build with</label>
    <select id="build" ${selected||s.petPlan?.alternatives?.length?'':'disabled'}>${options}</select>
    ${summary}
    <div class="ceiling">
      <div><small>${label==='Current'?'Recommended mob':'Recommended mob · before purchase'}</small><b>${mob(recommended)}</b></div>
      ${icon('arrow',23)}
      <div><small>${selected?.petKey?'After pet swap':selected?'After upgrade':upgraded}</small><b>${mob(projected)}</b>${deltaLabel(m,projected,recommended)}</div>
    </div>
    <p>Starting at the win limit, we find the first stronger mob that takes an extra attack at normal spell damage.
      From there we step down ${attackGap} levels at a time until ${m.quantity===1?'the active test passes':'all '+m.quantity+' tests pass'}. A spare hit is optional.</p>
    ${targetReason(m,before,recommended,jump,label)}
    ${projected.level!==recommended.level || projected.nextHitLevel!==recommended.nextHitLevel?targetReason(m,after,projected,jump,upgraded):''}
    <div class="step-comparison">
      <strong>Win limit</strong>
      <span>${mob(limit)} → ${mob(upgradedLimit)} ${deltaLabel(m,upgradedLimit,limit)}</span>
    </div>
    <p>The win limit requires a win in every test. ${above?`At ${jump(limit.level+1,fmt(limit.level+1))}, the starting build passed ${above.wins}/${above.total} tests.`:
      limit.capped?'The starting build passes at the highest modeled strength.':'No modeled level passes every test on the starting build.'}
      </p>
    <form id="target-form">
      <label for="strength">Test mob strength</label>
      <div class="lookup">${jump(target-m.step,'−'+fmt(m.step))}<input id="strength" name="strength" aria-label="Target mob strength" type="number" required value="${target}" min="${m.minStrength}" max="${m.maxStrength}">${jump(target+m.step,'+'+fmt(m.step))}<button class="btn">Test</button></div>
    </form>
    <div class="between shortcuts">${m.fitted?jump(s.player.Enemy,'Current '+fmt(s.player.Enemy)):jump(m.hi.level,'Recorded '+fmt(m.hi.level))}${predicted.level?jump(predicted.level,'Projected '+fmt(predicted.level)):''}</div>
    ${note && note!==m.projectionNote?`<p class="tight">${esc(note)}</p>`:''}
    ${attackSummary(m,s.player.Enemy,jump)}
    <div class="outcomes">${outcome(label+' · #'+fmt(target),base)}${outcome(upgraded+' · #'+fmt(target),next)}</div>
    ${checkBreakdown(target,base,next,label,upgraded)}
    ${chart(base.normal,next.normal)}
    <details><summary>Damage and healing at #${fmt(target)}</summary>
      <dl>${[['Enemy HP after Curse','enemyHP'],['Spell damage','direct'],['Poison damage','poison'],['Healing','healed'],['HP remaining','health']].map(([k,key])=>`<div><dt>${k}</dt><dd>${compact(base.normal[key])} → ${compact(next.normal[key])}</dd></div>`).join('')}</dl>
    </details>
    <details><summary>How these estimates work</summary>
      ${m.fitted?'<p>The simulator tests the mob listed in your profile, then checks higher and lower strengths. Enemy HP, Ward and attack are fitted to the available data. Results depend on your current equipment, pets and mana settings.</p>':`<p>From ${fmt(m.lo.level)} to ${fmt(m.hi.level)} we measured ${pct(Math.exp(m.hpRate*span))} enemy HP and inferred ${pct(Math.exp(m.attackRate*span))} incoming damage per hit before enrage. We extend those rates locally. Estimates get less reliable farther from the two reports.</p>`}
      <p>Poison takes ${fmt(c.poison*.2)}%${selected?.petKey?' → '+fmt(after.combat.poison*.2)+'%':''} of remaining enemy HP after each hit. Raging and Reckless add ${fmt(c.raging*.3*2**c.reckless)}% of opening damage per hit.</p>
      ${c.immunity||c.resurrect||after.combat?.immunity||after.combat?.resurrect?'<p>The model applies Immunity first, starting with a lethal hit. Poison continues during blocks. Each Reckless piece removes two Immunity levels. Resurrect restores base HP once per level. The exact order of these effects is estimated.</p>':''}
      ${m.fitted?'<p>Incoming damage accounts for Reckless and the matching elemental resistance relative to the equipment used to measure each boss. The resistance multiplier is approximate.</p>':''}
      ${m.fitted?'<p>Base healing per hit is 0.01 × level × Health boost × √Spirit × √Stamina. Each Renewing piece adds one base heal. The Regeneration pet heals separately.</p>':''}
      <p>The build has an enrage threshold of ${c.enrage} hits${c.enrage>200?' including Relentless bonuses':''}. ${c.sagittarius?'Sagittarius limits enemy damage growth to 7% per hit after enrage.':'Enemy damage grows by 10% per hit after enrage.'} ${c.aries?'Aries is modeled as ×1.03 per volley starting on volley '+(c.enrage+1)+'. Its exact timing is uncertain.':''} ${c.libra?'Libra allows healing above max HP.':''}</p>
      <p>These are deterministic stress tests. The true distribution of damage rolls is unknown. Tested levels range from ${fmt(m.minStrength)} to ${fmt(m.maxStrength)}. Load your player again after changing builds.</p>
    </details>
  </section>${controls(s)}</div>`;
}
