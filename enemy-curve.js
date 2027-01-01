import {calculateEnemyStats,drownerAttack,drownerAttack260,drownerLog260,worldshaperAttack,
  drownerLevel,drownerWard,drownerLog808,drownerValidationLogs,lowerDrownerLevel,shaperLog230,shaperAttack230,
  shaperLog232,shaperAttack232,shaperLog237,worldburnerLevel} from './estimates.js?v=20';

// All three elemental bosses share stats at a given strength. Keep the
// original measurements in calculateEnemyStats for independent comparisons.
const bossRange=Object.freeze([100000,2000000]);
export const enemyRanges=Object.freeze({worldshapers_domain:bossRange,maelstroms_eye:bossRange,blazing_core:bossRange});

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
function wardAnchor(level,ward=calculateEnemyStats('worldshapers_domain',level).enemyWard) {
  return {level,ratio:ward/sweepWard(level)};
}
const lastWaterWard=wardAnchor(drownerLog808.strength,drownerLog808.enemyWard);
const wardAnchors=[
  // Re-infer effective Ward with the base mana regen included. The 38.14 Sp
  // screen suggests +0.09%. The matched 230- and 232-hit spell readings
  // imply +0.02934% and +0.02868%. Limit this correction to the local fit.
  wardAnchor(175000),{level:176455,ratio:1.0009},
  {level:shaperLog230.strength,ratio:1.00029},{level:shaperLog232.strength,ratio:1.00029},
  {level:180000,ratio:1},{level:400000,ratio:1},
  // Refit both rounded screens (465,400 and 675,300) using sweep HP.
  // After h Poison ticks the residual scales as HP * .976**h. Adjust
  // Ward so the weighted volleys still reproduce the observed overkill.
  wardAnchor(lowerDrownerLevel,2.63091304594543e15),wardAnchor(shaperLog237.strength),
  // Worldshaper at 628,825. The final volley after 236 Poison ticks
  // implies Ward ≈ 2.479034e16 at the observed Overflow. Keep the
  // attack curve separate, as a single fight cannot measure its mean.
  {level:628825,ratio:2.479034e16/sweepWard(628825)},
  wardAnchor(650120),wardAnchor(worldburnerLevel,3.97007633472553e16),wardAnchor(705920),
  wardAnchor(drownerLevel,drownerWard),lastWaterWard,
  {...lastWaterWard,level:drownerValidationLogs.at(-1).strength},
  wardAnchor(735725),{level:800000,ratio:1}
];
function fittedWard(level) {
  if(level<=wardAnchors[0].level)return calculateEnemyStats('worldshapers_domain',level).enemyWard;
  const i=wardAnchors.findIndex(a=>a.level>=level);
  if(i<0)return sweepWard(level);
  const a=wardAnchors[i-1],b=wardAnchors[i];
  return sweepWard(level)*logLine(level,a.level,b.level,a.ratio,b.ratio);
}

// Interpolate the correction to the zero-resistance sweep. All samples
// have had their own enrage, resistance, pet and Reckless effects removed.
function attackBetween(level,a,b) {
  const left=a.rawAttack/worldshaperAttack(a.level),right=b.rawAttack/worldshaperAttack(b.level);
  return worldshaperAttack(level)*logLine(level,a.level,b.level,left,right);
}
const measured=(level,zone='worldshapers_domain')=>({level,rawAttack:calculateEnemyStats(zone,level).rawAttack});
const sweep=level=>({level,rawAttack:worldshaperAttack(level)});
const start=sweep(bossRange[0]),early=measured(150000),mid=measured(180000);
const earlyLogs=[measured(175000),{level:shaperLog230.strength,rawAttack:shaperAttack230},
  {level:shaperLog232.strength,rawAttack:shaperAttack232},mid];
const waterStart={level:drownerLevel,rawAttack:drownerAttack};
const waterEnd={level:drownerLog260.strength,rawAttack:drownerAttack260};
// Apply the last measured correction through the validated high-level
// interval. A noisy slope over 225 strengths drifts if extrapolated.
const waterScale=drownerAttack260/worldshaperAttack(waterEnd.level);
const high={level:730000,rawAttack:worldshaperAttack(730000)*waterScale};
const anchors=[
  mid,measured(lowerDrownerLevel,'maelstroms_eye'),measured(shaperLog237.strength),
  measured(600000),measured(650120),measured(worldburnerLevel,'blazing_core'),
  measured(705920),waterStart,waterEnd,high,measured(735725),sweep(800000)
];
function fittedAttack(level) {
  if(level<early.level)return attackBetween(level,start,early);
  if(level<=earlyLogs[0].level)return measured(level).rawAttack;
  if(level>anchors.at(-1).level)return worldshaperAttack(level);
  const points=level<=mid.level?earlyLogs:anchors;
  const i=points.findIndex(a=>a.level>=level);
  const a=points[i-1],b=points[i];
  if(level===b.level)return b.rawAttack;
  // Keep the locally fitted segments, including the 236-hit replay at 628,825.
  if(points===earlyLogs || a.level===600000 || a===waterStart)
    return logLine(level,a.level,b.level,a.rawAttack,b.rawAttack);
  return attackBetween(level,a,b);
}

// First-hit data alone cannot predict how long an enemy will live.
export function openingOnly(zone,level) {
  if(!Object.hasOwn(enemyRanges,zone) || level>=bossRange[0])return null;
  const rawAttack=worldshaperAttack(level);
  return rawAttack ? {rawAttack,enemyFocus:.616*level**1.4} : null;
}

export function enemyCurve(zone,level,curse=0) {
  if(!Object.hasOwn(enemyRanges,zone) || !Number.isFinite(level) || !Number.isInteger(curse) ||
      curse<0 || curse>500 || level<bossRange[0] || level>bossRange[1])return null;
  const baseEnemyHP=sweepHP(level);
  const observationLog=level===shaperLog237.strength?shaperLog237:null;
  const sparse=level>400000 && level<600000;
  const projectionNote=level>800000
    ? 'Above 800,000 the estimate uses enemy HP and opening hits from losses. Ward is inferred. Long fights here are unverified.'
    : observationLog?'Enemy damage was measured at 571,575. Higher strengths are estimates.'
    : sparse?'Provisional estimate using the fight at 465,400 and 250 fights at 571,575. Check your fight before moving up.'
    : undefined;
  return {baseEnemyHP,enemyHP:baseEnemyHP*.8**curse,enemyFocus:.616*level**1.4,
    enemyWard:fittedWard(level),rawAttack:fittedAttack(level),observationLog,
    source:'Shared elemental boss measurements',projectionNote,provisional:!!projectionNote,
    extrapolated:level>735725 || level<early.level};
}
