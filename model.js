import {elements, zones, items} from './data.js';

// The first volley precedes the first enemy hit. The three measured
// thresholds (200, 201 and 202) fit Aries on the following volley.
export function ariesFactor(combat,hits) {
  if(!combat.aries)return 1;
  return 1.03**Math.max(0,hits+1-(combat.enrage??200));
}

export function enemyHitMultiplier(combat,hit) {
  return (combat?.sagittarius?1.07:1.1)**Math.max(0,hit-(combat?.enrage??200));
}

export const defaults = {
  enemyWard:80, playerWard:80, rounds:110, hit:1, regen:0, manaRatio:0,
  conduit:0, extraConduit:0, wisdom:0, resonance:0, overflow:0,
};
export function weakElement(player) {
  return ({nature:'fire',fire:'water',water:'nature'})[zones[player.Zone]?.[1]];
}
export function scenarioFor(player) {
  const rank=element=>player.BaseBoosts?.[21+elements.indexOf(element)]||0;
  const enemy=zones[player.Zone]?.[1] || 'mixed';
  const element=weakElement(player) || player.MagicType || [...elements].sort((a,b)=>rank(b)-rank(a))[0];
  return {...defaults, sizes:{}, element, enemy};
}

const shards = [
  ['Damage','Multiplies damage from all spells.'],
  ['Multicast','Raises the expected number of casts per attack.'],
  ['Crit chance','Increases the expected number of critical hits.'],
  ['Crit damage','Makes critical hits stronger.'],
  ['Haste','Lets you cast more frequently.'],
  ['Health','Increases maximum HP and natural healing by the same factor. Your opening shield stays the same.'],
  ['Ward boost','Multiplies ward, including gear and Mana Dust upgrades.'],
  ['Focus','Overcomes part of the enemy’s ward.'],
  ['Mana','Increases mana, regeneration and the size of an existing Mana Shield.'],
  ['Overload','Trades more mana use for higher damage.'],
  ['Time dilation','Slows enemy attacks so you get more casts per enemy turn.']
];
const cap = name => name[0].toUpperCase() + name.slice(1);
const rankLimit = 0xffffffff;
export function maxSize(option) {
  const level = option.level ?? 0;
  return Number.isSafeInteger(level) && level>=0 ? Math.max(0,rankLimit-level) : 0;
}
export function defaultSize(option) {
  const size = option.type==='shard' ? 100_000 : option.type==='dust' ? 5_000 : option.id===24 ? 10 : 1;
  return Math.min(size,maxSize(option));
}
// Market midpoints can be half a Dust. Keep totals exact in half units
// and round up once per purchase line when debiting a whole-MD budget.
const validPrice = p => Number.isFinite(p) && p>0 && (Number.isSafeInteger(p) || Number.isSafeInteger(p*2));
const halfUnits = price => BigInt(price*2);
const wholeMD = units => (units+1n)/2n;

// A repeat purchase always uses the original increment, even near the rank cap.
function canBuy(option) {
  const size=option.size??1;
  return validPrice(option.price) &&
    Number.isSafeInteger(size) && size>0 && size<=maxSize(option);
}
export function affordableIncrement(option,budget) {
  if (!canBuy(option)) return 0;
  const size=option.size??1;
  return Math.floor(affordable(option,budget)/size)*size;
}
export function upgrades(player, prices, settings) {
  const spell = elements.indexOf(settings.element), enemy = elements.indexOf(settings.enemy);
  const options = [
    [1, 'Spellpower', 0, 'dust', 1, 'Adds raw spellpower before your damage multipliers.'],
    [2, 'Ward', 1, 'dust', 1, 'Adds raw ward before the ward shard multiplier.'],
    [21+spell, cap(settings.element)+' spell', items[13+spell][1], 'tome', 13+spell,
      'Each active spell rank multiplies base spell damage by 1.10. Higher ranks use more mana.'],
    [24, 'Mana Shield', 5, 'tome', 16, 'Increases your opening shield based on your mana pool.'],
    ...shards.map(([name, description], i) => [40+i, name, 8+i, 'shard', 2, description])
  ];
  if (enemy >= 0) options.push([83+enemy,cap(settings.enemy)+' resistance',6,'resist',13+enemy,
    'Reduces incoming damage from this enemy element.']);
  return options.map(([id,name,icon,type,item,description]) => {
    const option = {id,name,icon,type,item,description,group:type==='resist'?'tome':type,
      price:item===1 ? 1 : prices[item], level:player.BaseBoosts[id] || 0};
    const amount=settings.sizes?.[id];
    option.size=Number.isSafeInteger(amount) && amount>0 ? Math.min(amount,maxSize(option)) : defaultSize(option);
    return option;
  });
}

// Exact finite sums of next-level prices. MD amounts exceed safe JS integers for late-game players.
export function quantity(option, count) {
  const a = BigInt(option.level), b = a + BigInt(count);
  const diff = (b-a)*(b+a+1n);
  switch (option.type) {
    case 'dust': return 1000n*(b*(b+1n)*(2n*b+1n)-a*(a+1n)*(2n*a+1n))/6n;
    case 'shard': return diff;
    case 'tome':
    case 'resist': return option.id === 24 ? diff/2n : diff*(a*(a+1n)+b*(b+1n))/4n;
  }
}
export const cost = (option, n) => wholeMD(quantity(option,n)*halfUnits(option.price));
export function affordable(option, budget) {
  if (!validPrice(option.price) || !maxSize(option) || budget<=0n) return 0;
  const available = budget*2n / halfUnits(option.price);
  let lo = 0, hi = 1;
  const limit=maxSize(option);
  while (hi < limit && quantity(option,hi) <= available) hi *= 2;
  hi = Math.min(hi,limit+1);
  while (lo+1 < hi) {
    const mid = Math.floor((lo+hi)/2);
    if (quantity(option,mid) <= available) lo = mid;
    else hi = mid;
  }
  return lo;
}

const triangle = n => n*(n+1)/2;
export function brewing(player, settings, prices) {
  const potency = 5*(1+(player.TotalBoosts[108]||0)/100);
  const hours = 1+(player.TotalBoosts[110]||0)/100;
  const herbs = tier => {
    const t=BigInt(tier);
    return t*(t+1n)/2n+t**3n/5000n;
  };
  const wisdom = herbs(settings.wisdom), resonance = herbs(settings.resonance);
  const missing = Boolean(((wisdom || resonance) && !prices[40]) || (resonance && !prices[41]));
  const units = (wisdom+resonance)*halfUnits(prices[40]||0)+resonance*halfUnits(prices[41]||0);
  return {wisdom:settings.wisdom*potency, resonance:settings.resonance*potency, hours, missing,
    brewCost:wholeMD(units), reserve:wholeMD(units*BigInt(Math.ceil((settings.reserveHours??0)/hours)))};
}

// The normal floating-point cost multiplier underflows at high Conduit levels.
export const conduitLogCost = level => level*Math.log10(.96);

// Experimental first-round values. Keep both cost and demand logarithmic
// through the Overflow calculation, even when displayed usage rounds to zero.
export function calculateManaUsage(player, settings={}) {
  const b=player.TotalBoosts;
  const id=21+elements.indexOf(settings.element || scenarioFor(player).element);
  const spellRank=b[id]??player.BaseBoosts?.[id]??0;
  const haste=(b[44]||1)*1.2**(player.combat?.haste||0);
  const attacksPerRound=haste*(b[50]||1);
  const spellsPerRound=attacksPerRound*(b[41]||1);
  const secondsPerRound=3*(b[50]||1);
  const logCost=Math.log(2+6*spellRank)+Math.log(b[49]||1)+(settings.conduit||0)*Math.log(.96);
  const logUsage=logCost+Math.log(haste)+Math.log(b[41]||1)-Math.log(3);
  return {logUsage,logCost,attacksPerRound,spellsPerRound,secondsPerRound,spellRank,
    maxMana:(b[7]||0)*(b[48]||1)};
}

// Tooltip formula. Returns the bonus as a decimal, before the base multiplier.
export function calculateOverflow(logUsage,regen,coefficient) {
  if (!(regen>0 && coefficient>0)) return 0;
  return Math.max(0,coefficient*(Math.log(regen)-logUsage)/Math.LN2);
}

// Multiple critical hits are supported. Treat the damage of successive
// guaranteed crits as linear, pending further tests above two crits per spell.
export function expectedCritMultiplier(chanceTotal,damageTotal) {
  const chance=Math.max(0,chanceTotal-1);
  // A spell with zero critical hits still deals one regular hit.
  return Math.max(0,1-chance)+chance*(damageTotal+.5);
}

export function manaState(player, settings) {
  const usage=calculateManaUsage(player,settings);
  const coeff = player.TotalBoosts[51]||0;
  const observed = settings.overflow>0 && coeff ? settings.overflow/(100*coeff)
    : settings.manaRatio>0 ? Math.log2(settings.manaRatio/100)
    : settings.manaRegen>0 ? (Math.log(settings.manaRegen)-usage.logUsage)/Math.LN2 : null;
  // An observed ratio already includes the current Conduit. Apply only the change.
  const projected = observed === null ? null : observed - (settings.extraConduit||0)*Math.log2(.96);
  // Steady-state mana shortage. The half-damage floor is provisional.
  const factor = log => log == null ? 1 : log<0 ? Math.max(.5,2**log) : 1+coeff*log;
  return {...usage,observed,projected,factor,change:factor(projected)/factor(observed)};
}

// Express mana in volleys. Sustainable builds need no depletion simulation.
// The measured regen rate is assumed to scale with the Mana shard boost.
export function manaReserve(info,sustain,demand,pool,extraConduit=0) {
  if (sustain==null || sustain>=0 || !(info.maxMana>0)) return null;
  const logCapacity=Math.log(info.maxMana*pool)-info.logUsage-Math.log(info.secondsPerRound*demand)
    -extraConduit*Math.log(.96);
  return {capacity:Math.exp(logCapacity),recovery:2**sustain,factor:info.factor(sustain)};
}
const intrinsic = id => id === 42 ? 1.05 : id === 43 ? 1.5 : 1;

// Compare a build to the loaded one. Holding unchanged factors fixed cancels
// unknown constants (e.g. mastery, stats and pet multipliers) in the ratios.
export function evaluator(player, settings) {
  const base=player.BaseBoosts, totals=player.TotalBoosts;
  const rank = 21 + elements.indexOf(settings.element);
  const resist = 83 + elements.indexOf(settings.enemy);
  const slopes = [];
  for (let i=40;i<=50;i++) {
    if (base[i] && totals[i] > intrinsic(i)) slopes.push((totals[i]-intrinsic(i))/base[i]);
  }
  // Use the common shard slope for untrained boosts. Some totals have extra gear bonuses.
  const fallback = slopes.length ? Math.max(.0002, Math.min(...slopes)) : .0002;
  const start = {}, step = {};
  for (let i=40;i<=50;i++) {
    start[i] = Math.max(1, totals[i] || intrinsic(i) + (base[i]||0)*fallback);
    // Gear can add a flat bonus as well as amplify research. Keep the flat
    // contribution in the starting total without multiplying it per new rank.
    const gearStep=player.gear?.steps?.[i];
    step[i] = Number.isFinite(gearStep) && gearStep>0 ? gearStep :
      base[i] && start[i]>intrinsic(i) ? (start[i]-intrinsic(i))/base[i] : fallback;
  }
  const sp = totals[8] || triangle(base[1] || 0) || 1;
  const ward = totals[9] || triangle(base[2] || 0) || 1;
  const hp = Math.max(1,totals[4]||1)*start[45]*(player.Level+9);
  const manaInfo = manaState(player,settings);
  // Shield scaling remains approximate. In calibrated encounters the actual
  // measured shield replaces this proxy. Max mana itself excludes battle level.
  const shieldUnit = Math.max(1,manaInfo.maxMana)*player.Level/100;
  const initialPool = hp + shieldUnit*(base[24]||0);
  const crit = expectedCritMultiplier(start[42],start[43]);
  const rawRatio = (id, n, value) => 1 + n*((base[id]||0)+(n+1)/2)/value;
  return increments => {
    const mult = id => 1 + (increments[id]||0)*step[id]/start[id];
    const critFactor = expectedCritMultiplier(start[42]*mult(42),start[43]*mult(43))/crit;
    const penetration = 1 / (1 - settings.enemyWard/100 * (1-1/mult(47)));
    // Time Dilation lengthens the interval between enemy attacks. It adds
    // casts per enemy turn while leaving mana demand per second unchanged.
    const manaRate = mult(41)*mult(44)*mult(49);
    const casting = manaRate*mult(50);
    // Work in logs for large rank increases, e.g. custom prices in a fresh account.
    const addedRanks=increments[rank]||0;
    const spellLog = addedRanks*Math.log(1.1);
    // Spell damage grows exponentially, but mana cost grows linearly.
    const costRatio=(2+6*Math.max(0,manaInfo.spellRank+addedRanks))/(2+6*manaInfo.spellRank);
    const sustain = manaInfo.projected == null ? null :
      manaInfo.projected + Math.log2(mult(48)) - Math.log2(manaRate*costRatio);
    const manaAdjustment = manaInfo.factor(sustain)/manaInfo.factor(manaInfo.projected);
    const rawDamage = Math.log(rawRatio(1, increments[1]||0, sp)*mult(40)*critFactor*casting)+spellLog;
    const damage = rawDamage+Math.log(penetration*manaAdjustment);
    const pool = hp*mult(45) + shieldUnit*mult(48)*((base[24]||0)+(increments[24]||0));
    const wardRatio = rawRatio(2, increments[2]||0, ward)*mult(46);
    const mitigation = 1+settings.playerWard/100*(wardRatio-1);
    const survival = Math.log(pool/initialPool*mitigation) - (increments[resist]||0)*Math.log(.99);
    const log = {damage, survival, balanced:(damage+survival)/2};
    return {log,damage:Math.exp(damage),survival:Math.exp(survival),balanced:Math.exp(log.balanced),sustain,
      rawDamage:Math.exp(rawDamage),focus:mult(47),wardRatio,resistance:.99**(increments[resist]||0),
      manaPool:mult(48),manaDemand:casting*costRatio,
      reserve:manaReserve(manaInfo,sustain,casting*costRatio,mult(48),settings.extraConduit),
      hp:mult(45), shield:mult(48)*((base[24]||0)+(increments[24]||0))/100,
      mitigation:mitigation/.99**(increments[resist]||0), heal:mult(45)};
  };
}

export function mobGain(base, target) {
  if (base?.level==null || target?.level==null || base.capped || target.capped) return null;
  return target.level-base.level;
}

// Round only for display. Cross multiplication preserves sub-MD differences
// even when a purchase costs more than Number.MAX_SAFE_INTEGER.
export function costPerLevel(spend,gain) {
  return gain>0 && spend>0n ? (spend+BigInt(Math.floor(gain/2)))/BigInt(gain) : null;
}
export function compareEfficiency(a,b) {
  const difference=a.spend*BigInt(b.gain)-b.spend*BigInt(a.gain);
  if(difference!==0n)return difference<0n?-1:1;
  return a.spend===b.spend ? a.id-b.id : a.spend<b.spend ? -1 : 1;
}

// One full increment is always comparable, even without a market price.
export function rankOptions(options, evaluate, goal, budget, model=null) {
  const rows = options.map(option => {
    const count = option.size??1;
    const spend = canBuy(option) ? cost(option,count) : null;
    const result = evaluate({[option.id]:count});
    const mob = model?.project(result);
    const gain = mobGain(model?.purchaseBaseline??model?.baseline,mob);
    const size=defaultSize(option);
    const defaultGain=model && size && size!==count
      ? mobGain(model.purchaseBaseline??model.baseline,model.project(evaluate({[option.id]:size}))) : null;
    const value = model ? gain??0 : spend ? (result.log[goal]??0)/Number(spend) : 0;
    const perLevel = costPerLevel(spend,gain);
    return {...option,count,spend,result,mob,gain,defaultGain,value,perLevel,overBudget:budget!=null && spend!=null && spend>budget};
  }).sort((a,b) => {
    if(!model)return b.value-a.value || a.id-b.id;
    // Match the plan's first purchase, including exact rate ties. Leave
    // unpriced and zero-gain options visible after the ranked purchases.
    if(model.purchaseGoal==='recommended') {
      if(a.perLevel!=null && b.perLevel!=null)return compareEfficiency(a,b);
      if(a.perLevel!=null || b.perLevel!=null)return a.perLevel==null?1:-1;
    }
    return compareGain(a,b);
  });
  return rows.map((r,i) => ({...r,rank:i+1}));
}

// Compare one full purchase from the same build. A capped result gives a
// lower bound on strength. Unknown costs lose price ties to known ones.
export function compareGain(a,b) {
  const level = r => r.mob?.level ?? -Infinity;
  return level(b)-level(a) || Number(a.spend==null)-Number(b.spend==null) ||
    (a.spend!=null && b.spend!=null ? Number(a.spend-b.spend) : 0) || a.id-b.id;
}

// Greedy marginal allocation in small batches. Re-price every step, including
// entirely indivisible purchases such as one expensive spell rank.
export function allocate(options, evaluate, goal, budget, batches=400) {
  let remaining=budget, result=evaluate({});
  let counts = {};
  const steps = Number.isSafeInteger(batches) && batches>0 ? Math.min(batches,1000) : 400;
  const batch = budget/BigInt(steps);
  // Buy complete increments from the current level, even if it is off a
  // bundle boundary. Only the chosen option needs repricing after each step.
  const nextCost = o => {
    const prior=counts[o.id]||0;
    return prior+o.size<=maxSize(o) ? cost(o,prior+o.size)-cost(o,prior) : null;
  };
  const candidates = options.filter(canBuy).map(o=>{
    const candidate={...o,size:o.size??1};
    candidate.nextCost=nextCost(candidate);
    return candidate;
  });
  // Limit pathological searches if mana penalties repeatedly shrink batches.
  for (let pass=0; remaining>0n && pass<steps*4+candidates.length; pass++) {
    let best, highest=0;
    for (const o of candidates) {
      const price = o.nextCost;
      if (price===null || price>remaining) continue;
      const change = evaluate({...counts,[o.id]:(counts[o.id]||0)+o.size});
      const efficiency = (change.log[goal]-result.log[goal])/Number(price);
      if (efficiency > highest) { highest=efficiency; best=o; }
    }
    if (!best) break;
    const target = remaining < batch ? remaining : batch;
    const size=best.size, prior=counts[best.id]||0, paid=cost(best,prior);
    let bundles = best.nextCost*2n > target ? 1 : Math.floor((affordable(best,target+paid)-prior)/size);
    while (bundles>1 && evaluate({...counts,[best.id]:prior+bundles*size}).log[goal] <= result.log[goal]) {
      bundles=Math.floor(bundles/2);
    }
    counts[best.id]=prior+bundles*size;
    remaining -= bundles===1 ? best.nextCost : cost(best,counts[best.id])-paid;
    best.nextCost=nextCost(best);
    result = evaluate(counts);
  }
  // A cheap first step could have crowded out a better indivisible rank.
  for (const option of options) {
    const count = affordableIncrement(option,budget);
    if (!count) continue;
    const alternative = {[option.id]:count};
    const score = evaluate(alternative);
    if (score.log[goal] > result.log[goal]) {
      counts=alternative;
      remaining=budget-cost(option,count);
      result=score;
    }
  }
  const lines = options.filter(o => counts[o.id]).map(o=>({
    ...o,count:counts[o.id],spend:cost(o,counts[o.id])
  })).sort((a,b) => Number(b.spend-a.spend));
  return {counts,lines,remaining,result,spend:budget-remaining};
}

// Normalized turn model calibrated to the player's observed encounter.
// Player casts first. Healing is expressed as a share of the new pool.
export function battle(settings, factors, combat) {
  let health = 100, enemy = 100;
  const history = [{health,enemy}];
  for (let round=1;round<=1000;round++) {
    enemy = Math.max(0,100 - round*100*factors.damage/settings.rounds);
    if (enemy<1e-10) enemy=0;
    if (enemy>0) {
      const hit = settings.hit * enemyHitMultiplier(combat,round)/factors.survival;
      health = Math.max(0,health-hit);
      if (health>0) health = Math.min(100,health+settings.regen);
    }
    history.push({health, enemy});
    if (health<=0 || enemy<=0) break;
  }
  return {history, rounds:history.length-1,health,enemy,outcome:enemy<=0?'Win':health<=0?'Loss':'Turn limit'};
}
