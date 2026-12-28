import {marketSnapshot,readPlayer} from './data.js?v=2';

// GitHub Pages shares the public, read-only relay used by the Farmsheet.
// These are the only two requests. Personal settings stay in the browser.
const relay='https://emilia-manarion-api.emilia-manarion-api.workers.dev';

export function playerPath(name) {
  const value=name.trim();
  if(!/^[\p{L}\p{N} _'-]{1,40}$/u.test(value))throw Error('Enter a valid player name or ID.');
  return 'players/'+encodeURIComponent(value);
}

export async function lookup(path,hosted,request=fetch) {
  const market=path==='market';
  if(!market && (!path.startsWith('players/') || playerPath(decodeURIComponent(path.slice(8)))!==path))
    throw Error('Invalid lookup.');
  const response=await request((hosted?relay+'/':'./api/')+path,{
    cache:'no-store',credentials:'omit',referrerPolicy:'no-referrer',redirect:'error',
    headers:{Accept:'application/json'},signal:AbortSignal.timeout(16000)
  });
  if(!response.ok) {
    if(response.status===429)throw Error('Manarion is busy. Try again in a minute.');
    if(!market && [400,404].includes(response.status))throw Error('Player not found. Check the name or ID.');
    throw Error(market?'Could not refresh market prices.':'Could not load this player. Check the name and try again.');
  }
  const json=await response.json();
  if(!hosted)return json;
  const at=Date.now();
  if(!market)return {at,data:readPlayer(json)};
  const {prices,quotes}=marketSnapshot(json);
  return {at,data:prices,quotes};
}
