// The public profile lacks both readings. These are fits to the two supplied
// builds, not confirmed game rules. Use current totals on every profile load
// and keep the result separate from the player's saved manual settings.
const positive = n => Number.isFinite(n) && n>0;

export function autoReadings(player, settings={}) {
  const b=player.TotalBoosts, level=player.Level;
  const manaBoost=b[48]??1;
  const rank=b[24]??player.BaseBoosts?.[24]??0;
  // Spirit × Mana Boost / sqrt(level) is proportional to measured regen
  // with squared divisors of 797.6 and 800.04 on the benchmark profiles.
  // Use one rounded divisor across all players. No pet healing is included.
  let manaRegen=settings.manaRegen;
  if(!positive(manaRegen)){
    const rate=b[6]*manaBoost/Math.sqrt(800*level);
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
