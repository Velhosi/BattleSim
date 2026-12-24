import {units} from './data.js';

const paths = {
  chart:'M3 20h18 M5 16v-3m6 3v-6m6 6V8M3 9l6-5 5 2 6-4m-4 0h4v4',
  swords:'M3 3l4 1 13 15-1 1L4 7z M14 20l6-6m-3 3 4 4M21 3l-4 1-4 5m2 2 5-4zM9 13l-5 6 1 1 6-5M4 14l6 6m-3-3-4 4',
  market:'M3 9h18L18 3H6zM3 9v1a3 3 0 006 0V9m0 1a3 3 0 006 0V9m0 1a3 3 0 006 0V9M5 13v8h14v-8m-9 8v-5h4v5',
  guide:'M12 6Q8 3 2 5v15q6-2 10 1 4-3 10-1V5q-6-2-10 1v15',
  search:'M18 10a7.5 7.5 0 11-15 0 7.5 7.5 0 0115 0zm-2 6 5 5',
  user:'M16 7a4 4 0 11-8 0 4 4 0 018 0M3 21a9 7 0 0118 0',
  refresh:'M20 10A8 8 0 006 6L3 9m0-6v6h6M4 14a8 8 0 0014 4l3-3m0 6v-6h-6',
  leaf:'M20 3C16 6 10 2 5 9a7 7 0 009 10c6-3 6-11 6-16ZM3 21l11-10',
  star:'M12 2l3 6.4 7 1-5 5 1.2 7L12 18l-6.2 3.4 1.2-7-5-5 7-1z',
  pin:'M20 10c0 6-8 12-8 12S4 16 4 10a8 8 0 0116 0M15 10a3 3 0 11-6 0 3 3 0 016 0',
  down:'M6 9l6 6 6-6', arrow:'M5 12h14m-5-5 5 5-5 5', right:'M9 6l6 6-6 6', sort:'M12 4v16m-6-6 6 6 6-6',
  close:'M6 6l12 12M18 6 6 18',
  sliders:'M3 7h3m5 0h10M3 17h10m5 0h3M11 7a2.5 2.5 0 11-5 0 2.5 2.5 0 015 0M18 17a2.5 2.5 0 11-5 0 2.5 2.5 0 015 0',
  balance:'M12 3v17M7 21h10M3 6l9-1 9 1M6 6l-4 9h8zM18 6l-4 9h8zM2 15q4 5 8 0m4 0q4 5 8 0',
  potion:'M9 2h6m-5 0v7l-6 9q-2 4 3 4h10q5 0 3-4l-6-9V2M7 14q3-2 5 0t5 0',
  magic:'M11 3C12 11 13 12 20 13 13 14 12 15 11 22 10 15 9 14 2 13 9 12 10 11 11 3ZM19 2v6m-3-3h6',
  info:'M22 12a10 10 0 11-20 0 10 10 0 0120 0M12 11v5m0-9v.4',
  shield:'M12 2l8 3v6q0 7-8 11-8-4-8-11V5z',
  target:'M21 12a9 9 0 11-9-9M17 12a5 5 0 11-5-5m0 5 9-9m-4 0v4h4',
  adjust:'M4 21l4-1L21 7l-4-4L4 16zM14 6l4 4',
  clock:'M22 12a10 10 0 11-20 0 10 10 0 0120 0M12 6v6l4 2',
  drop:'M12 2Q5 11 5 15a7 7 0 0014 0Q19 11 12 2Z',
  fire:'M12 2q6 5 4 10l3-4q6 14-7 14Q0 21 6 9q1 4 3 4 4-5 3-11Z'
};
export function icon(name, size=18) {
  return `<svg aria-hidden="true" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"><path d="${paths[name]}"/></svg>`;
}
export const esc = s => String(s).replace(/[<>&"']/g,c=>'&#'+c.charCodeAt(0)+';');
export const fmt = n => n.toLocaleString('en-US',{maximumFractionDigits:2});
export const cap = s => s.charAt(0).toUpperCase()+s.slice(1);
export const compact = (number,digits=2) => {
  const num = Number(number);
  if (Math.abs(num)<1000) return fmt(num);
  let i = Math.floor(Math.log10(Math.abs(num))/3);
  if (Number((Math.abs(num)/1000**i).toFixed(digits))>=1000) i++;
  if (i>=units.length) return num.toExponential(2);
  return Number((num/1000**i).toFixed(digits))+units[i];
};
export function pct(ratio) {
  const p = (ratio-1)*100;
  if (!Number.isFinite(p)) return '>10³⁰⁸%';
  if (p===0) return '0%';
  const val = Math.abs(p);
  return (p>0?'+':'−')+(val<.01 ? val.toPrecision(2) : val>=1e4 ? compact(val) : val.toFixed(2))+'%';
}
export const md = n => `<span title="${fmt(n)} MD">${compact(n)} MD</span>`;
export const choice = (key, label, selected) => `<option value="${esc(key)}" ${key===selected?'selected':''}>${esc(label)}</option>`;
export const groupNames = {all:'All',dust:'Mana Dust',shard:'Shards',tome:'Tomes'};
