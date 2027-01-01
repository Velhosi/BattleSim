import {drownerLog,drownerLog260,drownerLog754,drownerLog808,drownerValidationLogs,
  estimateEncounter,incomingScale,simulateBattle,hitProtection,shaperLog230,shaperLog232,shaperLog261,shaperLog262,shaperGrowthChange} from './estimates.js?v=19';
import {enemyHitMultiplier,evaluator,manaState,scenarioFor} from './model.js?v=6';
import {enemyCurve,enemyRanges} from './enemy-curve.js?v=15';
import {autoReadings} from './auto-stats.js?v=2';
import {projectionRange,validSpreads} from './combat.js?v=9';

const drownerLogs=[drownerLog,drownerLog260,drownerLog754,drownerLog808,...drownerValidationLogs];

// After h poison ticks, enemy HP is H*q^h minus the spell volleys
// weighted by the remaining poison ticks. The winning volley leaves
// that weighted spell total equal to H*q^h + overkill. At fixed h,
// mana, Raging and Aries follow the same sequence at every strength.
// Only enemy HP and Ward change the spell power needed to finish.
function attackTiming(level,range,enemyAt,poison) {
  const {before,encounter,minStrength,maxStrength,spread}=range;
  const replay=n=>encounter(n,before,0,0,'summary');
  const current=replay(level);
  if(!current.win)return null;
  const {hits,overkill}=current;
  const residual=current.enemyHP*(1-.002*poison)**hits;
  const weighted=residual+overkill;
  if(!(residual>0 && Number.isFinite(weighted)))return null;
  const ref=enemyAt(level);
  function required(n) {
    const e=enemyAt(n);
    return (e.enemyHP/ref.enemyHP)*((before.focus+e.enemyWard)/(before.focus+ref.enemyWard));
  }
  // Look both below and above the selected mob. Weak spells can move
  // the transition down even if every normal replay wins.
  function through(scale) {
    let lo=minStrength-1,hi=maxStrength+1;
    while(hi-lo>1) {
      const mid=Math.floor((lo+hi)/2);
      if(required(mid)*residual<=weighted*scale)lo=mid;
      else hi=mid;
    }
    return lo<minStrength?null:lo;
  }
  const last=through(1);
  if(last==null || last<level || last===maxStrength)return null;
  // Verify both sides with real incoming attacks. A loss on the same
  // hit is a defense limit and cannot confirm an extra attack.
  const end=replay(last),next=replay(last+1);
  if(!end.win || end.hits!==hits || next.hits<=hits)return null;
  const weak=spread?through(1-spread/100):last;
  const strong=spread?through(1+spread/100):last;
  return {edge:{level:last,hits,nextHits:next.hits,fatal:next.win===false},
    weak,strong,overkill,spellDrop:overkill/weighted,
    spellGain:required(last+1)*residual/weighted-1};
}

// Fresh player totals, zone and selected mob determine the entire replay.
// Do not infer a win or a safety margin from a player having selected a mob.
export function profileModel(player,settings={}) {
  const {step=25}=settings;
  const c=player.combat, level=player.Enemy;
  if(!Number.isInteger(step)||step<1||step>1000||!validSpreads(settings.spread??1,settings.incomingSpread??1))return null;
  const enemy=c && enemyCurve(player.Zone,level,c.curse);
  if(!enemy)return null;
  const {element,enemy:target}=scenarioFor(player);
  const readings={...settings,...autoReadings(player,settings),element,enemy:target};
  const automatic={...readings,incomingHit:0,rawAttack:0};
  const base=estimateEncounter(player,automatic,level,enemy);
  if(!base.fight || !base.incoming || !base.effectiveWard || !base.effectiveFocus ||
      !Number.isFinite(base.costPerRound))return null;
  // Compare with the nearest run. Never substitute its damage for the
  // loaded build's actual Ward, resistance or number of enemy attacks.
  const sustained=c.sagittarius && base.fight.hits>c.enrage;
  const nearest=!enemy.provisional && player.Zone==='maelstroms_eye' && sustained
    ? drownerLogs.reduce((a,b)=>Math.abs(level-a.strength)<=Math.abs(level-b.strength)?a:b) : null;
  const sameTeam=sample=>c.ward===sample.wardLevel && !c.haste && !c.regen &&
    !c.damagePet && !c.focusPet && !c.resistancePet && !c.immunity && !c.resurrect;
  function matchesAt(n,sample) {
    const f=n===level ? base.fight : estimateEncounter(player,automatic,n,enemyCurve(player.Zone,n,c.curse)).fight;
    return f?.win && f.hits===sample.hits;
  }
  // Check the loaded build's timing at the reference itself. The later
  // runs used Curse, Poison and Ward, with two different Ward levels.
  function inLoggedInterval(benchmark) {
    if(level<=drownerLog754.strength)return base.fight.hits>=drownerLog.hits;
    if(benchmark.wardLevel!=null && !sameTeam(benchmark))return false;
    if(!matchesAt(benchmark.strength,benchmark))return false;
    if(level===benchmark.strength)return true;
    if(level<benchmark.strength)return base.fight.win && base.fight.hits>=benchmark.hits-1;
    return matchesAt(level-1,benchmark);
  }
  const sameOffense=base.overflow>0 && base.advantage && c.staff===base.element &&
    c.aries && c.raging===2 && c.reckless===5 && c.curse===13 && c.poison===13;
  const sameMechanics=nearest && level>=drownerLog.strength &&
    base.fight.hits<=Math.max(drownerLog260.hits,nearest.hits)+1 &&
    sameOffense && c.enrage===201;
  // Between two runs of the same length, a new reference can be closer
  // but already require an extra attack on the older build. Check the
  // other side of this interval before falling back to the wide test.
  let matched=null;
  if(sameMechanics) {
    if(inLoggedInterval(nearest))matched=nearest;
    else if(nearest.wardLevel!=null && level!==nearest.strength) {
      const other=drownerLogs[drownerLogs.indexOf(nearest)+Math.sign(level-nearest.strength)];
      if(other?.wardLevel===nearest.wardLevel && other.hits===nearest.hits && inLoggedInterval(other))matched=other;
    }
  }
  const benchmark=matched??nearest;
  // Test the build at the attack growth change. Selecting an easier
  // mob (or dying early on a harder one) should leave this range intact.
  const highShaper=player.Zone==='worldshapers_domain' && c.sagittarius &&
    estimateEncounter(player,automatic,shaperGrowthChange,enemyCurve(player.Zone,shaperGrowthChange,c.curse)).fight?.win;
  // Check the fixed reference even when the selected mob has changed.
  // A different team or a different round at the reference keeps ±1%.
  const shaperMatch=highShaper && sameOffense && c.enrage===200 && c.libra && c.renewing===1 &&
    sameTeam(shaperLog261) && matchesAt(shaperLog261.strength,shaperLog261);
  const calibrated=Boolean(matched || shaperMatch);
  const defaultSpread=matched ? (matched.spellSpread??(level<=717633 ? .005 : .01))
    : shaperMatch ? shaperLog261.spellSpread : 1;
  const spread=settings.spread??defaultSpread;
  // Both 10% enrage samples support the same margin. Changing pets
  // changes the example shown, while preserving the preview's tests.
  const ordinaryShaper=player.Zone==='worldshapers_domain' && !c.sagittarius;
  const highSample=shaperMatch || Math.abs(level-shaperLog261.strength)<Math.abs(level-shaperLog262.strength)
    ? shaperLog261 : shaperLog262;
  const incomingLog=highShaper?highSample:ordinaryShaper?(c.resurrect?shaperLog230:shaperLog232):null;
  const defaultIncoming=benchmark?.spread??incomingLog?.spread??
    (enemy.provisional && sustained?drownerLog260.spread:defaultSpread);
  const incomingSpread=settings.incomingSpread??(highShaper || settings.spread==null || spread===1 ? defaultIncoming : spread);
  const customRanges=spread!==defaultSpread || incomingSpread!==defaultIncoming;
  const playerWard=100*base.effectiveWard/(base.effectiveWard+enemy.enemyFocus);
  const enemyWard=100*enemy.enemyWard/(enemy.enemyWard+base.effectiveFocus);
  Object.assign(readings,{playerWard,enemyWard});
  const initial={...readings,extraConduit:0};
  const current=evaluator(player,initial)({});
  const evaluate=evaluator(player,readings);
  const mana=manaState(player,initial);
  // Anchor the steps at the exact API mob so +25 always means one game step.
  const [floor,limit]=enemyRanges[player.Zone];
  const minLevel=level-Math.floor((level-floor)/step)*step;
  const maxLevel=level+Math.floor((limit-level)/step)*step;
  const hp=base.maxHP+base.shieldSize;
  const spell=base.spellDamage*(base.effectiveFocus+base.enemyWard)/base.effectiveFocus;
  const coefficient=player.TotalBoosts[51]||0;
  const shieldRank=player.BaseBoosts[24]||player.TotalBoosts[24]||0;
  function build(f,after=true) {
    const maxMana=base.maxMana*f.manaPool;
    const costPerRound=base.costPerRound*f.manaDemand*.96**(after?settings.extraConduit||0:0);
    const manaRestored=costPerRound*2**Math.min(0,f.sustain);
    const maxHP=base.maxHP*f.hp;
    const shieldSize=shieldRank?base.shieldSize*f.shield*100/shieldRank:base.maxMana*player.Level*f.shield;
    const curse=after?(settings.testCurse??c.curse):c.curse;
    const power=f.rawDamage*(1+coefficient*Math.max(0,f.sustain))/(1+coefficient*Math.max(0,mana.observed));
    return {power,curseRatio:.8**(curse-c.curse),maxHP,maxMana,shieldSize,costPerRound,manaRestored,
      focus:base.effectiveFocus*f.focus,ward:base.effectiveWard*f.wardRatio,resistance:f.resistance,
      healing:base.healing*f.heal,heal:base.healing*f.heal/hp,durability:(maxHP+shieldSize)/hp,
      mitigation:f.mitigation};
  }
  // Swap only pets. Keep the same gear, Conduit and stress ranges, even
  // when the new team takes a different number of hits at the reference.
  function petBuild(team) {
    const ratio=(key,multiplier=1.2)=>multiplier**((team[key]||0)-(c[key]||0));
    const rate=ratio('haste');
    const candidate=build({...current,rawDamage:ratio('damagePet')*rate,
      focus:ratio('focusPet'),wardRatio:ratio('ward'),resistance:ratio('resistancePet',.85),
      manaDemand:rate,sustain:mana.observed-Math.log2(rate)},false);
    return {...candidate,combat:team,curseRatio:ratio('curse',.8),spellsPerRound:base.spellsPerRound*rate};
  }
  // Cache only per-strength enemy data, never a player's upgraded state.
  const enemies=new Map([[level,enemy]]);
  const received=incomingScale(player);
  function enemyAt(level) {
    if(!enemies.has(level))enemies.set(level,enemyCurve(player.Zone,level,c.curse));
    const e=enemies.get(level);
    if(!e)throw Error('Strength outside the supported range.');
    return e;
  }
  function encounter(level,b,outgoing=0,incoming=0,trace=false) {
    const e=enemyAt(level);
    // Apply equipped modifiers once. b.resistance only covers new ranks.
    const opening=e.rawAttack*received*e.enemyFocus/(b.ward+e.enemyFocus)*b.resistance*(1+incoming);
    const roundDamage=spell*base.spellsPerRound*b.power*b.focus/(b.focus+e.enemyWard)*(1+outgoing);
    const enemyHP=e.enemyHP*b.curseRatio;
    const combat=b.combat??c;
    const fight=simulateBattle({...b,enemyHP,incoming:opening,roundDamage,spellsPerRound:b.spellsPerRound??base.spellsPerRound},combat,trace===true);
    if(!trace)return Boolean(fight.win);
    const nextHit=opening*enemyHitMultiplier(combat,fight.hits+1);
    const nextProtection=fight.win?hitProtection(combat,fight,nextHit,b.healing):null;
    return {...fight,enemyHP,nextHit,nextProtection,health:fight.hp,shieldAndHp:b.maxHP+b.shieldSize};
  }
  const range=projectionRange({minLevel,maxLevel,minStrength:floor,maxStrength:limit,step,spread,incomingSpread,encounter,
    before:build(current,false),purchaseBefore:build(evaluate({})),build});
  // The gear optimizer includes the current enemy Ward and mana adjustment
  // in its preliminary score. Undo those two factors before replaying, so
  // each target uses its own Focus check and available mana each round.
  function projectGear({damage,health,ward,pool,rate,time,focus},atLeast) {
    const sustain=mana.observed+Math.log2(pool/rate);
    const rawDamage=damage*(1-enemyWard/100*(1-1/focus))*mana.factor(mana.observed)/mana.factor(sustain);
    const candidate=build({...current,rawDamage,sustain,focus,hp:health,heal:health,wardRatio:ward,
      shield:current.shield*pool,manaDemand:rate*time,manaPool:pool},false);
    if(atLeast!=null && (atLeast>maxLevel || !encounter(atLeast,candidate,-spread/100,incomingSpread/100)))return {level:null};
    return range.ceiling(candidate);
  }
  const timing=attackTiming(level,range,enemyAt,c.poison||0);
  const roundEdge=timing?.edge??null;
  return {...range,fitted:true,benchmark,incomingLog,calibrated,defaultSpread,defaultIncoming,customRanges,timing,roundEdge,referenceHits:base.fight.hits,base,readings,evaluate,
    enemyWard,playerWard,projectGear,petBuild,source:enemy.source,extrapolated:enemy.extrapolated,
    projectionNote:enemy.projectionNote};
}
