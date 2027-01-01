import {lookup,playerPath} from './lookup.js?v=2';
import {items, sample, samplePrices, marketSnapshot, readPlayer, parseAmount} from './data.js?v=2';
import {scenarioFor, weakElement, upgrades, rankOptions, evaluator, maxSize, manaState} from './model.js?v=7';
import {capture, combatKeys, makeProjection} from './combat.js?v=10';
import {parseBattleLog} from './log-parser.js';
import {fightPage, reportDialog} from './fight-view.js?v=22';
import {profileModel} from './profile-model.js?v=22';
import {compatibleReports,loadProfileSettings,reportSettings} from './profile-settings.js?v=2';
import {profileEncounter} from './estimate-view.js?v=20';
import {openingOnly} from './enemy-curve.js?v=16';
import {forInvestments, nextUpgrades, nextShardUpgrades} from './forecast.js?v=7';
import {optimizePinnacle} from './pinnacle.js?v=2';
import {optimizePets} from './pets.js?v=2';
import {icon, esc, fmt} from './ui.js';
import * as view from './planner.js?v=22';

const $ = sel=>document.querySelector(sel);
const dialog=$('dialog');
const tabs={investments:'Investments',simulator:'Battle simulator',market:'Market prices'};
const hosted=location.hostname==='velhosi.github.io';
const s={
  liveLookup:hosted, inputs:{}, syncing:false, player:sample, source:'Demo', time:null, prices:samplePrices, marketSource:'Example',
  settings:scenarioFor(sample), filter:'all', sort:'rank',order:1,solo:null,
  calibrated:false, quotes:{}, overrides:{}, warning:''
};
// A new namespace excludes old profiles that mixed server presets and user edits.
const storagePrefix='battleSim:v2:'+new URL('.',location.href).pathname+':';
const get=key=>{try{return JSON.parse(localStorage.getItem(storagePrefix+key));}catch{return null;}};
function save(key,val) {
  try{localStorage.setItem(storagePrefix+key,JSON.stringify(val));}
  catch{toast('Browser storage unavailable. Changes apply to this session.');}
}
const playerFields=['conduit'];
// Retain previously entered tiers without saving default zeros for new profiles.
const storedFields=[...playerFields,'wisdom','resonance'];
const battleItems=Object.entries(items).filter(([id])=>id!=='40' && id!=='41');
const prefKey=p=>'profile:'+(p.ID?'id:'+p.ID:'name:'+p.Name.trim().toLowerCase());
function persist() {
  const key=prefKey(s.player),settings={...s.settings};
  // Simulator defaults are never treated as manually entered values.
  for(const field of storedFields)delete settings[field];
  save(key,{automatic:true,settings:{...settings,...s.inputs},calibration:s.calibration,
    calibrated:s.calibrated,zone:s.player.Zone,element:s.player.MagicType,enemy:s.player.Enemy});
  save('alias:'+s.player.Name.trim().toLowerCase(),key);
  if(s.player.ID)save('alias:'+s.player.ID,key);
}
function preset(player,source,time) {
  s.player=player; s.time=time; s.source=source;
  const saved=get(prefKey(player));
  s.inputs={};
  for(const key of storedFields)if(saved?.settings?.[key]!=null)s.inputs[key]=saved.settings[key];
  s.calibrated=saved?.calibrated && saved.enemy===player.Enemy && saved.zone===player.Zone;
  Object.assign(s,loadProfileSettings(player,saved));
  s.useReports=false;
  s.target=player.Enemy||null;
  s.solo=null;
  s.filter='all';s.sort='rank';s.order=1;
}
function applyReports(cal) {
  s.calibration=cal;
  s.useReports=true;
  s.target=null;
}
function sequenceStep(index,lowerCost=false,shards=false) {
  const run=(shards?s.shardSequence:s.sequence)?.steps[index];
  const step=lowerCost?run?.alternative:run;
  return step ? {...step,stepIndex:index,lowerCost,shards} : null;
}
const petSelection=key=>s.petPlan?.alternatives?.find(t=>t.petKey===key)??null;
function compute() {
  s.currentPrices={...s.prices,...s.overrides};
  const cal=s.useReports?s.calibration:null;
  s.model=null;s.combatWarning='';
  if(compatibleReports(s.player,s.settings,cal)) {
    try {
      const options=reportSettings(s.settings,cal);
      s.model=makeProjection(cal,options,s.player,manaState(s.player,options).change);
      s.evaluate=evaluator(s.player,options);
      s.combatWarning='Using saved battles for this comparison. Load player to return to live profile estimates.';
      if(s.player.combat && combatKeys.some(k=>k!=='curse' && s.player.combat[k]!==cal[k]))
        s.combatWarning+=' Combat effects differ from the loaded build.';
    }catch(err){s.combatWarning=err.message;}
  }
  if(!s.model) {
    s.useReports=false;
    s.model=profileModel(s.player,s.settings);
    s.evaluate=s.model?.evaluate??evaluator(s.player,s.settings);
  }
  s.model=forInvestments(s.model);
  const opts=upgrades(s.player,s.currentPrices,s.settings);
  if (s.settings.testCurse!=null && s.settings.testCurse!==s.player.combat?.curse)
    s.combatWarning+=' Testing Curse level '+s.settings.testCurse+' after upgrades.';
  s.currentFight=null;
  if(s.model){
    const m=s.model;
    if(s.player.Enemy>=m.minStrength&&s.player.Enemy<=m.maxStrength) s.currentFight=m.test(s.player.Enemy,m.before);
  }
  s.rows=rankOptions(opts,s.evaluate,'mob',null,s.model);
  if(!s.model && !['rank','spend'].includes(s.sort)){s.sort='rank';s.order=1;}
  const {sizes,wisdom,resonance,...combat}=s.settings;
  const key=JSON.stringify([s.player,cal,combat,Boolean(s.model)]);
  if(s.pinnacleKey!==key){
    s.pinnacle=optimizePinnacle(s.player,s.settings,s.model);
    s.petPlan=optimizePets(s.player,s.model);
    s.pinnacleKey=key;
  }
  const sequenceKey=JSON.stringify([key,sizes,s.currentPrices]);
  if(s.sequenceKey!==sequenceKey) {
    s.sequence=nextUpgrades(s.rows,s.evaluate,s.model);
    s.shardSequence=nextShardUpgrades(s.rows,s.evaluate,s.model);
    s.sequenceKey=sequenceKey;
  }
  if (s.solo) {
    s.solo=s.solo.petKey ? petSelection(s.solo.petKey) :
      s.solo.stepIndex!=null ? sequenceStep(s.solo.stepIndex,s.solo.lowerCost,s.solo.shards) :
      s.rows.find(r=>r.id===s.solo.id && r.count)??null;
  }
}
function profile() {
  $('#profile').innerHTML=s.source==='Demo'?'':view.playerStatus(s);
  for(const el of $('#player-form').elements)el.disabled=s.syncing;
  $('#fetch-player').textContent=s.syncing?'Loading…':s.liveLookup||s.source==='Demo'?'Load player':'Apply settings';
  if(s.source==='Demo'){
    $('#notice').textContent=s.warning;
    return;
  }
  const messages=[s.warning,s.combatWarning,view.marginWarning(s.currentFight),s.model?.projectionNote];
  if(s.model?.calibrated && s.model.customRanges)messages.push('Custom damage ranges are active. Choose Restore automatic ranges in Battle simulator to use the log estimates.');
  if(s.player.ActionType && s.player.ActionType!=='battle') messages.push('This profile is gathering. Load it again with battle gear equipped for better estimates.');
  if(!s.player.MagicType && !weakElement(s.player)) messages.push('Using the highest trained spell. Check the element in Battle simulator.');
  if(s.marketSource==='Example') messages.push('Using example prices. Update them under Market prices.');
  if(Object.keys(s.overrides).length && s.tab!=='market') messages.push('Using your custom market prices.');
  if(s.settings.extraConduit) messages.push('Testing '+fmt(s.settings.extraConduit)+' additional Conduit levels. The guild cost is excluded.');
  $('#notice').textContent=messages.filter(Boolean).join(' ');
}
function showSimulator() {
  const profileView=profileEncounter(s);
  const partial=!s.model && !s.calibrated && openingOnly(s.player.Zone,s.player.Enemy);
  const contents=s.model?fightPage(s):`<div class="layout">${partial?profileView:view.simulation(s)}${view.fightForm(s)}</div>`;
  $('#view').innerHTML=partial?contents:contents+profileView;
}
function render() {
  compute();
  const hash=location.hash.slice(1);
  s.tab=Object.hasOwn(tabs,hash)?hash:'investments';
  profile();
  $('nav').innerHTML=Object.entries(tabs).map(([key,title])=>`<a href="#${key}" ${key===s.tab?'aria-current="page"':''}>${title}</a>`).join('');
  if(s.source==='Demo' && s.tab!=='market'){
    $('#view').innerHTML=`<section class="panel py-10 text-center">
      <h2 class="justify-center">Load a player to ${s.tab==='simulator'?'simulate a battle':'compare upgrades'}</h2>
      <p class="mb-0">Enter a Manarion name or ID above. Mana Conduit is saved only in this browser and defaults to level 0 if left blank.</p>
    </section>`;
  } else if(s.tab==='investments') {
    $('#view').innerHTML=`${view.farmingSummary(s)}<div class="layout"><section class="panel ranking">${view.rankedTable(s)}</section>
      <aside><section class="panel recommendation">${view.recommendation(s)}</section>
      <section class="panel pinnacle">${view.pinnacleCard(s)}</section>
      <section class="panel pets">${view.petCard(s)}</section></aside></div>`;
  } else if(s.tab==='simulator') {
    showSimulator();
  } else $('#view').innerHTML=marketPage();
}
function go(tab) {
  if(dialog.open)dialog.close();
  if (location.hash==='#'+tab) render(); else location.hash=tab;
  window.scrollTo(0,0);
}
function modal(title,contents) {
  dialog.innerHTML=`<div class="between"><h2 id="dialogTitle">${title}</h2><button class="close" data-act="close" aria-label="Close">${icon('close',22)}</button></div>${contents}`;
  dialog.showModal();
  dialog.scrollTop=0;
}
let toastTimer;
function toast(message) {
  clearTimeout(toastTimer);
  $('#toast').textContent=message; $('#toast').hidden=false;
  toastTimer=setTimeout(()=>$('#toast').hidden=true,3800);
}

function overridePrice(input) {
  const text=input.trim();
  const half=/^[\d,]+\.5$/.test(text);
  const whole=parseAmount(half?text.slice(0,-2):text);
  if(whole==null || whole>BigInt(Number.MAX_SAFE_INTEGER)/(half ? 2n : 1n))return null;
  return Number(whole)+(half ? 0.5 : 0);
}
function marketRow(id,name) {
  const {buy,sell}=s.quotes[id]||{};
  const price=s.currentPrices[id], market=s.prices[id];
  const basis=buy && sell?'Average':buy?'Buy only':sell?'Sell only':market?'Example':'No quote';
  const detail=s.overrides[id] ? 'Custom'+(market?' · '+basis+' '+fmt(market):'') : basis;
  return `<div class="market-row">
    <label for="item-${id}">${name}</label>
    <span class="quote"><span>Buy </span>${buy?fmt(buy):'—'}</span>
    <span class="quote"><span>Sell </span>${sell?fmt(sell):'—'}</span>
    <div class="unit-price"><b>${price?fmt(price):'—'}</b><small>${detail}</small></div>
    <input id="item-${id}" name="${id}" value="${s.overrides[id]||''}" placeholder="Override" maxlength="32" aria-label="${name} override in MD">
  </div>`;
}
function marketPage() {
  const when=s.marketTime ? ' · '+new Date(s.marketTime).toLocaleString():'';
  return `<section class="panel market">
    <div class="between"><h2>Market prices</h2>${s.liveLookup?`<button class="btn" data-act="prices" ${s.syncing?'disabled':''}>${icon('refresh',16)}Refresh</button>`:''}</div>
    <p>${s.marketSource} quotes${when}. Upgrade costs use the average of buy and sell orders in MD per unit, or the only available quote. Overrides take priority.</p>
    <form id="price-form">
      <div class="market-row"><span>Item</span><span>Buy</span><span>Sell</span><span>Unit price</span><span>Override (MD)</span></div>
      ${battleItems.map(([id,[name]])=>marketRow(id,name)).join('')}
      <div role="alert" class="error"></div>
      <div class="actions"><button type="button" class="text-btn" data-act="clear">Clear overrides</button>${s.liveLookup?'':'<button type="button" class="btn" data-act="market-json">Import prices</button>'}<button class="btn primary">Save prices</button></div>
    </form>
  </section>`;
}

function loadDialog(market=false) {
  const name=$('#player-name').value.trim();
  modal(market?'Import market prices':'Import player',`<form id="load-form">
    <p>Copy the response from the <a target="_blank" rel="noopener noreferrer" href="https://api.manarion.com/${market?'market':'players/'+encodeURIComponent(name)}">public ${market?'market':'player'} API ↗</a> and paste it below.</p>
    <textarea aria-label="JSON response" id="json" rows="6" placeholder="Paste JSON here" autofocus></textarea>
    <div role="alert" class="error" id="load-error"></div>
    <p>No API key needed. Settings and the last profile stay in this browser.</p>
    <button type="button" data-act="import" data-id="${market?'market':'player'}" class="btn primary wide">Import</button>
  </form>`);
}
function setMarket(prices,source,time,quotes) {
  s.prices=prices; s.marketTime=time; s.marketSource=source;
  // Saved quotes from earlier versions contained only sell prices.
  s.quotes=quotes??Object.fromEntries(Object.entries(prices).map(([id,sell])=>[id,{sell}]));
  save('market',{prices,time,quotes:s.quotes});
}
const samePlayer=name=>name.trim().toLowerCase()===s.player.Name.toLowerCase();
function displayInputs(values) {
  for(const key of playerFields) {
    const input=$('#'+key);
    input.value=values?.[key]==null?'':fmt(values[key]);
    delete input.dataset.edited;
  }
}
function fillBar() {
  $('#player-name').value=s.source==='Demo'?'':s.player.Name;
  displayInputs(s.inputs);
  $('#form-error').textContent='';
}
function editInputs(values) {
  for(const key of playerFields)if(Object.hasOwn(values,key)){
    if(values[key]==null)delete s.inputs[key];
    else s.inputs[key]=values[key];
    s.settings[key]=values[key]??0;
  }
}
function applyBar(values) {
  if(values)editInputs(values);
  persist();fillBar();
}
async function sync(name,values) {
  if(s.syncing)return;
  if(name && !s.liveLookup) {
    if(s.source==='Demo'||!samePlayer(name)) {loadDialog();return;}
    s.useReports=false;applyBar(values);render();return;
  }
  s.syncing=true; s.warning=''; profile();
  try {
    const [player,market]=await Promise.allSettled([name?lookup(playerPath(name),hosted):null,lookup('market',hosted)]);
    if(market.status==='fulfilled') setMarket(market.value.data,'Live',market.value.at,market.value.quotes);
    else s.warning='Market unavailable. Using '+s.marketSource.toLowerCase()+' prices.';
    if(player.status==='rejected') throw player.reason;
    if(name) {
      const {data,at}=player.value;
      const p=readPlayer(data);
      preset(p,'Live',at);
      save('last',{data:p,at});applyBar(values);
    } else toast(s.warning||'Market prices refreshed.');
  } catch(err) {
    if(name && s.source!=='Demo' && samePlayer(name) && values)applyBar(values);
    if(name && s.source==='Live')s.source='Previous load';
    s.warning=(err.message||'Could not reach Manarion.')+(name && s.source!=='Demo'?' Still showing '+s.player.Name+' from the previous load.':'');
  } finally {
    s.syncing=false;
    render();
  }
}

function measured(v) {
  const amount=parseAmount(v);
  if(amount!=null)return Number(amount);
  return /^\d+(?:\.\d+)?(?:e[+-]?\d+)?$/i.test(v.trim())?Number(v):NaN;
}
function numbers(form) {
  return Object.fromEntries([...new FormData(form)].map(([k,v])=>{
    if (['element','enemy'].includes(k)) return [k,v];
    const input=form.elements.namedItem(k);
    return [k,input.hasAttribute('data-reading')?measured(v):Number(input.dataset.limit ? parseAmount(v||'0') : v)];
  }));
}
function effects() {
  const form=$('#manual-form');
  for (const input of form.querySelectorAll('[data-limit]')) {
    const value=parseAmount(input.value.trim()||'0');
    const max=Number(input.dataset.limit);
    input.setCustomValidity(value==null || value>max ? 'Enter a whole level from 0 to '+fmt(max)+'.' : '');
  }
  for(const input of form.querySelectorAll('[data-reading]')){
    const value=measured(input.value);
    input.setCustomValidity(Number.isFinite(value) && value>=0 && value<=1e100?'':'Enter 0 or a measured value such as 1.29T.');
  }
  if(!form.checkValidity()) {$('#effects').textContent='Check the values above.';return;}
  const f={...s.settings,...numbers(form)};
  $('#effects').innerHTML=view.effects(s,f);
}
function importData(type) {
  try {
    const data=JSON.parse($('#json').value);
    if(type==='market') {
      const {prices,quotes}=marketSnapshot(data);
      setMarket(prices,'Imported',Date.now(),quotes);
    } else {
      const p=readPlayer(data),typed=$('#player-name').value.trim().toLowerCase();
      const edits=typed===p.Name.toLowerCase()||typed===String(p.ID??'')?readBar():null;
      preset(p,'Imported',Date.now());
      save('last',{data:s.player,at:s.time});applyBar(edits);
    }
    s.warning='';dialog.close();render();
  } catch(err){$('#load-error').textContent=err instanceof SyntaxError?'Paste the complete JSON response.':err.message;}
}
function setSizes(sizes) {
  s.settings.sizes=sizes;
  s.sort='rank'; s.order=1;
  persist();
  render();
}
function readSize(input,rows) {
  const n=parseAmount(input.value);
  const maximum=Math.min(...rows.map(maxSize));
  if(!n || n>maximum) {
    input.setCustomValidity('Enter 1 to '+fmt(maximum)+' ranks. You can use K or M.');
    input.reportValidity();
    return null;
  }
  input.setCustomValidity('');
  return Number(n);
}
function readBar() {
  const values={};
  for(const field of playerFields) {
    const input=$('#'+field);
    if(!input.dataset.edited)continue;
    if(!input.value.trim()){values[field]=null;continue;}
    const level=parseAmount(input.value);
    if(level==null||level>BigInt(input.dataset.limit))throw Error('Enter a whole level up to '+fmt(Number(input.dataset.limit))+' for '+input.parentElement.textContent.trim()+'.');
    values[field]=Number(level);
  }
  return values;
}
document.addEventListener('input',({target:t})=>{
  if(t.matches('[data-size],#amounts-form input')) t.setCustomValidity('');
  if(t.closest('#player-form'))$('#form-error').textContent='';
  if(t.id==='player-name') {
    const alias=get('alias:'+t.value.trim().toLowerCase());
    displayInputs(alias?get(alias)?.settings:null);
  }else if(playerFields.includes(t.id))t.dataset.edited='1';
  if(t.closest('#manual-form'))effects();
});
document.addEventListener('keydown',event=>{
  const t=event.target;
  if(!t.matches('[data-size]'))return;
  if(event.key==='Escape'){t.value=t.defaultValue;t.setCustomValidity('');t.blur();}
  if(event.key==='Enter'){event.preventDefault();t.blur();}
});
document.addEventListener('blur',({target:t,relatedTarget:next})=>{
  if(t.hasAttribute('data-size')){
    if(t.value===t.defaultValue)return;
    const id=Number(t.dataset.size);
    const row=s.rows.find(r=>r.id===id);
    const amount=readSize(t,[row]);
    if(amount===row.count)t.value=fmt(amount);
    else if(amount){
      // Re-ranking replaces the rows. Carry focus to the intended next
      // editor even when its row has moved after this purchase.
      const focusId=next?.dataset.size;
      setSizes({...s.settings.sizes,[id]:amount});
      if(focusId)requestAnimationFrame(()=>document.querySelector(`[data-size="${focusId}"]`)?.focus());
    }
    else {t.value=t.defaultValue;t.setCustomValidity('');toast('Invalid amount. Kept '+fmt(row.count)+' ranks for '+row.name+'.');}
  }
},true);
document.addEventListener('change',({target:t})=>{
  if(t.id==='build'){
    const step=/^(shard-save|shard|step|save)-(\d+)$/.exec(t.value);
    s.solo=t.value.startsWith('pets-') ? petSelection(t.value) :
      step ? sequenceStep(Number(step[2]),step[1].endsWith('save'),step[1].startsWith('shard')) :
      t.value==='top' ? null : s.rows.find(r=>r.id===Number(t.value))??null;
    s.target=s.solo?.mob?.level??null;
    showSimulator();
  }
});
document.addEventListener('submit',event=>{
  event.preventDefault();
  const form=event.target;
  if(form.id==='player-form') {
    try {
      const name=$('#player-name').value.trim();
      if(!name) throw Error('Enter a player name or ID.');
      sync(name,readBar());
    }catch(err){$('#form-error').textContent=err.message;}
  } else if(form.id==='amounts-form'){
    const sizes={...s.settings.sizes};
    for(const [index,[,match]] of view.amountGroups.entries()){
      const input=form.elements.namedItem('group'+index);
      if(!input?.value.trim())continue;
      const rows=s.rows.filter(r=>match(r)&&r.count);
      const amount=readSize(input,rows);
      if(!amount)return;
      for(const row of rows)sizes[row.id]=amount;
    }
    dialog.close();setSizes(sizes);
  } else if(form.id==='report-form'){
    try {
      const inputs=new FormData(form);
      const fights=['lower','higher'].map(k=>parseBattleLog(inputs.get(k)));
      const cal=capture(s.player,s.settings,fights);
      cal.playerWard=Number(inputs.get('ward'));
      makeProjection(cal,reportSettings(s.settings,cal),s.player);
      applyReports(cal);persist();dialog.close();render();toast('Battle reports updated.');
    } catch(err){$('#report-error').textContent=err.message;}
  } else if(form.id==='mob-form'){
    const edits=numbers(form);
    const {fitted,defaultIncoming,defaultSpread}=s.model;
    s.settings={...s.settings,...edits};
    if(fitted && edits.spread===defaultSpread && edits.incomingSpread===defaultIncoming) {
      // Keep automatic ranges adaptive when only mob step or Curse changed.
      delete s.settings.spread;
      delete s.settings.incomingSpread;
    }
    // Compare the same selected enemy after changing the stress ranges.
    persist();render();
  } else if(form.id==='target-form'){
    s.target=Number(form.elements.namedItem('strength').value);
    showSimulator();
  } else if(['manual-form','fight-form'].includes(form.id)){
    s.settings={...s.settings,...numbers(form)};
    if(form.id==='fight-form')s.calibrated=true;
    else {
      const values={};
      for(const key of playerFields)values[key]=form.elements[key].value.trim()?s.settings[key]:null;
      editInputs(values);fillBar();
    }
    persist();dialog.close();render();toast(form.id==='fight-form'?'Simulation updated.':'Settings saved for '+s.player.Name+'.');
  } else if(form.id==='price-form'){
    const prices={};
    for (const [key,value] of new FormData(form)){
      if(!value.trim())continue;
      const val=overridePrice(value);
      if(!val){
        $('#price-form .error').textContent='Check the price for '+items[key][0]+'. Enter a positive price in whole or half MD.';return;
      }
      prices[key]=val;
    }
    saveOverrides(prices);render();toast('Prices saved and recommendations updated.');
  }
});
document.addEventListener('click',event=>{
  const el=event.target.closest('[data-act]');
  if(!el||event.target.closest('[data-size]'))return;
  const {act,id}=el.dataset;
  switch(act){
    case 'close':dialog.close();break;
    case 'sync':sync(s.player.Name);break;
    case 'prices':sync();break;
    case 'market-json':loadDialog(true);break;
    case 'clear':saveOverrides({});render();break;
    case 'import':importData(id);break;
    case 'amounts':modal('Set purchase amounts',view.amountsForm(s));break;
    case 'reset-amounts':dialog.close();setSizes({});break;
    case 'profile-model':s.useReports=false;s.target=null;render();break;
    case 'auto-spread':
    case 'stress-spread':
    case 'log-spread':{
      const form=$('#mob-form'), fields=form.elements;
      fields.spread.value=act==='auto-spread'?s.model.defaultSpread:act==='stress-spread'?1:0;
      fields.incomingSpread.value=s.model.defaultIncoming;
      if(act!=='log-spread')form.requestSubmit();
      break;
    }
    case 'saved-reports':s.useReports=true;s.target=null;render();break;
    case 'replay':s.solo=null;s.target=Number(id);go('simulator');break;
    case 'pet-team':{
      const team=petSelection(id);
      if(team){s.solo=team;s.target=team.mob.level;go('simulator');}
      break;
    }
    case 'shard-step':
    case 'upgrade-step':{
      const index=Number(id),shards=act==='shard-step';
      if(sequenceStep(index,false,shards))modal((shards?'Shard upgrade ':'Upgrade ')+(index+1),view.stepDetails(s,index,shards));
      break;
    }
    case 'simulate-savings':
    case 'simulate-step':{
      const step=sequenceStep(Number(id),act==='simulate-savings',el.hasAttribute('data-shards'));
      if(step){s.solo=step;s.target=step.mob.level;go('simulator');}
      break;
    }
    case 'reports':modal('Calibrate with two victories',reportDialog(s));break;
    case 'target':s.target=Number(id);showSimulator();break;
    case 'manual':modal(icon('sliders',22)+'Mana Conduit &amp; combat readings',view.manualFields(s));effects();break;
    case 'filter':s.filter=id;$('.ranking').innerHTML=view.rankedTable(s);break;
    case 'sort':s.order=s.sort===id?-s.order:['rank','spend','perLevel'].includes(id)?1:-1;s.sort=id;$('.ranking').innerHTML=view.rankedTable(s);break;
    case 'detail':{
      const r=s.rows.find(r=>r.id===Number(id));
      modal(r.name,view.detail(s,r));break;
    }
    case 'simulate':s.solo=null;s.target=null;go('simulator');break;
    case 'back':go('investments');break;
    case 'solo':{
      s.solo=s.rows.find(r=>r.id===Number(id))??null;
      s.target=null;go('simulator');break;
    }
  }
});
window.addEventListener('hashchange',render);
function saveOverrides(prices) {
  const saved=get('prices')||{};
  for(const [id] of battleItems)delete saved[id];
  s.overrides=prices;
  save('prices',{...saved,...prices});
}
async function start() {
  const saved=get('prices')||{};
  s.overrides=Object.fromEntries(battleItems.filter(([id])=>saved[id]).map(([id])=>[id,saved[id]]));
  const last=get('last'), market=get('market');
  if (market) setMarket(market.prices,'Saved',market.time,market.quotes);
  if(last) preset(readPlayer(last.data),'Saved',last.at);
  else preset(sample,'Demo',null);
  if(['localhost','127.0.0.1'].includes(location.hostname)){
    try{
      const status=await fetch('./api/status',{cache:'no-store'});
      s.liveLookup=status.ok && (await status.json()).lookup===true;
    }catch{ /* Offline copies support manual imports. */ }
  }
  fillBar();
  render();
  if(s.liveLookup && last?.data.Name)await sync(last.data.Name);
}
start();
