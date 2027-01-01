import {estimateEncounter} from './estimates.js?v=19';
import {autoReadings} from './auto-stats.js?v=2';
import {enemyCurve,openingOnly} from './enemy-curve.js?v=15';
import {compact,esc,fmt} from './ui.js';

const enemies={worldshapers_domain:'Worldshaper',maelstroms_eye:'Worlddrowner',blazing_core:'Worldburner'};

// The single-fight formula check is intentionally independent of purchases
// and uses the enemy on the loaded public profile.
export function profileEncounter(s) {
  const {player,settings,model}=s, level=player.Enemy;
  const world=player.Zone==='worldshapers_domain';
  if(!Object.hasOwn(enemies,player.Zone))return '';
  const title=enemies[player.Zone];
  const useHit=!world && !settings.incomingHit && model?.hi && level>=model.minLevel && level<=model.maxLevel;
  const readings=autoReadings(player,settings);
  const options={...settings,...readings,
    shieldSize:settings.shieldSize||model?.hi?.shield||readings.shieldSize,
    incomingHit:useHit?model.upper.incoming*Math.exp((level-model.hi.level)*model.attackRate)/model.before.mitigation:settings.incomingHit};
  const partial=openingOnly(player.Zone,level);
  const a=estimateEncounter(player,options,level,partial??enemyCurve(player.Zone,level,player.combat?.curse));
  const value=n=>Number.isFinite(n)?(n>0 && n<.01?n.toExponential(2):compact(n)):'—';
  if(partial) {
    const override=settings.incomingHit || settings.rawAttack;
    return `<section class="panel opening-preview">
      <div class="between flex-wrap"><h2>${title} #${fmt(level)}</h2>
        <button class="text-btn" data-act="back">Investments</button></div>
      <p>Estimated first hit after your defenses</p>
      <h2>${value(a.incoming)}</h2>
      <dl><div><dt>Max HP</dt><dd>${value(a.maxHP)}</dd></div>
        <div><dt>Mana Shield</dt><dd>${value(a.shieldSize)}</dd></div>
        <div><dt>Effective Ward</dt><dd>${value(a.effectiveWard)}</dd></div></dl>
      <p>${override?'Using your damage override.':'Estimated from 220 first hits across 200 Worldshaper strengths. Individual hits vary.'}
        Enemy HP and Ward are unknown here, so the automatic simulator cannot predict the winner or recommend upgrades.</p>
      <button class="text-btn" data-act="manual">Edit readings</button>
    </section>`;
  }
  const rows=[
    ['Max HP',value(a.maxHP)],['Mana Shield',value(a.shieldSize)],['Max mana',value(a.maxMana)],
    ['Healing per hit'+(player.combat?.renewing?' · '+player.combat.renewing+' Renewing':''),value(a.healing)],
    ['Attacks per round',value(a.attacksPerRound)],['Spells per round',value(a.spellsPerRound)],
    ['Mana used / sec',a.manaUsage===0 && Number.isFinite(a.logUsage)?`10<sup>${fmt(a.logUsage/Math.LN10)}</sup>`:value(a.manaUsage)],
    ['Overflow multiplier',a.overflow==null?'—':value(1+a.overflow)+'×'],
    ['Enemy HP after Curse',value(a.enemyHP)],['Opening hit taken',value(a.incoming)],
    ['Opening spell',value(a.spellDamage)],['Opening volley',value(a.roundDamage)]
  ];
  if(a.fight) {
    const f=a.fight;
    rows.push(['Average spell',value(f.avgSpell)],['Average hit taken',value(f.avgHit)],
      ['Poison dealt',value(f.poison)],['HP left',value(f.hp)]);
  }
  const f=a.fight;
  return `<section class="panel mt-4">
    <div class="between flex-wrap"><h2>Current profile · ${title} #${fmt(level)}</h2>
      <button class="text-btn" data-act="manual">Edit readings</button></div>
    <p>${f?`<strong class="${f.win?'positive':'tight'}">${f.win?'Win':f.win===false?'Defeat':'Turn limit'} · ${f.hits} enemy ${f.hits===1?'hit':'hits'}</strong> · `:esc(a.reason)+' '}
      Single fight at normal damage with the loaded stats. ${useHit?'The opening hit comes from your reports.':''}
      ${settings.incomingHit || world && settings.rawAttack?'Using your damage override for this fight only.':''}</p>
    <div class="grid grid-cols-2 gap-x-4 gap-y-4 sm:grid-cols-4">
      ${rows.map(([k,v])=>`<div><small class="mb-1">${k}</small>${v}</div>`).join('')}
    </div>
    <p class="mb-0">Opening damage assumes full mana. Shield size and mana regeneration use readings when available. Enemy damage varies. Rankings use ${model?.fitted?'the fitted '+title+' curve and the selected damage range':model?'your optional battle reports':'available combat data'}.</p>
  </section>`;
}
