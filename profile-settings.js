import {scenarioFor} from './model.js?v=7';
import {settingsDefaults} from './combat.js?v=10';

// Preserve purchase sizes, personal preferences and explicit readings. An
// old replay or a hypothetical upgrade must not replace a new API build.
export function loadProfileSettings(player,saved={},defaults={}) {
  const base=scenarioFor(player);
  const settings={...base,step:settingsDefaults.step,...saved?.settings,
    element:base.element,enemy:base.enemy,testCurse:player.combat?.curse,extraConduit:0};
  // Legacy profiles always included spread:1, even when no ranges had
  // been entered. A saved pair (including zeros) is an explicit override.
  if(settings.spread===settingsDefaults.spread && settings.incomingSpread==null)delete settings.spread;
  // Discard spending preferences from profiles saved by the old planner.
  delete settings.reserveHours;
  delete settings.budget;
  const calibration=saved?.calibration;
  if(!saved?.automatic) {
    // Earlier versions copied observed report values and local benchmark
    // readings into settings. Recompute these from fresh totals instead.
    const hi=calibration?.fights?.[1];
    if(settings.overflow===hi?.overflow)settings.overflow=0;
    for(const k of ['manaRegen','shieldSize']) {
      if(settings[k]===defaults[k] || settings[k]===hi?.[k])delete settings[k];
    }
  }
  return {settings,calibration};
}

export function compatibleReports(player,settings,cal) {
  return !!cal && player.Zone===cal.zone && settings.element===cal.element && settings.enemy===cal.enemy;
}

export function reportSettings(settings,cal) {
  const hi=cal.fights[1];
  return {...settings,enemyWard:hi.ward,playerWard:cal.playerWard??settings.playerWard,
    overflow:hi.overflow??settings.overflow,manaRegen:hi.manaRegen??settings.manaRegen,
    manaRatio:hi.manaRegen?0:settings.manaRatio};
}
