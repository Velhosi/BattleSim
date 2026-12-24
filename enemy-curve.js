import {calculateEnemyStats,drownerAttack,drownerAttack260,drownerLog260,drownerHPGrowth,drownerLevel,worldburnerLevel} from './estimates.js';

// Only used by the automatic forecast. Keep calculateEnemyStats strict so
// independent checks can still distinguish measurements from extensions.
export const enemyRanges={
  worldshapers_domain:[100000,800000],
  maelstroms_eye:[660000,730000],
  blazing_core:[worldburnerLevel-10000,worldburnerLevel+10000]
};
const attackGrowth=1.062e30/9.9e24; // Worldshaper, 600k to 800k

function logLine(level,lo,hi,a,b) {
  return a*(b/a)**((level-lo)/(hi-lo));
}

function worldshaper(level,curse) {
  const sample=x=>calculateEnemyStats('worldshapers_domain',x);
  const enemy=calculateEnemyStats('worldshapers_domain',level,curse);
  let source='Worldshaper measurements';
  if(level<150000) {
    // The 100k and 125k tests were one-shots. Extend only the opening attack
    // from the closest observed segment. HP and Ward remain interpolated.
    enemy.rawAttack=logLine(level,150000,160000,sample(150000).rawAttack,sample(160000).rawAttack);
    source='Worldshaper · estimated low-level attack';
  } else if(level>295000 && level<301000) {
    // The raw attack samples at 299k and 300k are inverted. Pool the two
    // values in log space before interpolation to avoid a false safe pocket
    // in the strength search. The measured HP dip stays intact because the
    // simultaneous rise in Ward already offsets it at the benchmark Focus.
    const pooled=Math.sqrt(sample(299000).rawAttack*sample(300000).rawAttack);
    enemy.rawAttack=level<299000 ? logLine(level,295000,299000,sample(295000).rawAttack,pooled)
      : level>300000 ? logLine(level,300000,301000,pooled,sample(301000).rawAttack) : pooled;
    source='Worldshaper · smoothed attack';
  } else if(level>705920 && level<800000) {
    source='Worldshaper · provisional fit';
  }
  return {...enemy,source,extrapolated:level<150000};
}

function worlddrowner(level,curse) {
  const sample=x=>calculateEnemyStats('maelstroms_eye',x,curse);
  const enemy=sample(Math.min(717300,level));
  if(level>717300) {
    // Continue from the final HP and Ward segment.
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
  enemy.rawAttack=level<drownerLevel ? drownerAttack*attackGrowth**((level-drownerLevel)/200000)
    : level>end ? drownerAttack260*attackGrowth**((level-end)/200000)
    : logLine(level,drownerLevel,end,drownerAttack,drownerAttack260);
  const extrapolated=level<715900 || level>end;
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

export function enemyCurve(zone,level,curse=0) {
  if(!Object.hasOwn(enemyRanges,zone) || !Number.isFinite(level) || !Number.isInteger(curse) ||
      curse<0 || curse>500)return null;
  const [min,max]=enemyRanges[zone];
  if(level<min || level>max)return null;
  if(zone==='blazing_core')return worldburner(level,curse);
  return zone==='worldshapers_domain'?worldshaper(level,curse):worlddrowner(level,curse);
}
