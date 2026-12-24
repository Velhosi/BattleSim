import {calculateEnemyStats,convertAttack,drownerAttack,drownerAttack260,drownerLog260,
  drownerHPGrowth,drownerLevel,lowerDrownerLevel,shaperLog237,worldburnerLevel} from './estimates.js?v=5';

// Only used by the automatic forecast. Keep calculateEnemyStats strict so
// independent checks can still distinguish measurements from extensions.
const bossRange=Object.freeze([100000,800000]);
export const enemyRanges={worldshapers_domain:bossRange,maelstroms_eye:bossRange,blazing_core:bossRange};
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

// The first measured Worlddrowner attacks are at 715,900. For the
// long gap below them, use two closer, normalized Worldshaper samples.
const waterReference=level=>convertAttack(worldshaper(level,0).rawAttack,'worldshapers_domain','maelstroms_eye');
const water650=waterReference(650120),water705=waterReference(705920);
const water715=drownerAttack*attackGrowth**((715900-drownerLevel)/200000);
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
  enemy.rawAttack=level<705920 ? logLine(level,650120,705920,water650,water705)
    : level<715900 ? logLine(level,705920,715900,water705,water715)
    : level<drownerLevel ? drownerAttack*attackGrowth**((level-drownerLevel)/200000)
    : level>end ? drownerAttack260*attackGrowth**((level-end)/200000)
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
  return {baseEnemyHP:value('baseEnemyHP'),enemyWard:value('enemyWard'),rawAttack:value('rawAttack')};
}

// Outside the original fitted intervals, join at actual Worldshaper
// samples. The 465,400 measurement also fills the 400k–600k gap for
// Worldshaper. Keep the independent research table unchanged.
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
    const {baseEnemyHP,enemyWard,rawAttack}=stats;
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
  worldshapers_domain:extendBoss('worldshapers_domain','Worldshaper',worldshaper,600000,bossRange[1]),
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
