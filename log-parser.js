import {units} from './data.js';

// Use the game's suffix order. Parsing the exponent in one step avoids
// extra rounding when a decimal coefficient is multiplied by a large unit.
const amount = String.raw`([+-]?(?:\d{1,3}(?:,\d{3})+|\d+)(?:\.\d+)?(?:e[+-]?\d+|\s*(?:${units.slice(1).join('|')}))?)(?![\w,]|\.\d)`;
const value = token => {
  const clean = token.replace(/[,\s]/g,'').toLowerCase();
  const index = units.findIndex(u => u && clean.endsWith(u.toLowerCase()));
  return index > 0 ? Number(clean.slice(0,-units[index].length)+'e'+3*index) : Number(clean);
};

/** Read one copied, completed Manarion fight. Enemy HP already includes Curse. */
export function parseBattleLog(text) {
  const log = String(text ?? '').replace(/[−–]/g,'-').replace(/\s+/g,' ').trim();
  const wins = log.match(/\byou won\b/gi);
  if (wins?.length !== 1 || /\byou lost\b/i.test(log)) {
    throw new Error('Paste one winning fight, including the “You won” line.');
  }
  if (/\b[1-9]\d* attacks? nullified\b/i.test(log)) {
    throw new Error('Choose a victory without nullified attacks.');
  }
  const beforeWin = log.slice(0, log.search(/\byou won\b/i));
  const find = (pattern, label, text=log) => {
    const match = text.match(new RegExp(pattern, 'i'));
    if (!match) throw new Error('Check '+label+' in the pasted battle screen.');
    const values = match.slice(1).map(value);
    if (!values.every(Number.isFinite)) throw new Error('Invalid number for '+label+'.');
    return values;
  };
  const read = (prefix, label, suffix='') => find(prefix+'\\s*'+amount+suffix, label)[0];
  const optional = (label, suffix='') => {
    const prefix = '\\b'+label+'\\s*:';
    return new RegExp(prefix,'i').test(log) ? read(prefix,label,suffix) : null;
  };
  const [level] = find('#\\s*'+amount,'enemy number',beforeWin);
  const [left,hp] = find('\\bHP\\s*:\\s*'+amount+'\\s*/\\s*'+amount,'your HP',beforeWin);
  const [remaining,enemyHP] = find('(?:^|\\s)'+amount+'\\s*/\\s*'+amount+'\\s*$', 'enemy HP',beforeWin);
  const shield = read('Mana Shield Size\\s*:', 'Mana Shield size');
  const hits = read('Enemy attacked you','enemy attacks','\\s*times?\\b');
  const avgHit = read('Average Damage Per Attack\\s*:', 'average damage per attack');
  const heal = read('You regenerated','regenerated health','\\s*health\\b');
  const ward = read('\\bEnemy\\s*:?\\s*Ward Strength\\s*:', 'enemy ward', '\\s*%');
  const spells = read('\\bCasting','spells cast','\\s*spells?\\b');
  const avgSpell = read('Average Damage Per Spell\\s*:', 'average damage per spell');
  const overflow = optional('Overflow Bonus Damage','\\s*%');
  const manaRegen = optional('Mana Regen Rate');
  const kills = optional('Kills'), deaths = optional('Deaths');

  if (!Number.isSafeInteger(level) || level < 1) throw new Error('Check the enemy number.');
  if (!Number.isSafeInteger(hits) || hits < 1) throw new Error('Choose a fight with at least one enemy attack.');
  if (remaining > 0 || enemyHP <= 0) throw new Error('Enemy HP must reach zero or below in a winning fight.');
  if (hp <= 0 || left <= 0 || shield < 0 || heal < 0) throw new Error('Check player HP, shield and healing.');
  if (ward < 0 || ward > 100 || overflow < 0) throw new Error('Check the ward and Overflow percentages.');
  if (spells <= 0 || avgSpell <= 0 || avgHit <= 0) throw new Error('Choose a fight with positive spell and enemy damage.');
  if ([kills,deaths].some(n => n !== null && (!Number.isSafeInteger(n) || n < 0))) {
    throw new Error('Check the kill and death counters.');
  }
  return {level,hp,shield,left,enemyHP,overkill:Math.abs(remaining),hits,avgHit,heal,ward,
    spells,avgSpell,overflow,...(manaRegen>0?{manaRegen}:{}),wins:kills,deaths};
}
