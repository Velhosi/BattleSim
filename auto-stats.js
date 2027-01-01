// Reconstruct the two battle readings from profile totals. Keep explicit
// player readings separate from values calculated on each profile load.
const positive = n => Number.isFinite(n) && n>0;

export function autoReadings(player, settings={}) {
  const b=player.TotalBoosts, level=player.Level;
  const manaBoost=b[48]??1;
  const rank=b[24]??player.BaseBoosts?.[24]??0;
  // Across the matched logs the unboosted rate includes one base mana
  // per second in addition to the Spirit term. Boost scales both parts.
  let manaRegen=settings.manaRegen;
  if(!positive(manaRegen)){
    const rate=(1+b[6]/Math.sqrt(800*level))*manaBoost;
    manaRegen=positive(rate)?rate:null;
  }
  // Both measured shields round to max mana × level × rank / 100.
  // A missing shield rank on the API means the spell is untrained.
  let shieldSize=settings.shieldSize;
  if(!positive(shieldSize)){
    const shield=b[7]*manaBoost*level*rank/100;
    shieldSize=rank===0?0:positive(shield)?shield:null;
  }
  return {manaRegen,shieldSize};
}
