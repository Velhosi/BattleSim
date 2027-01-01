import {elements, enrageLimit, zones} from './data.js';
import {ariesFactor, enemyHitMultiplier, expectedCritMultiplier, manaState} from './model.js';

// The original attack samples had Ward removed, but still contained the
// source build's other damage modifiers. Convert from each zone's reference
// build to the loaded one. The 1% per resistance point is an approximation.
const attackReference={
  worldshapers_domain:{id:85,resistance:97,reckless:0},
  maelstroms_eye:{id:84,resistance:249,reckless:5},
  blazing_core:{id:83,resistance:244,reckless:5}
};
function attackRatio(reference,reckless,resistance) {
  return 2**(reckless-reference.reckless)*.99**(resistance-reference.resistance);
}
export function incomingScale(player) {
  const ref=attackReference[player.Zone];
  if(!ref || !player.combat)return 1;
  return attackRatio(ref,player.combat.reckless??0,player.TotalBoosts[ref.id]??player.BaseBoosts?.[ref.id]??0)
    *.85**(player.combat.resistancePet||0);
}

// Each zone stores attack in the units of its reference build. Transfer
// between those units before applying the loaded player's incomingScale.
export function convertAttack(attack,fromZone,toZone) {
  const to=attackReference[toZone];
  return attack*attackRatio(attackReference[fromZone],to.reckless,to.resistance);
}

// Empirical fit to 220 opening attacks at 200 strengths, after undoing
// 10 Ward on a build with no resistance or Reckless. Return the mean in
// Worldshaper reference units so incomingScale applies player effects once.
export const shaperGrowthChange=725000;
export function worldshaperAttack(level) {
  if(!Number.isFinite(level) || level<10000 || level>2000000)return null;
  const divisor=1+Math.max(0,Math.min(level,180000-level))/10000;
  const mean=1.55*level**2*1.0000525**level*1.000005**Math.max(0,level-shaperGrowthChange)/divisor;
  return mean/attackRatio(attackReference.worldshapers_domain,0,0);
}

// Remove the reference build's enrage and defenses before applying the
// loaded player's modifiers. Earlier samples used Sagittarius.
function attackFromLog(zone,{strength,playerWard,hits,enrage,avgHit,reckless,resistance,resistancePet=0,sagittarius=true}) {
  const focus=.616*strength**1.4;
  const growth=enemyHitMultiplier({enrage,sagittarius},enrage+1);
  const hitWeight=hits<=enrage?hits:enrage+growth*(growth**(hits-enrage)-1)/(growth-1);
  const opening=avgHit*hits/hitWeight;
  const attack=opening*(playerWard+focus)/focus;
  return attack/attackRatio(attackReference[zone],reckless,resistance)/.85**resistancePet;
}

function observation(zone,reading) {
  const {strength,hp,curse,mitigation,playerFocus}=reading;
  const ward=playerFocus*mitigation/(1-mitigation);
  return [strength,hp/.8**curse,ward,attackFromLog(zone,reading)];
}

const worldburner=observation('blazing_core',{
  strength:675300,hp:1.25e91,curse:12,mitigation:.8842,playerFocus:5.200715192098233e15,
  playerWard:5.431318014149218e16,hits:247,enrage:enrageLimit(0,2),avgHit:16.47e18,reckless:5,resistance:244
});
export const worldburnerLevel=worldburner[0];

// A single Worlddrowner win. The displayed Ward (99.90%) loses too
// much precision. Infer it from 245 poison ticks, the opening spell and
// 7.60e62 overkill. Recover average incoming damage from the HP balance.
const lowerDrowner=observation('maelstroms_eye',{
  strength:465400,hp:7.77e66,curse:12,mitigation:.9990472672017593,
  playerFocus:2508551654096.89,playerWard:100746911795741,
  hits:245,enrage:enrageLimit(0,1),avgHit:2.777300511336703e15,reckless:0,resistance:163
});
export const lowerDrownerLevel=lowerDrowner[0];

// All wins and losses lasted 230 hits. Resurrect restored base HP
// without blocking attacks. Four times the observed 0.822% relative
// sample deviation rounds up to 4% for the fight-wide stress test.
export const shaperLog230=Object.freeze({
  strength:178852,hits:230,fights:786,losses:27,skipped:10,referencePet:'Resurrect',
  avgHit:87178154060.47,minHit:84591823062,maxHit:89229960475,spread:4
});
export const shaperAttack230=attackFromLog('worldshapers_domain',{
  ...shaperLog230,playerWard:53749536146.83382,enrage:200,sagittarius:false,reckless:0,resistance:97
});

// Independent Resistance run. All six losses and all 2,983 wins took
// 232 hits. Four times the relative SD of 0.885% also rounds up to 4%.
export const shaperLog232=Object.freeze({
  strength:179369,hits:232,fights:2989,losses:6,skipped:164,referencePet:'Resistance',
  avgHit:24097521210.02,minHit:23368588549,maxHit:24773322093,spread:shaperLog230.spread
});
export const shaperAttack232=attackFromLog('worldshapers_domain',{
  ...shaperLog232,playerWard:53749536146.83382,enrage:200,sagittarius:false,
  reckless:0,resistance:97,resistancePet:9
});

// The export summary includes 250 tooltip values, with 101 skipped
// counter increments. Only 83 complete rows survived the paste. Their
// spell averages and overkill give post-Curse HP via 237 Poison ticks.
// Infer Ward from opening spell damage and the contemporaneous profile.
export const shaperLog237=Object.freeze({
  strength:571575,hits:237,fights:250,completeRows:83,
  avgHit:276.4439718630484e15,minHit:271.13295578356614e15,maxHit:281.87897964645174e15
});
// One strength, two distinct spell readings separated by 715 unseen
// results. Use this to set the incoming stress test only. We have no
// simultaneous API snapshots to re-fit base damage or enemy Ward.
export const shaperLog262=Object.freeze({
  strength:738425,hits:262,fights:602,skipped:716,
  avgHit:134.68817541110328e18,minHit:130.57773099739046e18,maxHit:139.78425234851063e18,
  // Larger within-segment sample SD / mean was 1.136%. Round four
  // times that up to a whole percent for the high damage check.
  spread:5
});
// The 09:05 export is the first 1,736 rows of the 12:29 export.
// The separate profile has stronger spells than any of the logged fights.
// Keep the 5% incoming test. At 261 hits, the profile's effective spell
// total is about 0.295% above the final logged interval. Allow twice that
// difference, rounded up, for builds reproducing this attack count.
export const shaperLog261=Object.freeze({
  strength:739375,hits:261,fights:2982,skipped:2715,
  avgHit:134.7536125858974e18,minHit:129.66934721259477e18,maxHit:140.06299666363392e18,
  spread:shaperLog262.spread,spellSpread:.6,wardLevel:13
});
const midShaper=observation('worldshapers_domain',{
  ...shaperLog237,hp:1.1997639144e79,curse:12,mitigation:.9935552851948153,
  playerFocus:83184049780389.31,playerWard:6330448939926425,
  enrage:enrageLimit(0,0),reckless:5,resistance:239
});

// The larger export contains the first 123 fights. Only 385 rows are new.
// These are the observed fight averages, with no imputation for counter gaps.
export const drownerLog=Object.freeze({
  strength:717383,hits:259,fights:508,avgHit:109.49621763635835e18,
  minHit:105.79145592769749e18,maxHit:112.9265797797984e18,spread:3.4,
  minHP:1.83e21,meanHP:2.7163779527559054e21,spellDrift:.000348
});
// Kills 4–589, no gaps or special effects. Keep this sample separate:
// one extra enraged hit, 350k more Ward boost and 100k more Overload.
export const drownerLog260=Object.freeze({
  strength:717608,hits:260,fights:586,avgHit:113.24853847331744e18,
  minHit:109.015100337441e18,maxHit:116.8222022338594e18,spread:3.8,
  minHP:774.58e18,meanHP:1.6986743174061435e21,spellDrift:.000410
});
// Independent validation run. The profile was saved after the run and
// purchases changed between snapshots. Keep the existing attack curve
// and the wider incoming stress margin. Never impute missing fights.
export const drownerLog754=Object.freeze({
  strength:717754,hits:259,fights:1504,skipped:195,avgHit:108.02326212516303e18,
  minHit:104.4115205610039e18,maxHit:111.09188647890374e18,spread:3.8,
  minHP:2.32e21,meanHP:3.1189960106382943e21,spellDrift:.001174
});
// Separate build, 1,096 captured wins. Keep the incoming stress range
// from the earlier runs. Infer Ward from the final spell average and
// nearest saved build. Only the first two runs set attack magnitudes.
export const drownerLog808=Object.freeze({
  strength:718808,hits:259,fights:1096,skipped:32,avgHit:114.76629411995573e18,
  minHit:110.84907343464854e18,maxHit:117.90637697248018e18,spread:3.8,
  minHP:753.15e18,meanHP:1.5609386131386846e21,spellDrift:.000788,enemyWard:5.922967e16
});
// Independent runs with different investments. These validate spell variation
// at the observed hit counts. They do not set enemy stats or player damage.
export const drownerValidationLogs=Object.freeze([
  {strength:719548,wardLevel:12,hits:258,fights:1148,skipped:228,
    avgHit:111.59289134241071e18,minHit:107.86609108980446e18,maxHit:114.88540570902678e18,
    minHP:1.92e21,meanHP:2.772125435540072e21,spellDrift:.000949},
  {strength:719624,wardLevel:12,hits:258,fights:2389,skipped:700,
    avgHit:112.09811461565114e18,minHit:107.95505935402358e18,maxHit:116.03764902863698e18,
    minHP:1.70e21,meanHP:2.7111050648807007e21,spellDrift:.002132},
  {strength:719849,wardLevel:12,hits:258,fights:1818,skipped:747,
    avgHit:112.42990421553984e18,minHit:108.75206447546262e18,maxHit:116.51099357371584e18,
    minHP:1.87e21,meanHP:2.924697469746979e21,spellDrift:.001770},
  {strength:720504,wardLevel:13,hits:261,fights:1204,skipped:54,
    avgHit:113.32792955615394e18,minHit:109.47381799514594e18,maxHit:117.07506580913054e18,
    minHP:1.64e21,meanHP:2.619551495016611e21,spellDrift:.000880},
  // Spell damage stepped up between two consecutive kills. Compare each
  // side to its own profile snapshot rather than treating the step as noise.
  {strength:720862,wardLevel:13,hits:261,fights:1985,skipped:1437,
    avgHit:115.67565527213917e18,minHit:111.37804082368351e18,maxHit:119.94701062556438e18,
    minHP:1.09e21,meanHP:2.202362720403025e21,spellSpread:.005,
    spellChange:Object.freeze({after:1638,increase:.107673,earlyDrift:.002114,lateDrift:.000263})},
  // Dec 31, logger 1.4.1. The first sample stops before the long gaps
  // and changed cast counts. The second ends before six 260-hit fights
  // with the new spell rank. Count gaps only inside each sample.
  {strength:721304,wardLevel:13,hits:261,fights:1190,skipped:88,
    avgHit:118.07844301818598e18,minHit:111.90644719877538e18,maxHit:121.87695890687093e18,
    minHP:1.4523777406735283e21,meanHP:2.4432037969851015e21,spellSpread:.005,spellDrift:.000906},
  {strength:721423,wardLevel:13,hits:261,fights:154,skipped:14,
    avgHit:118.72577076227567e18,minHit:115.52159272389859e18,maxHit:122.88297102036105e18,
    minHP:1.2924517225871057e21,meanHP:2.3771015484951423e21,spellSpread:.005,spellDrift:.000121},
  // Kills 537 and 538 have different spell and cast totals. Both
  // intervals took 261 hits. Only compare spell drift within each one.
  {strength:721769,wardLevel:13,hits:261,fights:639,skipped:4,
    avgHit:120.98279145386779e18,minHit:117.31512022647584e18,maxHit:124.6675938044739e18,
    minHP:.8283924777356898e21,meanHP:1.7912170050213263e21,spellSpread:.005,
    spellChange:Object.freeze({after:535,increase:.102657,earlyDrift:.000379,lateDrift:.000078})}
].map(log=>Object.freeze({...log,spread:drownerLog260.spread})));
export const drownerAttack260=attackFromLog('maelstroms_eye',{
  ...drownerLog260,playerWard:1.6081731225328586e17,enrage:enrageLimit(0,1),reckless:5,resistance:249
});
// Retain the HP and Ward fit from the original sample. See README.
const drownerSample=observation('maelstroms_eye',{
  strength:drownerLog.strength,hp:7.79458e95,curse:13,mitigation:.86359567,
  playerFocus:9.238511473988238e15,playerWard:1.5600269221230294e17,
  hits:drownerLog.hits,enrage:enrageLimit(0,1),avgHit:drownerLog.avgHit,reckless:5,resistance:249
});
export const [drownerLevel,,drownerWard,drownerAttack]=drownerSample;
const drownerHPAt700k=3.04e90*1.000267578**40000;
export const drownerHPGrowth=(drownerSample[1]/drownerHPAt700k)**(1/(drownerLevel-700000));

// Research handoff v1. These fits are independent of the two-report planner.
// Worldshaper: strength, uncursed HP, inferred ward, inferred raw attack.
// A blank attack is unknown. The dip in HP near 300k is intentional.
const worldshaper = [
  [100000,4.263e28,5.659e9], [125000,1.933e31,2.245e10],
  [150000,1.078e34,4.972e10,8.515e12], [160000,1.2644e35,6.507e10,2.235e13],
  [173209,2.69e36,8.911e10,9.36e13], [174000,3.19e36,8.911e10,1.04e14],
  [174500,3.54e36,8.911e10,1.109e14], [175000,3.94e36,9.407e10,1.181e14],
  [180000,1.05e37,9.961e10,2.413e14], [200000,2.64e39,1.54e11,8.923e14],
  [275000,2.58e48,4.403e11,7.667e16], [295000,6.38e50,5.524e11,2.939e17],
  [299000,1.92e51,5.754e11,3.891e17], [299800,2.39e51,5.821e11],
  [299900,2.41e51,5.934e11], [299950,2.40e51,6.053e11],
  [300000,2.38e51,6.176e11,Math.sqrt(3.23e17*3.69e17)], // midpoint in log space
  [300050,2.37e51,6.304e11], [301000,2.20e51,8.937e11,3.936e17],
  [310000,4.32e51,5.928e12,6.749e17], [320000,2.45e52,1.806e13,1.22e18],
  [325000,6.76e52,2.727e13,1.628e18], [350000,1.95e55,1.151e14,6.702e18],
  [400000,4.90e60,6.332e14,1.332e20], midShaper, [600000,3.38e83,1.807e16,9.9e24],
  observation('worldshapers_domain',{
    strength:650120,hp:1.49e88,curse:12,mitigation:.9174,playerFocus:2.7881825666176455e15,
    playerWard:3.414111776307633e16,hits:258,enrage:enrageLimit(0,0),avgHit:17.51e18,reckless:5,resistance:199
  }),
  observation('worldshapers_domain',{
    strength:705920,hp:3.62e94,curse:13,mitigation:.8498,playerFocus:9.333072804169584e15,
    playerWard:1.4171089701403722e17,hits:260,enrage:enrageLimit(0,2),avgHit:47.27e18,reckless:5,resistance:274
  }),
  // Provisional. The screen rounded HP to 1.01e98. The poison recurrence,
  // spell count and overkill narrow the estimate (see README). Ward and
  // Focus are from a profile roughly 12 hours after the fight.
  observation('worldshapers_domain',{
    strength:735725,hp:1.0051e98,curse:13,mitigation:.8368,playerFocus:1.3388161298485596e16,
    playerWard:3.126039652304954e17,hits:262,enrage:enrageLimit(0,0),avgHit:125.61e18,reckless:5,resistance:297
  }),
  [800000,4.06e106,1.154e17,1.062e30]
];
// Interpolate the last segment to the new measurement, keeping the original
// fit at and below 700k. The automatic forecast continues this segment.
const worlddrowner = [[660000,3.41746e16],[680000,4.15279e16],[700000,5.00308e16],[drownerLevel,drownerSample[2]]];
const positive = n => n>0 && Number.isFinite(n) ? n : null;

function interpolate(data, level, column) {
  let prev;
  for (const row of data) {
    if (!row[column]) continue;
    if (level===row[0]) return row[column];
    if (level<row[0]) {
      if (!prev) return null;
      const t=(level-prev[0])/(row[0]-prev[0]);
      return prev[column]*(row[column]/prev[column])**t;
    }
    prev=row;
  }
  return null;
}

export function calculateEnemyStats(zone, level, curse=0) {
  let baseEnemyHP=null, enemyWard=null, enemyFocus=null, rawAttack=null;
  if (zone==='worldshapers_domain') {
    baseEnemyHP=interpolate(worldshaper,level,1);
    enemyWard=interpolate(worldshaper,level,2);
    rawAttack=interpolate(worldshaper,level,3);
    if (baseEnemyHP) enemyFocus=.616*level**1.4;
  } else if (zone==='maelstroms_eye' && level===lowerDrownerLevel) {
    [,baseEnemyHP,enemyWard,rawAttack]=lowerDrowner;
    enemyFocus=.616*level**1.4;
  } else if (zone==='maelstroms_eye' && level<=717300) {
    enemyWard=interpolate(worlddrowner,level,1);
    if (enemyWard) baseEnemyHP=level<=700000 ? 3.04e90*1.000267578**(level-660000)
      : drownerHPAt700k*drownerHPGrowth**(level-700000);
  } else if (zone==='blazing_core' && level===worldburnerLevel) {
    [,baseEnemyHP,enemyWard,rawAttack]=worldburner;
    enemyFocus=.616*level**1.4;
  }
  // Never pass logged HP through this formula. Only table HP is uncursed.
  const enemyHP=baseEnemyHP==null ? null : baseEnemyHP*.8**curse;
  return {baseEnemyHP,enemyHP,enemyWard,enemyFocus,rawAttack};
}

const weakness={fire:'water',water:'nature',nature:'fire'};
export function calculatePlayerStats(player, settings={}) {
  const b=player.TotalBoosts, c=player.combat??{}, level=player.Level;
  const target=zones[player.Zone]?.[1];
  const element=weakness[target] || settings.element || player.MagicType;
  // This view describes the loaded build, without hypothetical changes.
  const m=manaState(player,{...settings,element,extraConduit:0});
  const {attacksPerRound,spellsPerRound,secondsPerRound,spellRank,logUsage}=m;
  const overflow=m.observed===null && b[51]>0 ? null : Math.max(0,(m.observed??0)*(b[51]||0));
  const costPerRound=Math.exp(logUsage+Math.log(secondsPerRound));
  // At high Conduit, the cost can underflow. Keep logUsage for display and
  // Overflow. A known sustainable rate restores all mana spent in a round.
  const manaRestored=m.observed===null ? null : costPerRound*2**Math.min(0,m.observed);
  const shieldRank=b[24]??player.BaseBoosts?.[24]??0;
  const shieldSize=positive(settings.shieldSize)??(shieldRank>0?null:0);
  // Each equipped Renewing adds another copy of the base heal. The
  // regeneration pet is accounted for separately during the enemy phase.
  const health=b[45]||1,spirit=b[6],stamina=b[4];
  const maxHP=positive((9+level)*stamina*health);
  const baseHealing=.01*level*health*Math.sqrt(spirit)*Math.sqrt(stamina);
  const healing=positive(baseHealing*(1+(c.renewing||0)));
  const effectiveWard=positive(b[9]*(b[46]||1)*1.2**(c.ward||0));
  const effectiveFocus=positive(b[5]*(b[47]||1)*1.2**(c.focusPet||0));
  return {element,advantage:weakness[target]===element,spellRank,maxHP,maxMana:positive(m.maxMana),
    shieldSize,healing,effectiveWard,effectiveFocus,attacksPerRound,spellsPerRound,
    critsPerRound:spellsPerRound*Math.max(0,(b[42]??1)-1),secondsPerRound,logUsage,
    manaUsage:Math.exp(logUsage),overflow,costPerRound,manaRestored};
}

// Experimentally fitted opening spell, assuming enough mana. Staff and stars
// are separate bonuses. TotalBoosts already includes equipment stat rolls.
export function calculateSpellDamage(player, stats) {
  const b=player.TotalBoosts, c=player.combat;
  const {element,spellRank,effectiveFocus,enemyWard,overflow,advantage}=stats;
  const i=elements.indexOf(element);
  if (!c || i<0 || overflow==null || !effectiveFocus || !enemyWard) return null;
  const match=c.staff===element;
  const stars=match && c.elements?.includes(element) ? c.stars : 0;
  const crit=expectedCritMultiplier(b[42]??1,b[43]??1);
  const raw=b[8]*(b[3]/10)*(1+(b[10+i]||0)/10000)*1.1**spellRank*(b[40]||1)*
    crit*(b[49]||1)*(1+(b[80+i]||0)/100)*1.03**stars*2**(c.reckless||0)*
    (1+overflow)*(match?1.1:1)*(advantage?1.25:1)*1.2**(c.damagePet||0);
  return positive(raw*(effectiveFocus/(effectiveFocus+enemyWard)));
}

const manaFactor=(mana,cost)=>cost>0 ? Math.max(.5,Math.min(1,mana/cost)) : 1;

export function immunityHits(c) {
  return 5*Math.max(0,(c.immunity||0)-2*(c.reckless||0));
}

// Use the same decision for a real enemy turn and for the spare-hit check.
// Immunity starts on the first lethal hit. Its window then runs continuously.
export function hitProtection(c,f,damage,healing=0) {
  if(c.immunity && (f.blocked || damage>=f.hp) && (f.blocked||0)<immunityHits(c))return 'Immunity';
  if(damage>=f.hp && (f.revives||0)<c.resurrect)return 'Resurrect';
  // Eight wins at 179,369 finished below one natural heal. At zero HP
  // after the hit, the cap always has room for a life-saving heal.
  // Keep the previous order for effects without comparable observations.
  if(damage>=f.hp && !c.libra && !c.regen && !c.resurrect && !c.immunity &&
      f.hp-damage+healing>0)return 'Healing';
  return null;
}

// One aggregate player volley, then (only if still alive) the opponent.
// The starvation floor, regen ordering and exact Aries onset are provisional.
export function simulateCombatRound(s, c, f) {
  const rage=.003*(c.raging||0)*2**(c.reckless||0);
  const aries=ariesFactor(c,f.hits);
  const spent=Math.min(f.mana,s.costPerRound);
  const fraction=manaFactor(f.mana,s.costPerRound);
  const direct=s.roundDamage*fraction*(1+rage*f.hits)*aries;
  f.rounds++;
  f.direct+=direct;
  f.spells+=s.spellsPerRound;
  f.manaSpent+=spent;
  f.manaLacking+=s.costPerRound-spent;
  f.mana=Math.min(s.maxMana,f.mana-spent+s.manaRestored);
  if (direct>=f.enemy) {
    // Keep the actual finishing margin. Summing poison and spell totals
    // before subtracting starting HP loses precision in long fights.
    f.overkill=direct-f.enemy;
    f.enemy=0;
    f.win=true;
    return;
  }
  f.enemy-=direct;
  f.hits++;
  let hit=s.incoming*enemyHitMultiplier(c,f.hits);
  const protection=(c.immunity || hit>=f.hp) && hitProtection(c,f,hit,s.healing);
  if(protection==='Immunity') {
    f.blocked=(f.blocked||0)+1;
    hit=0;
  }
  f.damageTaken+=hit;
  f.hp-=hit;
  const poison=f.enemy*.002*(c.poison||0);
  f.poison+=poison;
  f.enemy-=poison;
  const regen=.01*(c.regen||0)*Math.max(0,1-f.hits/200);
  const potential=s.healing+regen*s.maxHP;
  const heal=c.libra ? potential : Math.min(potential,s.maxHP+s.shieldSize-f.hp);
  // The report counts regeneration even when a revive replaces the HP
  // balance on this turn. Do not add it to the restored HP a second time.
  f.healed+=heal;
  f.mana=Math.min(s.maxMana,f.mana+regen*s.maxMana);
  // Model full health without refilling Mana Shield or stacking another
  // heal on this turn. A blocked attack still advances Poison and enrage.
  if(protection==='Resurrect') {
    f.revives=(f.revives||0)+1;
    f.hp=s.maxHP;
    return;
  }
  if (f.hp<=0 && protection!=='Healing') { f.hp=0; f.win=false; }
  else f.hp+=heal;
}

export function simulateBattle(s, c, trace=false) {
  const f={win:null,hp:s.maxHP+s.shieldSize,enemy:s.enemyHP,mana:s.maxMana,
    rounds:0,hits:0,poison:0,healed:0,damageTaken:0,direct:0,spells:0,manaSpent:0,manaLacking:0,blocked:0,revives:0};
  if(trace) f.history=[{health:100,enemy:100}];
  while (f.win===null && f.rounds<1000) {
    simulateCombatRound(s,c,f);
    if(trace)f.history.push({health:100*f.hp/(s.maxHP+s.shieldSize),enemy:100*f.enemy/s.enemyHP});
  }
  return {...f,avgSpell:f.direct/f.spells,avgHit:f.hits ? f.damageTaken/f.hits : 0};
}

export function estimateEncounter(player, settings={}, level=player.Enemy, enemy) {
  const c=player.combat;
  const s={level,...calculatePlayerStats(player,settings),...(enemy??calculateEnemyStats(player.Zone,level,c?.curse))};
  // Explicit overrides already describe the loaded build.
  s.rawAttack=positive(settings.rawAttack)??(s.rawAttack==null?null:s.rawAttack*incomingScale(player));
  s.incoming=positive(settings.incomingHit)??(s.effectiveWard && s.enemyFocus && s.rawAttack
    ? s.rawAttack*s.enemyFocus/(s.effectiveWard+s.enemyFocus) : null);
  s.spellDamage=calculateSpellDamage(player,s);
  s.roundDamage=positive(s.spellDamage*s.spellsPerRound);
  const reason=!s.enemyHP ? 'This enemy is outside the measured range.'
    : !c || !s.maxHP || !s.maxMana || !s.healing ? 'Some combat stats are missing from the profile.'
    : s.manaRestored==null ? 'Enter observed mana regeneration or Overflow.'
    : !s.roundDamage ? 'Opening spell damage could not be estimated.'
    : s.shieldSize==null ? 'Enter the observed Mana Shield size.'
    : !s.incoming && s.roundDamage*manaFactor(s.maxMana,s.costPerRound)<s.enemyHP
      ? 'Enter the opening damage taken per enemy hit.' : null;
  return {...s,reason,fight:reason ? null : simulateBattle(s,c)};
}
