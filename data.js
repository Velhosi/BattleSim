// The public API uses numeric item and boost keys, with zero base ranks often omitted.
export const elements = ['fire', 'water', 'nature'];
export const items = {
  2: ['Elemental Shard', 7], 13: ['Tome of Fire', 4], 14: ['Tome of Water', 3],
  15: ['Tome of Nature', 2], 16: ['Tome of Mana Shield', 5],
  40: ['Sageroot', 2], 41: ['Bloomwell', 3]
};
export const zones = {
  maelstroms_eye: ["Maelstrom’s Eye", 'water'],
  blazing_core: ['Blazing Core', 'fire'],
  worldshapers_domain: ["Worldshaper’s Domain", 'nature'],
  radiant_grove: ['Radiant Grove', 'mixed'],
  smoldering_marsh: ['Smoldering Marsh', 'mixed']
};
export const samplePrices = {2:23964,13:13315500000,14:15713562810,15:14359170578,16:8187707205627,40:171449,41:170537};
export const sample = {
  Name: 'Demo mage', Level: 131444, MagicType:'nature', Zone:'maelstroms_eye', Enemy:716900,
  combat:{curse:13,poison:13,haste:0,ward:12,regen:0,raging:2,reckless:5,renewing:1,enrage:201,
    aries:true,sagittarius:true,libra:true,stars:101,elements:['nature'],staff:'nature'},
  BaseBoosts:{1:195000,2:200000,23:258,24:713,40:9700000,41:11700000,42:9700000,43:9700000,
    44:11700000,45:11000000,46:11000000,47:9700000,48:9500000,49:9600000,50:11700000,84:140,152:750},
  TotalBoosts:{4:71852172836,7:14666547510,8:20611645899,9:21601503242,40:622741,41:1052053.77099,42:622741.05,
    43:622741.5,44:1052053.77099,45:706201,46:706201,47:622741,48:609901,49:616321,50:1052053.77099,51:4.704,108:259,110:1250}
};

const shardIds = Array.from({length:11},(_,i)=>40+i);

// The API indexes combat species by IDs 1–10. Leave custom names out of the cache.
export const combatPets = [
  ['Resurrect','resurrect'], ['Resistance','resistancePet'],
  ['Immunity','immunity'], ['Damage','damagePet'], ['Curse','curse'],
  ['Poison','poison'], ['Focus','focusPet'], ['Ward','ward'],
  ['Haste','haste'], ['Regeneration','regen']
].map(([name,key],i)=>({id:i+1,name,key}));
const optionalLevels=['renewing',...combatPets.map(p=>p.key).filter(k=>k!=='curse' && k!=='poison')];
const validLevel=n=>Number.isInteger(n) && n>=0 && n<=500;

function petRoster(json,combat) {
  // Missing pet data in old profiles cannot tell us which inactive pets
  // the player owns. Only include explicitly reported, leveled pets.
  let source=json.pets;
  if (json.Pets) {
    if (Array.isArray(json.Pets)) return;
    source=combatPets.flatMap(({id})=>{
      const p=json.Pets[id];
      if (!p || !validLevel(p.Level) || !p.Level || typeof p.Active!=='boolean') return [];
      return [{id,level:p.Level,active:p.Active}];
    });
  }
  if (!Array.isArray(source) || !source.length || source.length>combatPets.length) return;
  const pets=[];
  for (const {id,key} of combatPets) {
    const pet=source.find(p=>p?.id===id);
    if ((pet?.active?pet.level:0)!==(combat[key]??0)) return;
    if (!pet) continue;
    const {level,active}=pet;
    if (!validLevel(level) || !level || typeof active!=='boolean') return;
    pets.push({id,level,active});
  }
  // Drop ambiguous rosters (duplicate IDs, unknown species or too many
  // active pets) without disabling the rest of the planner.
  if (pets.length===source.length && pets.filter(p=>p.active).length<=3) return pets;
}

function battleEquipment(equipment) {
  const equipped=[];
  for (const [key,item] of Object.entries(equipment)) {
    if (!item || item.IsEquipped===false) continue;
    const slot = item.Slot ?? (Array.isArray(equipment) ? Number(key)+1 : Number(key));
    if (Number.isInteger(slot) && slot>=1 && slot<=8) equipped.push({slot,item});
  }
  return equipped;
}

function staffElement(item) {
  const name=String(item?.Name||'').match(/\bStaff of (Fire|Water|Nature)\b/i);
  if (name) return name[1].toLowerCase();
  // Named staffs carry the matching mastery. Do not infer from the selected
  // spell, since the player can carry a mismatched staff.
  const mastery=elements.filter((_,i)=>item?.Boosts?.[10+i]>0);
  return mastery.length===1 ? mastery[0] : '';
}

export function enrageLimit(pieces,nodes) {
  return 200+5*pieces+nodes;
}

function combatData(json, equipment, invalid) {
  let source=json.combat;
  if (json.Pets || json.Constellation || json.Equipment || json.StarsUnlocked!=null) {
    // Prefix IDs take precedence. Older saved profiles only supplied names.
    const count=(id,name)=>equipment.filter(({item})=>item.Prefix!=null
      ? item.Prefix===id : String(item.Name).startsWith(name+' ')).length;
    const chart=json.Constellation||{};
    const relentlessPieces=count(4,'Relentless'), relentlessNodes=chart[15]??0;
    source={
      curse:0,poison:0,raging:count(3,'Raging'),reckless:count(1,'Reckless'),
      relentlessPieces,relentlessNodes,enrage:enrageLimit(relentlessPieces,relentlessNodes),
      aries:!!chart[34],libra:!!chart[40],sagittarius:!!chart[42]
    };
    // Older profiles explicitly recorded zero for inactive Ward, Haste
    // and Regeneration. Preserve this distinction from a missing species.
    for (const {id,key} of combatPets) {
      const pet=json.Pets?.[id];
      if (pet?.Active===true) {
        if (!validLevel(pet.Level)) invalid();
        source[key]=pet.Level;
      } else if (pet && id>=8) source[key]=0;
    }
    if (equipment.some(({item})=>item.Prefix!=null)) source.renewing=count(5,'Renewing');
    if (json.StarsUnlocked!=null) source.stars=json.StarsUnlocked;
    if (json.StarsUnlocked!=null || elements.some((_,i)=>chart[1+i]!=null)) {
      source.elements=elements.filter((_,i)=>chart[1+i]>0);
    }
    const staff=staffElement(equipment.find(piece=>piece.slot===1)?.item);
    if (staff) source.staff=staff;
  }
  if (!source) return;
  const {curse,poison,raging,reckless,enrage,aries,libra,sagittarius}=source;
  if (![curse,poison,raging,reckless,enrage].every(validLevel)) invalid();
  const combat={curse,poison,raging,reckless,enrage,aries:!!aries,libra:!!libra,sagittarius:!!sagittarius};
  // Older saved profiles have only the total. Don't guess how it was split.
  const {relentlessPieces,relentlessNodes}=source;
  if(relentlessPieces!=null || relentlessNodes!=null) {
    if(!validLevel(relentlessPieces) || relentlessPieces>8 || !validLevel(relentlessNodes) ||
       enrage!==enrageLimit(relentlessPieces,relentlessNodes)) invalid();
    Object.assign(combat,{relentlessPieces,relentlessNodes});
  }
  for (const key of optionalLevels) {
    if (source[key]==null) continue;
    if (!validLevel(source[key])) invalid();
    combat[key]=source[key];
  }
  if (source.stars!=null) {
    if (!Number.isSafeInteger(source.stars) || source.stars<0) invalid();
    combat.stars=source.stars;
  }
  if (Array.isArray(source.elements)) combat.elements=elements.filter(name=>source.elements.includes(name));
  if (elements.includes(source.staff)) combat.staff=source.staff;
  return combat;
}

// An item must have one common roll to be eligible for reallocating its lines.
// Keep the rest of the player usable if a new item format cannot be verified.
function equipmentLines(equipment) {
  const pieces=[];
  for (const {slot,item} of equipment) {
    const ids=shardIds.filter(id=>Object.hasOwn(item.Boosts||{},id));
    if (!ids.length) continue;
    const raw=item.Boosts[ids[0]], infusions=item.Infusions ?? 0;
    if (!Number.isSafeInteger(raw) || !Number.isSafeInteger(infusions) || infusions<0 ||
        ids.some(id=>item.Boosts[id]!==raw)) return null;
    // Each infusion adds 5%. Imbued counts as one more infusion. Floor per item.
    const roll=Math.floor(raw*(20+infusions+(item.Prefix===10?1:0))/20);
    pieces.push({slot,ids,roll});
  }
  return pieces;
}

function gearData(player,pieces,spire,pinnacle) {
  if (!Array.isArray(pieces) || !pieces.length || pieces.length>8 ||
      !Number.isSafeInteger(spire) || spire<0 || typeof pinnacle!=='boolean') return;
  const slots=new Set(), clean=[], stats=shardIds.map(id=>({id,roll:0,count:0}));
  for (const piece of pieces) {
    const {slot,ids,roll}=piece || {};
    if (!Number.isInteger(slot) || slot<1 || slot>8 || slots.has(slot) ||
        !Number.isSafeInteger(roll) || roll<=0 || !Array.isArray(ids) || !ids.length ||
        ids.length>3 || new Set(ids).size!==ids.length || !ids.every(id=>shardIds.includes(id))) return;
    slots.add(slot);
    clean.push({slot,ids:[...ids].sort((a,b)=>a-b),roll});
    for (const id of ids) {
      stats[id-40].count++;
      stats[id-40].roll+=roll;
    }
  }
  // Infer the common pre-Pinnacle research slope from the largest trained stat.
  // Crit's intrinsic bonuses sit inside Pinnacle, but outside research.
  let slope,largest=0;
  for (const line of stats) {
    const {id,count,roll}=line;
    line.factor=1+(pinnacle ? .00005*spire*count : 0);
    line.flat=(id===42?.05:id===43?.5:0)+roll*.0002*(1+spire/100);
    line.rank=player.BaseBoosts[id]||0;
    line.total=player.TotalBoosts[id];
    if (line.total==null && (count || line.rank)) return;
    if (line.rank>largest) {
      largest=line.rank;
      slope=((line.total-1)/line.factor-line.flat)/line.rank;
    }
  }
  if (!(slope>0)) return;
  const steps={};
  for (const {id,factor,flat,rank,total} of stats) {
    const expected=1+(rank*slope+flat)*factor;
    if (total!=null && Math.abs(total-expected)>Math.max(1e-8,expected*1e-8)) return;
    steps[id]=slope*factor;
  }
  return {spire,pinnacle,pieces:clean.sort((a,b)=>a.slot-b.slot),steps};
}

// Keep the demo layout specific to this build. Copies with replacement boost
// totals should supply their own pieces instead of inheriting the old steps.
const demoRolls=[1575618,1595171,1562025,1555129,1567272,1610095,1552116,1647360];
const demoPieces=demoRolls.map((v,i)=>({slot:i+1,ids:[41,44,50],roll:Math.floor(v*27/10)}));
Object.defineProperty(sample,'gear',{value:gearData(sample,demoPieces,sample.BaseBoosts[152],true)});

export function marketSnapshot(json) {
  const prices = {}, quotes = {};
  const valid = n => Number.isSafeInteger(n) && n>0 ? n : null;
  for (const key of Object.keys(items)) {
    const buy = valid(json?.Buy?.[key]), sell = valid(json?.Sell?.[key]);
    if (buy===null && sell===null) continue;
    prices[key] = buy && sell ? (buy+sell)/2 : buy??sell;
    quotes[key] = {buy,sell};
  }
  if (!Object.keys(prices).length) throw new Error('No usable buy or sell prices in this market response.');
  return {prices,quotes};
}

export function readMarket(json) {
  return marketSnapshot(json).prices;
}

export function readPlayer(json) {
  const {Name, Level, Zone, Enemy, MagicType, ActionType, BaseBoosts, TotalBoosts} = json ?? {};
  const invalid = () => { throw new Error('Expected a Manarion player with a name, level, BaseBoosts and TotalBoosts.'); };
  if (typeof Name !== 'string' || !Name.trim() || Name.length > 80 ||
      !Number.isSafeInteger(Level) || Level < 1 || !BaseBoosts || !TotalBoosts ||
      typeof BaseBoosts !== 'object' || Array.isArray(BaseBoosts) ||
      !Number.isFinite(TotalBoosts[8]) || !Number.isFinite(TotalBoosts[9])) invalid();
  const clean = {Name, Level, Enemy: Number.isSafeInteger(Enemy) ? Enemy : 0,
    Zone: Object.hasOwn(zones, Zone) ? Zone : '', MagicType: elements.includes(MagicType) ? MagicType : '',
    ActionType: typeof ActionType === 'string' ? ActionType.slice(0,20) : '', BaseBoosts:{}, TotalBoosts:{}};
  if(Number.isSafeInteger(json.ID) && json.ID>0)clean.ID=json.ID;
  const equipment=battleEquipment(json.Equipment||{});
  const combat=combatData(json,equipment,invalid);
  if (combat) {
    clean.combat=combat;
    const pets=petRoster(json,combat);
    if (pets) clean.pets=pets;
  }
  // TotalBoosts already includes equipment. Keep these values in API units.
  for (const id of [1,2,3,4,5,6,7,8,9,10,11,12,21,22,23,24,...shardIds,51,80,81,82,83,84,85,108,110,152]) {
    const base = BaseBoosts[id] ?? 0, total = TotalBoosts[id];
    if (!Number.isSafeInteger(base) || base < 0 || base > 1e16 ||
        (total != null && (!Number.isFinite(total) || total < 0 || total > 1e40))) invalid();
    if (base) clean.BaseBoosts[id] = base;
    if (total != null) clean.TotalBoosts[id] = total;
  }
  // Recompute steps on both sides of the local relay. Never trust cached steps.
  const gear = json.Equipment
    ? gearData(clean,equipmentLines(equipment),clean.BaseBoosts[152]||0,!!json.Constellation?.[49])
    : gearData(clean,json.gear?.pieces,clean.BaseBoosts[152]??json.gear?.spire,json.gear?.pinnacle);
  if (gear) clean.gear=gear;
  return clean;
}

export const units = ['', 'K','M','B','T','Q','Qi','Sx','Sp','Oc','Nm','Dc'];
export function parseAmount(input) {
  const m = String(input).trim().match(/^(\d+|\d{1,3}(?:,\d{3})+)(?:\.(\d+))?\s*([a-z]*)$/i);
  if (!m || m[0].length > 60) return null;
  const index = units.findIndex(unit => unit.toLowerCase() === m[3].toLowerCase());
  const fraction = m[2] || '';
  if (index < 0 || fraction.length > index*3) return null;
  return BigInt(m[1].replaceAll(',','') + fraction.padEnd(index*3,'0'));
}
