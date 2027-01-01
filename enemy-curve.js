import {calculateEnemyStats,convertAttack,drownerAttack,drownerAttack260,drownerLog260,worldshaperAttack,
  drownerHPGrowth,drownerLevel,drownerWard,drownerLog808,lowerDrownerLevel,shaperLog230,shaperAttack230,
  shaperLog232,shaperAttack232,shaperLog237,worldburnerLevel} from './estimates.js?v=19';

// Only used by the automatic forecast. Keep calculateEnemyStats strict so
// independent checks can still distinguish measurements from extensions.
const bossRange=Object.freeze([100000,800000]);
export const enemyRanges={worldshapers_domain:Object.freeze([100000,2000000]),maelstroms_eye:bossRange,blazing_core:bossRange};
const attackGrowth=1.062e30/9.9e24; // Worldshaper, 600k to 800k

function logLine(level,lo,hi,a,b) {
  return a*(b/a)**((level-lo)/(hi-lo));
}

// Fit to uncursed Worldshaper tooltips. HP and Ward bend in opposite
// directions at 299,850. A straight interpolation misses both changes.
const wardGrowth=level=>(1+Math.max(0,level-299850)/5000)**2;
function sweepHP(level) {
  const x=level+150;
  const growth=1.00027**Math.min(x,725000)*1.000265**Math.max(0,x-725000);
  const early=1+Math.max(0,180000-x)/10000;
  return 129643.751497*x**2*(x-2)*growth*early/((x-85000)*wardGrowth(level));
}

// Inferred from opening spells with enough mana. Preserve the independent
// Ward calibrations for mana-limited and sustained fights. Blend the
// correction at the edges, keeping the shape of the fitted curve.
function sweepWard(level) {
  return .000375*level**1.8*(level-85000)*wardGrowth(level);
}
function wardAnchor(level,zone='worldshapers_domain') {
  return {level,ratio:calculateEnemyStats(zone,level).enemyWard/sweepWard(level)};
}
const wardAnchors=[
  // Re-infer effective Ward with the base mana regen included. The 38.14 Sp
  // screen suggests +0.09%. The matched 230- and 232-hit spell readings
  // imply +0.02934% and +0.02868%. Limit this correction to the local fit.
  wardAnchor(175000),{level:176455,ratio:1.0009},
  {level:shaperLog230.strength,ratio:1.00029},{level:shaperLog232.strength,ratio:1.00029},
  {level:180000,ratio:1},{level:400000,ratio:1},
  wardAnchor(lowerDrownerLevel,'maelstroms_eye'),wardAnchor(shaperLog237.strength),
  // Worldshaper at 628,825. The final volley after 236 Poison ticks
  // implies Ward ≈ 2.479034e16 at the observed Overflow. Keep the
  // attack curve separate, as a single fight cannot measure its mean.
  {level:628825,ratio:2.479034e16/sweepWard(628825)},
  wardAnchor(650120),wardAnchor(705920),wardAnchor(735725),{level:800000,ratio:1}
];
function fittedWard(level,measured) {
  if(level<=wardAnchors[0].level)return measured;
  const i=wardAnchors.findIndex(a=>a.level>=level);
  if(i<0)return sweepWard(level);
  const a=wardAnchors[i-1],b=wardAnchors[i];
  return sweepWard(level)*logLine(level,a.level,b.level,a.ratio,b.ratio);
}

// Keep the growth seen in the zero-resistance run between known builds.
// Interpolate the small correction to the fitted mean, in the zone's units.
function attackBetween(level,a,b) {
  const left=a.rawAttack/worldshaperAttack(a.level),right=b.rawAttack/worldshaperAttack(b.level);
  return worldshaperAttack(level)*logLine(level,a.level,b.level,left,right);
}

// Use the sweep for the unmeasured opening attacks below 150k, the
// noisy readings around 300k, and the uncertain upper endpoint. Keep
// the closely measured early segment and the high-level fight replays.
const measured=level=>({level,rawAttack:calculateEnemyStats('worldshapers_domain',level).rawAttack});
const [start,end]=bossRange.map(level=>({level,rawAttack:worldshaperAttack(level)}));
const [early,low,mid,logged,late]=[150000,175000,180000,shaperLog237.strength,735725].map(measured);
const lowSample={level:shaperLog230.strength,rawAttack:shaperAttack230};
const resistanceSample={level:shaperLog232.strength,rawAttack:shaperAttack232};
function worldshaper(level,curse) {
  const baseEnemyHP=sweepHP(level);
  const hp={baseEnemyHP,enemyHP:baseEnemyHP*.8**curse};
  if(level>end.level)return {...hp,enemyWard:sweepWard(level),enemyFocus:.616*level**1.4,
    rawAttack:worldshaperAttack(level),source:'Worldshaper · provisional fit',provisional:true,extrapolated:false,
    projectionNote:'Above 800,000 the estimate uses enemy HP and opening hits from losses. Ward is inferred. Long fights here are unverified.'};
  const enemy=calculateEnemyStats('worldshapers_domain',level,curse);
  if(level<early.level)enemy.rawAttack=attackBetween(level,start,early);
  else if(level>low.level && level<mid.level) {
    const [a,b]=level<=lowSample.level?[low,lowSample]:
      level<=resistanceSample.level?[lowSample,resistanceSample]:[resistanceSample,mid];
    enemy.rawAttack=logLine(level,a.level,b.level,a.rawAttack,b.rawAttack);
  }
  else if(level>mid.level && level<logged.level)enemy.rawAttack=attackBetween(level,mid,logged);
  else if(level>late.level)enemy.rawAttack=attackBetween(level,late,end);
  return {...enemy,...hp,enemyWard:fittedWard(level,enemy.enemyWard),source:'Worldshaper measurements · fitted attack',extrapolated:false};
}

// First-hit data alone cannot predict how long an enemy will live.
export function openingOnly(zone,level) {
  if(zone!=='worldshapers_domain' || level>=enemyRanges.worldshapers_domain[0])return null;
  const rawAttack=worldshaperAttack(level);
  return rawAttack ? {rawAttack,enemyFocus:.616*level**1.4} : null;
}

// The first measured Worlddrowner attacks are at 715,900. For the
// long gap below them, use two closer, normalized Worldshaper samples.
const waterReference=level=>convertAttack(worldshaper(level,0).rawAttack,'worldshapers_domain','maelstroms_eye');
const water650=waterReference(650120),water705=waterReference(705920);
const water715=drownerAttack*attackGrowth**((715900-drownerLevel)/200000);
// The 718,808 HP tooltip agrees with the sweep after Curse. Interpolate
// only the small Ward corrections from the two Worlddrowner builds, then
// keep the last ratio. Attack growth is checked independently at 718,808.
const waterWardStart=drownerWard/sweepWard(drownerLevel);
const waterWardEnd=drownerLog808.enemyWard/sweepWard(drownerLog808.strength);
const waterAttackScale=drownerAttack260/worldshaperAttack(drownerLog260.strength);
function worlddrowner(level,curse) {
  const sample=x=>calculateEnemyStats('maelstroms_eye',x,curse);
  const enemy=sample(Math.min(717300,level));
  if(level>drownerLevel) {
    enemy.baseEnemyHP=sweepHP(level);
    enemy.enemyHP=enemy.baseEnemyHP*.8**curse;
    const end=drownerLog808.strength;
    enemy.enemyWard=sweepWard(level)*logLine(Math.min(level,end),drownerLevel,end,waterWardStart,waterWardEnd);
  } else if(level>717300) {
    // Continue the original interpolation through the first log.
    enemy.baseEnemyHP*=drownerHPGrowth**(level-717300);
    enemy.enemyHP=enemy.baseEnemyHP*.8**curse;
    enemy.enemyWard=logLine(level,700000,717300,sample(700000).enemyWard,enemy.enemyWard);
  }
  // Focus inferred from displayed Ward and the two different equipment
  // sets agrees with the Worldshaper formula to within 0.1% near 717k.
  enemy.enemyFocus=.616*level**1.4;
  // Interpolate the two Ward- and enrage-adjusted samples only between
  // them. Over 225 levels, sampling noise can bias a long extrapolation.
  const end=drownerLog260.strength;
  enemy.rawAttack=level<705920 ? logLine(level,650120,705920,water650,water705)
    : level<715900 ? logLine(level,705920,715900,water705,water715)
    : level<drownerLevel ? drownerAttack*attackGrowth**((level-drownerLevel)/200000)
    : level>end ? waterAttackScale*worldshaperAttack(level)
    : logLine(level,drownerLevel,end,drownerAttack,drownerAttack260);
  if(level<715900)return {...enemy,provisional:true,extrapolated:true,
    source:'Worlddrowner · shared attack estimate',
    projectionNote:'Worlddrowner HP and Ward use local data. Estimated attack uses Worldshaper measurements. Check your fight before moving up.'};
  const extrapolated=level>end;
  return {...enemy,extrapolated,source:extrapolated?'Worlddrowner · extended fit':'Worlddrowner · fitted attack'};
}

// We only have one Worldburner measurement. At the same level the
// Worlddrowner fit is within 0.2% for HP and Ward. Borrow its local
// ratios, never its absolute values or the reference build's resistance.
const anchor=calculateEnemyStats('blazing_core',worldburnerLevel);
const reference=calculateEnemyStats('maelstroms_eye',worldburnerLevel);
function worldburner(level,curse) {
  const local=calculateEnemyStats('maelstroms_eye',level);
  const baseEnemyHP=anchor.baseEnemyHP*(local.baseEnemyHP/reference.baseEnemyHP);
  return {
    baseEnemyHP,enemyHP:baseEnemyHP*.8**curse,enemyFocus:.616*level**1.4,
    enemyWard:anchor.enemyWard*(local.enemyWard/reference.enemyWard),
    rawAttack:anchor.rawAttack*attackGrowth**((level-worldburnerLevel)/200000),
    source:'Worldburner · one measurement',extrapolated:level!==worldburnerLevel,
    projectionNote:'Worldburner was measured at 675,300 only. Other levels use estimated growth from two other bosses. Treat farming targets and upgrade gains as provisional.'
  };
}

// Interpolate uncursed HP, Ward and attack in the target zone's units.
// Apply the loaded player's Curse only after joining the two readings.
function betweenSamples(level,a,b) {
  const value=key=>logLine(level,a.level,b.level,a[key],b[key]);
  return {baseEnemyHP:value('baseEnemyHP'),enemyWard:value('enemyWard'),rawAttack:attackBetween(level,a,b)};
}

// Outside the original fitted intervals, join at actual Worldshaper
// samples. The 465,400 measurement helps estimate incoming damage
// between 400k and 600k. Keep the independent research table unchanged.
function extendBoss(zone,name,fit,low,high,nextSample) {
  const shared=level=>{
    const source=level===lowerDrownerLevel?'maelstroms_eye':'worldshapers_domain';
    const stats=source==='worldshapers_domain'?worldshaper(level,0):calculateEnemyStats(source,level);
    return {...stats,level,rawAttack:convertAttack(stats.rawAttack,source,zone)};
  };
  const shaper=zone==='worldshapers_domain';
  const below=[400000,lowerDrownerLevel,shaperLog237.strength,600000].map(shared);
  if(!shaper)below.push(shared(650120),{...fit(low,0),level:low});
  const above=nextSample?[{...fit(high,0),level:high},shared(nextSample)]:[];
  return (level,curse)=>{
    if(shaper && level<=400000)return fit(level,curse);
    if(level>=low && level<=high)return fit(level,curse);
    const points=level<low?below:above;
    const i=points.findIndex(point=>point.level>=level);
    const stats=i<=0?shared(level):points[i].level===level?points[i]:betweenSamples(level,points[i-1],points[i]);
    const {rawAttack}=stats;
    // Keep the Worldshaper HP fit independent of other bosses' rounded HP.
    const {baseEnemyHP,enemyWard}=shaper?fit(level,curse):stats;
    const log=shaper && level===shaperLog237.strength?shaperLog237:null;
    const localSample=!!log || (zone==='maelstroms_eye' && level===lowerDrownerLevel);
    const nearby=level>400000 && level<600000;
    return {baseEnemyHP,enemyHP:baseEnemyHP*.8**curse,enemyWard,rawAttack,enemyFocus:.616*level**1.4,
      provisional:true,extrapolated:!localSample,
      observationLog:log,
      source:name+(log?' · 250 logged fights':localSample?' · one measurement':' · shared boss estimate'),
      projectionNote:log?'Worldshaper damage was measured at 571,575. Higher strengths are estimates.':
        nearby
        ? 'Provisional estimate using Worlddrowner at 465,400 and Worldshaper data including 250 fights at 571,575. Check your fight before moving up.'
        : 'Provisional '+name+' estimate. This range uses measurements from other bosses. Check your fight before moving up.'};
  };
}

const automaticCurves={
  worldshapers_domain:extendBoss('worldshapers_domain','Worldshaper',worldshaper,600000,enemyRanges.worldshapers_domain[1]),
  maelstroms_eye:extendBoss('maelstroms_eye','Worlddrowner',worlddrowner,660000,730000,735725),
  blazing_core:extendBoss('blazing_core','Worldburner',worldburner,worldburnerLevel-10000,worldburnerLevel+10000,705920)
};

export function enemyCurve(zone,level,curse=0) {
  if(!Object.hasOwn(enemyRanges,zone) || !Number.isFinite(level) || !Number.isInteger(curse) ||
      curse<0 || curse>500)return null;
  const [min,max]=enemyRanges[zone];
  if(level<min || level>max)return null;
  return automaticCurves[zone](level,curse);
}
