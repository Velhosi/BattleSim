import {elements, items, zones} from './data.js';
import {defaultSize, quantity, battle, manaState, conduitLogCost, cost, mobGain, compareEfficiency} from './model.js?v=7';
import {icon, fmt, compact, md, esc, cap, groupNames, choice} from './ui.js';
import {levelLabel, deltaLabel, testScore} from './fight-view.js?v=22';
import {profileModel} from './profile-model.js?v=22';
import {immunityHits} from './estimates.js?v=20';
import {autoReadings} from './auto-stats.js?v=2';
import {reportSettings} from './profile-settings.js?v=2';
import {enemyRanges,openingOnly} from './enemy-curve.js?v=16';
import {attackGap,hasSpareHit,makeProjection} from './combat.js?v=10';

export function playerStatus(s) {
  const p=s.player;
  const badge=s.syncing?'Loading…':s.source;
  return `<span class="flex items-center gap-2"><i class="dot ${!s.syncing&&s.source==='Live'?'live':''}"></i>
    <b class="text-zinc-200">${esc(p.Name)}</b> · Lv. ${fmt(p.Level)}</span>
    <span>${cap(s.settings.element)} · ${zones[p.Zone]?.[0]||'Unknown zone'}</span>
    <span>Enemy <b class="text-zinc-200">${fmt(p.Enemy)}</b></span>
    <span>${badge}${s.time && !s.syncing?' · '+new Date(s.time).toLocaleTimeString([],{hour:'numeric',minute:'2-digit',second:'2-digit'}):''}</span>
    <button class="text-btn ml-auto" data-act="manual">${icon('sliders',14)}More settings</button>`;
}

function unavailable(s) {
  const bounds=enemyRanges[s.player?.Zone];
  if(!s.player?.Enemy)return 'No mob is selected on this profile. Select one in Manarion and load the player again.';
  const local='For a local estimate, open Battle simulator and add two victories at different strengths with the same build.';
  if(!bounds)return 'This zone has no shared enemy measurements yet. '+local;
  if(openingOnly(s.player.Zone,s.player.Enemy))
    return 'The simulator can estimate the first hit here. Mob recommendations need enemy HP and Ward, currently available from '+fmt(bounds[0])+' to '+fmt(bounds[1])+'.';
  if(s.player.Enemy<bounds[0] || s.player.Enemy>bounds[1])
    return `The selected mob is outside the modeled range of ${fmt(bounds[0])}–${fmt(bounds[1])} for this zone. ${local}`;
  return 'The profile is missing combat stats needed for this fight. Check that battle gear is equipped.';
}

export function marginWarning(fight) {
  if(!fight || fight.wins!==fight.total)return '';
  const normal=!hasSpareHit(fight.normal);
  const f=normal?fight.normal:fight.worst;
  if(!f.win || hasSpareHit(f))return '';
  return `Tight win at the current mob. ${normal?'At normal damage':'In the toughest test'}, ${compact(f.health)} HP remains and another hit would deal about ${compact(f.nextHit)}.`;
}

export function farmingSummary(s) {
  const m=s.model;
  if(!m || !s.currentFight)return '';
  const {wins,total,normal}=s.currentFight, active=s.player.Enemy;
  const target=m.recommended(m.before),limit=m.exactCeiling(m.before);
  const result=wins===total&&!marginWarning(s.currentFight)?'positive':wins?'tight':'negative';
  const direction=target.level>active?'Up':target.level<active?'Down':'Hold';
  const change=target.level===active?'Hold here':direction+' '+fmt(Math.abs(target.level-active));
  const point=(label,value,level,detail)=>`<button data-act="replay" data-id="${level??''}" ${level==null?'disabled':''}>
    <small>${label}</small><span>${value} ${icon('right',15)}</span><small>${detail}</small></button>`;
  const score=testScore(m.quantity,m.quantity);
  const gap=target.level==null?0:limit.level-target.level;
  const limitNote=limit.capped?'Search limit reached':gap>0?'+'+fmt(gap)+' vs. target':'';
  // A build can already clear a later round than its selected mob.
  // Keep the dashboard's next hit aligned with the recommendation.
  const different=target.nextHitLevel!=null && (!m.roundEdge || target.nextHitLevel!==m.roundEdge.level+1);
  const edge=different?null:m.roundEdge;
  const transition=edge?m.test(edge.level+1,m.before):null;
  const timing=different?point('Next enemy hit · win limit',fmt(target.nextHitLevel),target.nextHitLevel,
    target.level==null?'Normal spell timing':fmt(target.nextHitLevel-target.level)+' levels above target'):
    edge?point('Next enemy hit · current mob',fmt(edge.level+1),edge.level+1,
    `${fmt(edge.hits)} → ${fmt(edge.nextHits)} hits · <span class="${transition.wins<transition.total?'tight':''}">${transition.wins}/${transition.total} passed</span>`):'';
  return `<section class="panel farm-summary${timing?' with-timing':''}" aria-label="Current build mob estimates">
    ${point('Current mob',fmt(active),active,`<span class="${result}">${testScore(wins,total)}</span> · ${fmt(normal.hits)} ${normal.hits===1?'hit':'hits'}`)}
    ${point('Recommended mob',target.level==null?'—':levelLabel(m,target),target.level,
      target.level==null?'No qualifying mob in range':`<span class="positive">${score}</span> · ${target.capped?'Search limit reached':change}`)}
    ${point('Win limit',limit.level==null?'—':levelLabel(m,limit),limit.level,
      limit.level==null?'No mob passed every test':score+(limitNote?' · '+limitNote:''))}
    ${timing}
  </section>`;
}

function sortedRows(s) {
  const rows=s.rows.filter(row=>s.filter==='all'||row.group===s.filter);
  const field=r=>s.sort==='mob'?r.mob?.level:r[s.sort];
  return rows.sort((a,b)=>{
    const x=field(a),y=field(b);
    if(x==null||y==null)return Number(x==null)-Number(y==null);
    if(s.sort==='perLevel')return s.order*compareEfficiency(a,b);
    return s.order*(x<y?-1:x>y?1:0);
  });
}

const purchaseLabel=r=>'+'+fmt(r.count)+(r.count===1?' rank':' ranks');
const costLabel=r=>r.spend==null?'No price':md(r.spend);
const gainLabel=r=>r.gain==null?'—':`<span class="${r.gain>0?'positive':r.gain<0?'negative':'flat'}">${r.gain>0?'+':''}${fmt(r.gain)}</span>`;
const baselineName=m=>m.purchaseBefore.power===m.before.power && m.purchaseBefore.curseRatio===m.before.curseRatio?'Recommended mob':'Recommended mob · test settings';
const targetRule=`Starting at the next enemy hit above each build’s win limit, we step down ${attackGap} levels at a time until every test passes.`;

function amountField(row) {
  if(!row.count)return '<small>Max rank</small>';
  const custom=row.size!==defaultSize(row);
  return `<input class="amount ${custom?'custom':''}" aria-label="${row.name} ranks to add" data-size="${row.id}"
    title="Add ranks, for example 100k or 1M" maxlength="16" autocomplete="off" spellcheck="false"
    value="${fmt(row.count)}">`;
}

function referenceGain(r) {
  if(r.defaultGain==null)return '';
  return `<small class="mt-1 whitespace-nowrap text-[11px]">${compact(defaultSize(r))} → ${gainLabel({gain:r.defaultGain})}</small>`;
}

// A separate cumulative sequence spends bound shards at their actual rank costs.
const shardCost=n=>`<span title="${fmt(n)} shards">${compact(n)} shards</span>`;
export function shardPicks(s) {
  if(!s.model || !s.shardSequence)return '';
  const {steps,stop}=s.shardSequence;
  if(!steps.length) {
    const reason=stop==='range' || stop==='unknown'?'Shard gains are outside the tested range.':
      'No shard boost raises the recommended mob at these amounts.';
    return `<p class="mx-4 mt-0 text-xs sm:mx-5">${reason}</p>`;
  }
  return `<section class="shard-picks">
    <div class="between"><h3>Next ${steps.length} shard ${steps.length===1?'investment':'investments'}</h3>
      <small>Buy in order · Lowest shards per level</small></div>
    <div class="shard-options">${steps.map((r,i)=>`
      <button data-act="shard-step" data-id="${i}" data-boost="${r.id}" title="${r.name} · ${fmt(r.level)} → ${fmt(r.level+r.count)} · ${compact(r.perLevel)} shards per level">
        <span class="shard-name"><span>${i+1}.</span> ${r.name} ${icon('right',13)}</span>
        <strong>${gainLabel(r)} ${r.gain===1?'level':'levels'}</strong>
        <small><b class="text-zinc-200">+${compact(r.count)} ${r.count===1?'rank':'ranks'}</b> → ${fmt(r.level+r.count)}</small>
        <small>${shardCost(r.spend)} · Mob ${levelLabel(s.model,r.mob)}</small>
      </button>`).join('')}</div>
  </section>`;
}

export function rankedTable(s) {
  const m=s.model;
  const headers={spend:'Cost',mob:'Strength',gain:'Gain',...(m?{perLevel:'MD / level'}:{})};
  const heading=(key,title)=>{
    const sorted=s.sort===key;
    const active=m||key==='spend'||key==='rank';
    return `<th class="${key}" aria-sort="${sorted?s.order<0?'descending':'ascending':'none'}">${active?
      `<button data-act="sort" data-id="${key}" aria-label="Sort by ${key==='rank'?'rank':title}">${title}${sorted&&key!=='rank'?icon('sort',13):''}</button>`:title}</th>`;
  };
  return `<div class="headings flex flex-wrap items-center justify-between gap-3 px-4 pt-4 sm:px-5">
    <h2>Investment rankings</h2>
    <div class="filters" aria-label="Upgrade category">${Object.entries(groupNames).map(([k,v])=>`<button data-act="filter" data-id="${k}" aria-pressed="${k===s.filter}">${v}</button>`).join('')}</div>
    </div>
    <div class="flex items-center justify-between gap-2 px-4 py-3 text-xs sm:px-5">
      ${m?`<button class="mob-baseline" data-act="simulate">${baselineName(m)} <b>${levelLabel(m,m.purchaseBaseline)}</b><span class="hidden sm:inline"> · ${m.purchaseBaseline.level==null?'Below range':testScore(m.quantity,m.quantity)}</span>${icon('right',14)}</button>`:
        `<button class="text-btn" data-act="simulate">Check simulation ${icon('right',14)}</button>`}
      <button class="text-btn shrink-0" data-act="amounts">${icon('sliders',14)}Set amounts</button>
    </div>
    ${shardPicks(s)}
    <table class="purchases">
      <thead><tr>${heading('rank','#')}<th>Upgrade</th><th class="amount-column">Add ranks</th>
      ${Object.entries(headers).map(([k,v])=>heading(k,v)).join('')}<th class="end"></th></tr></thead>
      <tbody>${sortedRows(s).map(r=>`<tr data-act="detail" data-id="${r.id}" class="${r.rank===1&&r.gain>0?'best':''}">
        <td class="rank">${m?r.rank:'—'}</td>
        <td><button class="item" aria-label="View ${r.name} ${purchaseLabel(r)} details">${r.name}<small>${fmt(r.level)}</small></button></td>
        <td class="amount-column">${amountField(r)}</td>
        <td class="spend">${r.count && r.spend!=null?`<span title="${fmt(r.spend)} MD">${compact(r.spend)}<span class="hidden sm:inline"> MD</span></span>`:r.count?'No price':'—'}</td>
        <td class="mob">${m&&r.count?levelLabel(m,r.mob):'—'}<small class="mobile-gain">${m&&r.count?gainLabel(r)+' levels'+referenceGain(r):''}</small></td>
        <td class="gain">${r.count?gainLabel(r)+referenceGain(r):'—'}</td>
        ${m?`<td class="perLevel">${r.perLevel==null?'—':`<span title="${fmt(r.perLevel)} MD per mob level">${compact(r.perLevel)}</span>`}</td>`:''}
        <td class="end">${icon('right',14)}</td>
      </tr>`).join('')}</tbody>
    </table>
    <div class="px-4 py-3 text-xs leading-5 text-zinc-400 sm:px-5">Change amounts using numbers, K or M. ${m?'Each row shows one purchase from your current build. Rank follows the lowest MD per recommended mob level.':'Strength estimates are unavailable for this profile.'}</div>`;
}

export const amountGroups=[
  ['All shard boosts',r=>r.type==='shard'],
  ['Spellpower and Ward',r=>r.type==='dust'],
  ['Active spell',r=>r.type==='tome' && r.id!==24],
  ['Mana Shield',r=>r.id===24],
  ['Elemental resistance',r=>r.type==='resist']
];

export function amountsForm(s) {
  return `<form id="amounts-form"><p>Set the number of ranks per purchase for each group. Use 1M for 1,000,000. You can also edit individual rows.</p>
    ${amountGroups.map(([label,match],i)=>{
      const group=s.rows.filter(r=>match(r)&&r.count);
      if(!group.length)return '';
      const mixed=group.some(r=>r.count!==group[0].count);
      return `<label>${label}<input name="group${i}" autocomplete="off" maxlength="16" placeholder="${mixed?'Mixed · leave blank to keep':'Default '+fmt(defaultSize(group[0]))}" value="${mixed?'':fmt(group[0].count)}"></label>`;
    }).join('')}
    <div class="actions"><button type="button" class="text-btn mr-auto" data-act="reset-amounts">Restore defaults</button><button class="btn primary">Apply amounts</button></div>
  </form>`;
}

export function recommendation(s) {
  const m=s.model, {steps=[],baseline,stop,unpriced=[]}=s.sequence??{};
  const heading='<h2>Next 5 upgrades</h2>';
  if(!m)return heading+`<p>${unavailable(s)}</p><button class="btn wide" data-act="simulate">Open simulator</button>`;
  const notes={
    unknown:'No starting mob in the tested range qualifies for a recommendation.',
    flat:'No priced purchase raises the recommended mob. Try a larger purchase amount.',
    unpriced:'Add missing quotes in Market prices to compare costs.',
    range:'The remaining projections reach the end of the tested mob range.',
    max:'No full purchase fits within the remaining ranks.'
  };
  const notice=(steps.length<5 || stop==='range'?`<p class="mb-0">${notes[stop]||'No upgrade gains a mob level at these amounts.'}</p>`:'')+
    (unpriced.length && stop!=='unpriced'?`<p class="mb-0 text-xs">Excluded ${unpriced.length} ${unpriced.length===1?'upgrade':'upgrades'} without <a href="#market">market prices</a>.</p>`:'');
  if(!steps.length)return heading+notice+`<button class="btn wide" data-act="simulate">Open simulator</button>`;
  const last=steps.at(-1);
  return `${heading}
    <p class="mt-1 mb-3 text-xs">From recommended mob ${levelLabel(m,baseline)}<br>Lowest MD per level after each purchase</p>
    <ol class="upgrade-sequence">
      ${steps.map((r,i)=>`<li><button data-act="upgrade-step" data-id="${i}">
        <span class="step-index">${i+1}</span>
        <span class="step-info"><b>${r.name} <span>+${fmt(r.count)}</span></b>
          <small>${costLabel(r)} · <span class="whitespace-nowrap" title="${fmt(r.perLevel)} MD per mob level">${compact(r.perLevel)}/level</span></small></span>
        <span class="step-mob"><b>${gainLabel(r)}<span class="sr-only"> levels</span></b><small>Mob ${levelLabel(m,r.mob)}</small></span>
        ${icon('right',13)}
        ${r.alternative?`<small class="col-span-3 col-start-2 text-violet-300">Save ${compact(r.alternative.saved)} MD if stopping here</small>`:''}
      </button></li>`).join('')}
    </ol>
    <div class="between mt-3 text-[13px]"><b>Total gain</b><b class="positive">+${fmt(last.mob.level-baseline.level)} levels</b></div>
    <div class="between mt-1 text-xs text-zinc-400"><span>Combined cost</span>${last.totalSpend==null?'No price':md(last.totalSpend)}</div>
    ${notice}
    <button class="btn wide" data-act="simulate-step" data-id="${steps.length-1}">Simulate ${steps.length===1?'upgrade':'all '+steps.length+' upgrades'} ${icon('arrow',15)}</button>`;
}

export function stepDetails(s,index,shards=false) {
  const {steps,baseline}=shards?s.shardSequence:s.sequence;
  const money=shards?shardCost:md;
  const replayFlag=shards?' data-shards':'';
  const step=steps[index], m=s.model;
  const purchases=step.count/step.size;
  const next=steps[index+1];
  const before=step.before;
  const reach=levelLabel(m,step.mob);
  const lines=[
    ['Rank',fmt(step.level)+' → '+fmt(step.level+step.count)],
    ['Purchase size',fmt(step.size)+(step.size===1?' rank':' ranks')],
    ['Purchases',fmt(purchases)],
    ...(!shards && step.item!==1?[[items[step.item][0]+' quantity',fmt(quantity(step,step.count))]]:[]),
    ['Step cost',money(step.spend)],
    [shards?(purchases>1?'Average shards per level':'Shards per level'):
      (purchases>1?'Average MD per level':'MD per level'),money(step.perLevel)],
    ['Recommended mob',levelLabel(m,before)+' → '+reach],
    ['Step gain',gainLabel(step)+' levels'],
    ...(index>0?[
      ['Gain since start',gainLabel({gain:step.mob.level-baseline.level})+' levels'],
      ['Cost through step '+(index+1),money(step.totalSpend)]
    ]:[]),
    ...(next?[['Next upgrade',next.name+' +'+fmt(next.count)]]:[])
  ];
  const alt=step.alternative, second=step.runnerUp;
  const bulk=step.bulk??[];
  const lead=bulk.length?`This step combines ${fmt(purchases)} purchases of ${fmt(step.size)} ranks.`:
    `${step.name} had the lowest cost per level for ${fmt(purchases)} ${purchases===1?'purchase':'consecutive purchases'}.`;
  const comparison=second?`The first comparison favored ${step.name} at ${money(step.firstRate)} per level over ${second.name} +${fmt(second.size)} at ${money(second.perLevel)} per level.`:
    'Only this upgrade raised the recommended mob at the start of the step among eligible options.';
  const single=index>0 && !shards && s.rows?.find(r=>r.id===step.id && r.count===step.firstCount);
  const changed=single && single.gain!=null && (single.gain!==step.firstGain || single.perLevel!==step.firstRate);
  const singleRate=single?.perLevel==null?'':` · ${money(single.perLevel)}/level`;
  return `<h2>${step.name} · ${purchaseLabel(step)}</h2>
    <p>${lead} ${comparison}${step.tied?' Equal rates favor the smaller total cost.':''}</p>
    ${changed?`<div class="callout"><b>${step.name} +${fmt(step.firstCount)} · One purchase</b>
      <div class="between mt-1"><span>Current build</span><span>${gainLabel(single)} levels${singleRate}</span></div>
      <div class="between"><span>After step ${index}</span><span>${gainLabel({gain:step.firstGain})} levels · ${money(step.firstRate)}/level</span></div>
    </div>`:''}
    ${bulk.length?`<div class="callout">When no single purchase raised the recommended mob, the simulator compared larger purchases of each boost.
      ${bulk.map(b=>`<div class="mt-1">From rank ${fmt(b.start)}, another ${fmt(b.count)} ranks gained ${fmt(b.gain)} levels.</div>`).join('')}</div>`:''}
    ${alt?`<div class="callout">
      <b>Stopping at ${reach}?</b>
      <p class="my-1">Skip ${alt.removed.map(r=>r.name+' +'+fmt(r.count)).join(' and ')} and save ${money(alt.saved)}. This reaches ${levelLabel(m,alt.mob)} for ${money(alt.totalSpend)} from your starting build. Later steps assume all earlier purchases.</p>
      <button class="text-btn mt-1" data-act="simulate-savings" data-id="${index}"${replayFlag}>Simulate lower cost ${icon('arrow',15)}</button>
    </div>`:''}
    <dl>${lines.map(([label,value])=>`<div><dt>${label}</dt><dd>${value}</dd></div>`).join('')}</dl>
    <p>${index?'The replay includes earlier steps. ':''}${targetRule}</p>
    <button class="btn primary wide" data-act="simulate-step" data-id="${index}"${replayFlag}>Simulate ${index?'through step '+(index+1):'this upgrade'} ${icon('arrow',15)}</button>`;
}

const slots=['','Staff','Robes','Sandals','Gloves','Hood','Cloak','Pendant','Ring'];
export function pinnacleCard(s) {
  const p=s.pinnacle;
  const heading=`<div class="between"><h2>Best Pinnacle setup</h2>${s.player.gear?`<span class="text-xs text-zinc-400">Spire ${fmt(s.player.gear.spire)}</span>`:''}</div>`;
  if(!p || p.reason)return heading+`<p>${esc(p?.reason || 'Comparing gear…')}</p>`;
  const names=Object.fromEntries(s.rows.map(r=>[r.id,r.name]));
  const equipped=s.player.gear.pieces;
  const have=id=>equipped.filter(item=>item.ids.includes(id)).length;
  const stats=Object.entries(p.counts).filter(([id,n])=>n||have(+id)).sort((a,b)=>b[1]-a[1]);
  const swaps=[];
  const targets=p.pieces.map(item=>{
    const before=equipped.find(o=>o.slot===item.slot).ids;
    const added=item.ids.filter(id=>!before.includes(id)), removed=before.filter(id=>!item.ids.includes(id));
    if(added.length)swaps.push(`<div class="gear-swap"><b>${slots[item.slot]}</b> ${removed.map(i=>names[i]).join(', ')} → <span class="positive">${added.map(i=>names[i]).join(', ')}</span></div>`);
    // Show every target, including retained lines. Common boosts appear
    // first to make it easy to compare the eight items column by column.
    const ids=[...item.ids].sort((a,b)=>p.counts[b]-p.counts[a] || a-b);
    const line=id=>{
      const change=added.includes(id),action=change?'Add':'Keep';
      return `<span class="${change?'positive font-medium':'text-zinc-300'}" title="${action} ${names[id]}"><span class="sr-only">${action} </span>${names[id]}</span>`;
    };
    return `<li><b>${slots[item.slot]}</b>${ids.map(line).join('')}</li>`;
  });
  return `${heading}
    <div class="result-number">${levelLabel(s.model,p)}${deltaLabel(s.model,p)}</div>
    <div class="text-xs text-zinc-400">Win limit · Gear only · Current shard ranks</div>
    <div class="grid grid-cols-2 gap-x-5 gap-y-2 py-4 text-[13px]">
    ${stats.map(([id,n])=>`<div class="between"><span>${names[id]}</span><b class="${have(+id)!==n?'text-violet-300':'text-zinc-200'}">${n}</b></div>`).join('')}
    </div>
    <div class="between mb-1 text-xs"><b>Target stats</b><span class="text-zinc-300">Keep${swaps.length?' · <span class="positive font-medium">Add</span>':''}</span></div>
    <ul class="gear-targets" aria-label="Three target stats per item">${targets.join('')}</ul>
    ${swaps.length?'':'<p>Your equipped setup matches the best level found.</p>'}
    <details><summary>${swaps.length?'View changes only':'About this setup'}</summary>
      ${swaps.join('')}
      <p>Best result found for your rolls and current build. Other stats and prefixes stay fixed. Reroll costs are excluded.</p>
    </details>`;
}

export function petCard(s) {
  const plan=s.petPlan, m=s.model;
  const heading='<h2>Recommended pet swaps</h2>';
  if(!plan || plan.reason)return heading+`<p class="mb-0">${esc(plan?.reason||'Reload the player to compare combat pets.')}</p>`;
  const {best,baseline,alternatives,tested,check}=plan;
  const change=best.added.length>0;
  const names=team=>team.map(p=>esc(p.name)).join(', ');
  const rows=best.team.map(p=>`<li class="between border-t border-zinc-800 py-2">
    <span><b>${esc(p.name)}</b> <span class="text-zinc-400">Lv. ${fmt(p.level)}</span></span>
    ${p.active?'<span class="text-zinc-400">Keep</span>':'<b class="positive">Equip</b>'}</li>`);
  const others=alternatives.filter(t=>t!==best).slice(0,3);
  const combat=best.build.combat??s.player.combat;
  const protection=check.normal.nextProtection;
  const compare=t=>{
    const gain=mobGain(baseline,t.mob);
    const label=gain==null?'':gain===0?'No change':(gain>0?'+':'')+fmt(gain)+' levels';
    return `<button class="between w-full border-t border-zinc-800 py-2 text-left" data-act="pet-team" data-id="${t.petKey}">
      <span>${names(t.team)}<small class="${gain>0?'positive':''}">${label}</small></span>
      <span class="flex shrink-0 items-center gap-1">${levelLabel(m,t.mob,m.minStrength)} ${icon('right',14)}</span>
    </button>`;
  };
  return `<div class="between flex-wrap">${heading}<small>${tested} ${tested===1?'team':'teams'}</small></div>
    <div class="result-number">${levelLabel(m,best.mob,m.minStrength)}
      ${change?deltaLabel(m,best.mob,baseline):'<small class="positive">Keep current team</small>'}</div>
    <div class="text-xs text-zinc-400">Recommended mob · ${testScore(check.wins,check.total)}</div>
    ${best.removed.length?`<p>Unequip <b class="text-zinc-200">${names(best.removed)}</b></p>`:''}
    <ul class="mt-3 text-[13px]" aria-label="Recommended combat pets">${rows.join('')}</ul>
    ${best.mob.capped?'<small>Reached the highest modeled strength.</small>':''}
    ${combat.immunity?`<small>Immunity can block ${fmt(immunityHits(combat))} hits after Reckless.</small>`:''}
    ${protection?`<small class="tight">The spare hit depends on ${protection} at normal damage.</small>`:''}
    ${check.normal.win && check.normal.nextHit && !hasSpareHit(check.normal)?
      `<small class="tight">Tight win at ${fmt(best.mob.level)}. At normal damage, ${compact(check.normal.health)} HP remains against a possible ${compact(check.normal.nextHit)} next hit.</small>`:''}
    ${change?`<button class="btn wide" data-act="pet-team" data-id="${best.petKey}">Simulate pet swap ${icon('arrow')}</button>`:''}
    ${others.length?`<details><summary>Compare other teams</summary>
      <p>Gains are relative to your equipped pets. Gear and Mana Conduit stay fixed.</p>
      ${others.map(compare).join('')}
      <small class="mt-2">Select a team to replay it. The simulator lists every team with a projected mob.</small>
    </details>`:''}`;
}

function spellRanks(s,r) {
  const m=s.model;
  if(!m || r.id<21 || r.id>23)return '';
  let previous=m.purchaseBaseline;
  const rows=[];
  for(let n=1;n<=4;n++){
    const factors=s.evaluate({[r.id]:n});
    const target=m.project(factors);
    const gain=mobGain(previous,target);
    const hits=target.level==null?null:m.test(target.level,m.build(factors)).worst.hits;
    rows.push(`<div><span>${fmt(r.level+n)}</span><span>${levelLabel(m,target)}</span>${gainLabel({gain})}<span>${hits??'—'}</span></div>`);
    if(target.capped)break;
    previous=target;
  }
  return `<details class="spell-ranks"><summary>Compare consecutive spell ranks</summary>
    <p>Each gain starts at the previous rank. Hits are enemy attacks in the toughest test at that rank’s projected mob level.</p>
    <div class="progression">
      <div><span>Rank</span><span>Mob level</span><span>Gain</span><span>Hits</span></div>
      ${rows.join('')}
    </div>
    <p>Higher mobs hit harder. When you need to finish the fight one hit sooner, the same spell upgrade can buy fewer levels.</p>
  </details>`;
}

export function detail(s,r) {
  const result = r.result??s.evaluate({[r.id]:r.count});
  const m=s.model;
  const target=m && (r.mob??m.project(result));
  const purchases=r.count/r.size;
  const steps=[...new Set([1,...[.25,.5,.75,1].map(t=>Math.ceil(t*purchases))])].map(n=>n*r.size);
  const formula = r.type==='dust' ? '1,000 × rank² MD' : r.type==='shard' ? '2 × rank shards' :
    r.id===24 ? 'Rank in Mana Shield tomes' : 'Rank³ tomes';
  const lines=[
    ...(m?[
      [baselineName(m),levelLabel(m,m.purchaseBaseline,m.minStrength)+' → '+levelLabel(m,target,m.minStrength)+deltaLabel(m,target,m.purchaseBaseline)]
    ]:[]),
    ...(r.defaultGain!=null?[[fmt(defaultSize(r))+' ranks at default size',gainLabel({gain:r.defaultGain})+' strength']]:[]),
    ['Upgrade',purchaseLabel(r)],
    ['Current → target',fmt(r.level)+' → '+fmt(r.level+r.count)],
    ['Cost per new rank',formula],
    ...(r.item!==1?[[items[r.item][0]+' quantity',fmt(quantity(r,r.count))],['Unit price',r.price?md(r.price):'Missing']]:[]),
    ['Total cost',costLabel(r)],
    ...(r.perLevel==null?[]:[['MD per level',md(r.perLevel)]]),
  ];
  return `<p>${r.description}</p><p>This tests one purchase at your chosen size from your current rank.</p>
    <dl>${lines.map(([k,v])=>`<div><dt>${k}</dt><dd>${v}</dd></div>`).join('')}</dl>
    ${spellRanks(s,r)}
    ${m&&r.price&&purchases>1?`<div class="progression">
      <div><span>Rank</span><span>Total cost</span><span>Mob level</span></div>
      ${steps.map(n=>`<div><span>${fmt(r.level+n)}</span>${md(cost(r,n))}<b>${levelLabel(m,m.project(s.evaluate({[r.id]:n})))}</b></div>`).join('')}
    </div>`:''}
    ${m?`<p>${targetRule} ${target.level===m.purchaseBaseline.level && !target.capped && target.level!=null?'This purchase does not raise the recommended mob. Try a larger amount.':''}</p>`:'<p>Mob gain needs a supported enemy curve or optional battle reports.</p>'}
    ${[21,22,23,41,44,49].includes(r.id)?`<p>${result.sustain==null?'Check mana sustain before investing. Set measured mana or Overflow in More settings.':result.sustain<0?'Estimated mana use exceeds regeneration.':'Estimated mana regeneration covers casting with this upgrade.'}</p>`:''}
    <button data-act="solo" data-id="${r.id}" class="btn primary wide">Simulate this upgrade ${icon('arrow')}</button>`;
}

export function numberInput(name,label,value,min=0,max=999999,step=1) {
  return `<label>${label}<input name="${name}" type="number" required value="${value}" min="${min}" max="${max}" step="${step}"></label>`;
}

export function manualFields(s) {
  const f=s.settings;
  const tier=(key,title,limit=999999)=>{
    const value=key==='extraConduit'?f[key]:s.inputs?.[key];
    return `<label>${title}<input name="${key}" data-limit="${limit}" maxlength="16" autocomplete="off" value="${value==null?'':fmt(value)}"></label>`;
  };
  const reading=(key,title,placeholder='')=>`<label>${title}<input data-reading name="${key}" maxlength="48" value="${f[key]||0}" placeholder="${placeholder}" required></label>`;
  const world=s.player.Zone==='worldshapers_domain';
  return `<form id="manual-form">
    <p>These values stay in this browser for ${esc(s.player.Name)}. Clear a field and save to forget it. Blank fields count as zero.</p>
    <div class="fields">
      ${tier('conduit','Mana Conduit level',10000000)}
      ${tier('extraConduit','Extra levels to test',10000000)}
    </div>
    <div id="effects"></div>
    <details ${f.manaRatio||f.overflow||f.manaRegen||!s.model?'open':''}><summary>Combat readings &amp; Overflow</summary>
      <p>Enter the Overflow Bonus Damage % from battle, or your current mana regeneration divided by usage as a percentage. Alternatively enter mana regen per second to calculate usage from your stats. Leave readings at 0 for automatic estimates. Positive values override the estimates on future loads.</p>
      <div class="fields">
        ${reading('manaRegen','Mana regen per second')}
        ${reading('shieldSize','Mana Shield size')}
        ${numberInput('overflow','Overflow bonus (%)',f.overflow,0,1e12,'any')}
        ${numberInput('manaRatio','Regen / usage (%)',f.manaRatio,0,1e50,'any')}
      </div>
        ${world?reading('rawAttack','Raw enemy attack'):reading('incomingHit','Opening hit after Ward')}
    <p>Use values such as 98.92K or 1.29T. The enemy hit override applies only to the single fight at the current profile strength. Rankings use the fitted curve for your zone unless you enable reports.</p>
      <p>Measurements already include your current Conduit. Extra levels change mana cost by ×0.96 each. A positive Overflow reading takes priority when the profile has Overflow.</p>
    </details>
    <button class="btn primary wide">Save settings</button>
  </form>`;
}

export function effects(s,f) {
  const settingsForMana=s.useReports?reportSettings(f,s.calibration):{...f,...autoReadings(s.player,f)};
  const m=manaState(s.player,settingsForMana);
  let sim=null;
  if(f.extraConduit && m.observed!=null) {
    const settings={...f,testCurse:s.player.combat?.curse??s.calibration?.curse};
    if(!s.useReports)sim=profileModel(s.player,settings);
    else if(s.model) {
      try {sim=makeProjection(s.calibration,reportSettings(settings,s.calibration),s.player,m.change);}
      catch { /* Invalid readings will be flagged when settings are applied. */ }
    }
  }
  const target=sim?.recommended(sim.purchaseBefore);
  return `<div class="callout">
      <div class="between">Mana cost multiplier <b>10<sup>${fmt(conduitLogCost(f.conduit+f.extraConduit))}</sup>×</b></div>
      ${f.extraConduit?`<div class="between">Recommended mob with extra Conduit <b>${target?levelLabel(sim,target)+deltaLabel(sim,target,sim.recommended(sim.before)):m.observed==null?'Add a reading':'Unavailable'}</b></div>`:''}
    </div>`;
}

export function fightForm(s) {
  const f=s.settings;
  const picker=(name,title,options)=>`<label>${title}<select name="${name}">${options.map(v=>choice(v,cap(v),f[name])).join('')}</select></label>`;
  return `<form class="panel encounter" id="fight-form"><h2>${icon('sliders')}Encounter settings</h2>
    <button class="manual" type="button" data-act="reports">${icon('target')}Optional battle reports ${icon('right',16)}</button>
    <p>These settings control a manual comparison for profiles outside the measured enemy curves.</p>
    <div class="fields">
      ${picker('element','Active spell',elements)}${picker('enemy','Enemy element',[...elements,'mixed'])}
      ${numberInput('playerWard','Your ward (%)',f.playerWard,0,100,'any')}
      ${numberInput('enemyWard','Enemy ward (%)',f.enemyWard,0,100,'any')}
      ${numberInput('rounds','Turns to kill',f.rounds,1,1000,'any')}
      ${numberInput('hit','HP lost per hit (%)',f.hit,0,10000,'any')}
      ${numberInput('regen','Healing per turn (%)',f.regen,0,100,'any')}
    </div>
    <p>Measure hits and healing against health plus shield. The ward and element settings also affect rankings.</p>
    <button class="btn primary wide">Update simulation</button>
    <button type="button" class="manual" data-act="manual">${icon('sliders')}Mana Conduit &amp; combat readings${icon('right',16)}</button>
  </form>`;
}

export function simulation(s) {
  const base=battle(s.settings,{damage:1,survival:1},s.player.combat);
  const factors = s.solo ? s.evaluate({[s.solo.id]:s.solo.count}) : s.evaluate({});
  const change=manaState(s.player,s.settings).change;
  const next=battle(s.settings,{...factors,damage:factors.damage*change},s.player.combat);
  const max=Math.max(base.rounds,next.rounds);
  function path(fight,key,color,dashed) {
    const points=fight.history.map((v,i)=>`${(i/max*600).toFixed(2)},${(210-2*v[key]).toFixed(2)}`);
    return `<polyline fill="none" stroke="${color}" stroke-width="2.5" ${dashed?'stroke-dasharray="6 5" opacity=".6"':''} points="${points.join(' ')}"/>`;
  }
  return `<section class="panel sim">
    <div class="between"><h2>Battle simulator</h2><button class="text-btn" data-act="back">Investments</button></div>
    <p>${s.calibrated?'Custom encounter':'Example only · Automatic estimates are unavailable for this build or zone.'}</p>
    <label for="build">Compare current build with</label>
    <select id="build">${choice('top','Current build · no purchase',s.solo?'':'top')}
      ${s.rows.filter(r=>r.count).map(r=>choice(r.id,r.name+' · +'+fmt(r.count),s.solo?.id)).join('')}
    </select>
    <div class="outcomes">${[base,next].map((v,i)=>`<div><small>${i?'After upgrades':'Current build'}</small><h2 class="${v.outcome==='Win'?'positive':'negative'}">${v.outcome} · ${v.rounds} turns</h2>${v.outcome==='Win'?fmt(v.health)+'% health left':fmt(v.enemy)+'% enemy HP left'}</div>`).join('')}</div>
    <div class="legend"><span>Player HP</span><span>Enemy HP</span><span>Current build</span></div>
    <svg class="plot" viewBox="-53 -5 675 250" role="img" aria-label="Remaining health by turn, current build dashed and upgraded solid">
      ${[0,25,50,75,100].map(n=>`<text x="-10" y="${215-n*2}" text-anchor="end">${n}%</text><path stroke="#343342" d="M0 ${210-n*2}h600"/>`).join('')}
      ${[0,.25,.5,.75,1].filter(v=>max>=4||[0,1].includes(v)).map(n=>`<text x="${600*n}" y="235" text-anchor="middle">${Math.round(n*max)}</text>`).join('')}
      ${[base,next].map(v=>path(v,'health','#69dbb2',v===base)+path(v,'enemy','#df9a74',v===base)).join('')}
    </svg>
    <button class="mob-baseline" data-act="reports">${icon('target')}Optional calibration from two victories ${icon('right',16)}</button>
    <p>Example encounters use average damage with enrage after turn ${s.player.combat?.enrage??200}.</p>
  </section>`;
}
