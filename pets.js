import {combatPets} from './data.js?v=2';

// The public API lists owned pets by species, independent of custom names.
// Keep each species at its actual level. Gathering and utility slots stay put.
export function optimizePets(player,model) {
  if(!player?.pets?.length)return {reason:'Load a player with combat pets to compare their available teams.'};
  if(!model?.petBuild)return {reason:model?'Use the automatic profile simulation to compare pets.':'A mob estimate is needed to compare pets.'};
  const owned=player.pets.map(pet=>({...pet,...combatPets.find(p=>p.id===pet.id)}));
  const active=owned.filter(p=>p.active);
  const slots=Math.min(3,owned.length);
  const baseline=model.recommended(model.before);
  const vacant={...player.combat};
  for(const {key} of combatPets)vacant[key]=0;
  const teams=[];
  function compare(team) {
    const combat={...vacant};
    for(const p of team)combat[p.key]=p.level;
    const added=team.filter(p=>!p.active),removed=active.filter(p=>!team.includes(p));
    const build=added.length?model.petBuild(combat):model.before;
    const mob=added.length?model.recommended(build):baseline;
    const petKey='pets-'+team.map(p=>p.id).join('-');
    return {petKey,team,added,removed,build,mob};
  }
  function choose(team,start) {
    if(team.length===slots) {
      teams.push(compare(team));
      return;
    }
    for(let i=start;i<=owned.length-(slots-team.length);i++)choose([...team,owned[i]],i+1);
  }
  choose([],0);
  // With empty slots, compare filling them against the actual starting team.
  if(active.length<slots)teams.push(compare(active));
  teams.sort((a,b)=>(b.mob.level??0)-(a.mob.level??0) || a.added.length-b.added.length);
  const best=teams[0];
  if(best.mob.level==null)return {reason:'No tested team qualifies for a recommendation in the modeled range.'};
  const alternatives=teams.filter(t=>t.added.length && t.mob.level!=null);
  const check=model.test(best.mob.level,best.build);
  return {baseline,active,best,alternatives,tested:teams.length,check};
}
