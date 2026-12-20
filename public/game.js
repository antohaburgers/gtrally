import {cars,biomes,makeTrack,spawn,drive,LENGTH,STEP,WIDTH,clamp} from './sim.js';
import {createView} from './view.js';

const byId=id=>document.getElementById(id);
const garage=byId('garage'), hud=byId('hud'), dialog=byId('panel');
const seedInput=byId('seed'), canvas=byId('world');
const status={clock:byId('clock'),speed:byId('speed'),progress:byId('progress'),distance:byId('checkpoint'),surface:byId('hud-surface'),count:byId('countdown')};
const SAVE='gt-rally:records:v1';
const keys=new Set(), pointers=new Map();
const binding={ArrowUp:'gas',KeyW:'gas',ArrowDown:'brake',KeyS:'brake',ArrowLeft:'left',KeyA:'left',ArrowRight:'right',KeyD:'right',Space:'hand'};
const portrait=matchMedia('(orientation: portrait) and (any-pointer: coarse)');
const menuState={x:0,s:15,yaw:-.52,speed:0,side:0,steer:0};
const input={};
let view, track, state, audio, engine, engineVolume, engineFilter, noise, skidVolume;
let car=0, biome=0, seed=1507, records=loadRecords(), mode='garage';
let previous=0, accumulator=0, countdown=0, dirty=true, nextHud=0, mainAction;

function loadRecords(){
  try{
    const data=JSON.parse(localStorage.getItem(SAVE));
    if(data?.version===1 && data.times && !Array.isArray(data.times)){
      return new Map(Object.entries(data.times).filter(([key,value])=>/^\d+:[012]:[012]$/.test(key)&&Number.isFinite(value)&&value>0));
    }
  }catch{ /* Storage can be unavailable in private or embedded sessions. */ }
  return new Map();
}
const recordKey=()=>[seed,biome,car].join(':');
function formatTime(seconds){
  const ms=Math.round(seconds*1000), pad=(value,n)=>String(value).padStart(n,'0');
  return pad(Math.floor(ms/60000),2)+':'+pad(Math.floor(ms/1000)%60,2)+'.'+pad(ms%1000,3);
}
const km=metres=>(metres/1000).toFixed(2).replace('.',',')+' км';

function setupChoices(id,items,choose){
  const group=byId(id);
  items.forEach((item,index)=>{
    const button=document.createElement('button');
    button.type='button';
    button.textContent=item.name;
    if(item.type){
      const label=document.createElement('span');
      label.textContent=item.type;
      button.append(label);
    }
    button.addEventListener('click',()=>choose(index));
    group.append(button);
  });
  return [...group.children];
}
const carButtons=setupChoices('cars',cars,index=>{
  if(index===car) return;
  car=index;
  view.setCar(cars[car]);
  updateGarage();
});
const biomeButtons=setupChoices('biomes',biomes,index=>{
  if(index===biome) return;
  biome=index;
  rebuildTrack();
});

function rebuildTrack(){
  track=makeTrack(seed,biomes[biome]);
  view.setTrack(track);
  menuState.x=track.center(menuState.s)+.65;
  updateGarage();
}
function updateGarage(){
  carButtons.forEach((button,index)=>button.setAttribute('aria-pressed',String(index===car)));
  biomeButtons.forEach((button,index)=>button.setAttribute('aria-pressed',String(index===biome)));
  const selected=cars[car];
  byId('spec').textContent=selected.style+'  /  '+selected.hp+' л. с.  /  '+selected.kg+' кг';
  byId('region').textContent=biomes[biome].region;
  byId('surface').textContent=biomes[biome].surface;
  byId('length').textContent=km(track.distance[LENGTH]);
  const best=records.get(recordKey());
  byId('garage-best').textContent='Личный рекорд '+(best?formatTime(best):'—');
  seedInput.value=String(seed);
  dirty=true;
}
function applySeed(){
  const raw=seedInput.value.trim();
  const next=Number(raw);
  if(/^\d{1,10}$/.test(raw) && next<=0xffffffff && next!==seed){
    seed=next;
    rebuildTrack();
  }else seedInput.value=String(seed);
}

function start(){
  if(mode==='garage') applySeed();
  if(portrait.matches && mode==='garage'){
    openPanel('СПЕЦУЧАСТОК','Поверните телефон','В горизонтальном режиме руление и педали доступны одновременно.','Понятно',()=>dialog.close(),'В гараж');
    return;
  }
  dialog.close();
  initAudio();
  clearInputs();
  state=spawn(track);
  mode='countdown';
  countdown=3;
  accumulator=0;
  nextHud=0;
  garage.hidden=true;
  hud.hidden=false;
  document.body.dataset.racing='true';
  view.resetCamera();
  updateHud();
  byId('pause').focus({preventScroll:true});
}
function showGarage(){
  mode='garage';
  document.body.dataset.racing='false';
  dialog.close();
  hud.hidden=true;
  garage.hidden=false;
  clearInputs();
  updateGarage();
  byId('start').focus({preventScroll:true});
}
function openPanel(kicker,title,detail,action,callback,secondary='В гараж'){
  byId('panel-kicker').textContent=kicker;
  byId('panel-title').textContent=title;
  byId('panel-detail').textContent=detail;
  byId('panel-primary').textContent=action;
  byId('panel-secondary').textContent=secondary;
  mainAction=callback;
  if(!dialog.open) dialog.showModal();
  byId('panel-primary').focus({preventScroll:true});
}
let beforePause;
function pause(){
  if(mode!=='racing'&&mode!=='countdown') return;
  beforePause=mode;
  mode='paused';
  clearInputs();
  openPanel('ЗАЕЗД','Пауза',biomes[biome].region+' / '+cars[car].name,'Продолжить',resume);
}
function resume(){
  if(portrait.matches){
    byId('panel-detail').textContent='Поверните телефон для продолжения.';
    return;
  }
  initAudio();
  accumulator=0;
  mode=beforePause;
  dialog.close();
  byId('pause').focus({preventScroll:true});
}
function finish(){
  mode='result';
  clearInputs();
  updateHud();
  const key=recordKey(), old=records.get(key);
  const isBest=!old||state.elapsed<old;
  let stored=true;
  if(isBest){
    records.set(key,state.elapsed);
    try{localStorage.setItem(SAVE,JSON.stringify({version:1,times:Object.fromEntries(records)}));}catch{stored=false;}
  }
  const detail=isBest?(stored?'Новый личный рекорд':'Личный рекорд сохранён на время этой сессии'):'Личный рекорд '+formatTime(old);
  openPanel('ФИНИШ / '+biomes[biome].region,formatTime(state.elapsed),detail,'Повторить трассу',start);
}

function updateHud(){
  status.clock.textContent=formatTime(state.elapsed);
  status.speed.textContent=String(Math.round(Math.abs(state.speed)*3.6));
  const dist=track.distance[clamp(Math.round(state.s),0,LENGTH)];
  status.progress.value=dist/track.distance[LENGTH];
  status.distance.textContent=state.finished?'ФИНИШ':mode==='countdown'?'СТАРТ':km(track.distance[LENGTH]-dist)+' ДО ФИНИША';
  const off=Math.abs(state.x-track.center(state.s))*Math.cos(track.heading(state.s))>WIDTH/2;
  const surfaces=[['Гравий','Грязь'],['Асфальт','Гравий'],['Снег','Лёд']];
  status.surface.textContent=off?'Обочина':surfaces[biome][Number(track.alternate(state.s))];
  const count=mode==='countdown'?String(Math.ceil(countdown)):mode==='racing'&&state.elapsed<.65?'GO':'';
  if(status.count.textContent!==count) status.count.textContent=count;
}

function readInputs(){
  for(const name of ['left','right','gas','brake','hand']) input[name]=false;
  for(const key of keys) input[binding[key]]=true;
  for(const button of pointers.values()) input[button.dataset.control]=true;
}
function clearInputs(){
  keys.clear();
  for(const button of pointers.values()) delete button.dataset.held;
  pointers.clear();
}
document.addEventListener('keydown',event=>{
  if(event.code==='Escape'){
    if(mode==='paused') resume(); else pause();
    if(mode==='paused'||mode==='racing'||mode==='countdown') event.preventDefault();
    return;
  }
  if(binding[event.code]&&(mode==='racing'||mode==='countdown')){
    if(event.code==='Space' && event.target instanceof HTMLButtonElement && event.target!==byId('pause')) return;
    event.preventDefault();
    keys.add(event.code);
  }
});
document.addEventListener('keyup',event=>keys.delete(event.code));
window.addEventListener('blur',clearInputs);
document.addEventListener('visibilitychange',()=>{
  if(document.hidden){pause();audio?.suspend().catch(()=>{});}
});
portrait.addEventListener('change',()=>{if(portrait.matches) pause();});
for(const button of document.querySelectorAll('[data-control]')){
  button.addEventListener('pointerdown',event=>{
    if(event.button!==0) return;
    event.preventDefault();
    button.setPointerCapture(event.pointerId);
    pointers.set(event.pointerId,button);
    button.dataset.held='';
  });
  for(const type of ['pointerup','pointercancel','lostpointercapture']){
    button.addEventListener(type,event=>{
      pointers.delete(event.pointerId);
      if(![...pointers.values()].includes(button)) delete button.dataset.held;
    });
  }
  button.addEventListener('contextmenu',event=>event.preventDefault());
}

function initAudio(){
  try{
    if(!audio){
      const Audio=window.AudioContext||window.webkitAudioContext;
      if(!Audio) return;
      audio=new Audio();
      engine=audio.createOscillator();
      engine.type='sawtooth';
      engineFilter=audio.createBiquadFilter();
      engineFilter.type='lowpass';
      engineVolume=audio.createGain();
      engineVolume.gain.value=0;
      engine.connect(engineFilter).connect(engineVolume).connect(audio.destination);
      engine.start();
      const buffer=audio.createBuffer(1,audio.sampleRate,audio.sampleRate);
      const samples=buffer.getChannelData(0);
      for(let i=0;i<samples.length;i++) samples[i]=(Math.random()*2-1)*.7;
      noise=audio.createBufferSource();
      noise.buffer=buffer;
      noise.loop=true;
      const filter=audio.createBiquadFilter();
      filter.type='bandpass';filter.frequency.value=480;
      skidVolume=audio.createGain();
      skidVolume.gain.value=0;
      noise.connect(filter).connect(skidVolume).connect(audio.destination);
      noise.start();
    }
    if(audio.state!=='running') audio.resume().catch(()=>{});
  }catch{ /* Racing remains playable if audio initialization fails. */ }
}
function updateAudio(){
  if(!engineVolume||!skidVolume) return;
  const active=mode==='racing'||mode==='countdown';
  const t=audio.currentTime, speed=Math.abs(state?.speed??0);
  const gear=clamp(Math.floor(speed/8),0,4);
  engine.frequency.setTargetAtTime(38+2*car+(speed-gear*6)*4+(input.gas?13:0),t,.08);
  engineFilter.frequency.setTargetAtTime(input.gas?230+speed*10:125+speed*5,t,.08);
  engineVolume.gain.setTargetAtTime(active?(input.gas?.072:.031):0,t,.08);
  skidVolume.gain.setTargetAtTime(mode==='racing'?Math.min(.08,Math.abs(state.side)*.015+speed*.001):0,t,.07);
}

function frame(now){
  const dt=clamp((now-previous)/1000,0,.1);
  previous=now;
  if(mode==='garage'){
    if(dirty){view.render(menuState,true,dt);dirty=false;}
  }else if(mode==='countdown'||mode==='racing'){
    readInputs();
    accumulator=Math.min(.1,accumulator+dt);
    while(accumulator>=STEP){
      accumulator-=STEP;
      if(mode==='countdown'){
        countdown-=STEP;
        if(countdown<=0) mode='racing';
      }else{
        drive(state,input,track,cars[car]);
        if(state.finished){finish();break;}
      }
    }
    view.render(state,false,dt);
    if(now>=nextHud){updateHud();nextHud=now+50;}
  }
  if(now>=nextAudio){
    updateAudio();
    nextAudio=now+50;
  }
  requestAnimationFrame(frame);
}

let nextAudio=0;
seedInput.addEventListener('change',applySeed);
byId('shuffle').addEventListener('click',()=>{
  const number=crypto.getRandomValues(new Uint32Array(1))[0];
  seed=number===seed?(seed+1)>>>0:number;
  rebuildTrack();
});
byId('start').addEventListener('click',start);
byId('pause').addEventListener('click',pause);
byId('panel-primary').addEventListener('click',()=>mainAction());
byId('panel-secondary').addEventListener('click',showGarage);
dialog.addEventListener('cancel',event=>{
  event.preventDefault();
  if(mode==='paused') resume(); else if(mode==='garage') dialog.close();
});
window.addEventListener('resize',()=>{dirty=true;});
canvas.addEventListener('webglcontextlost',event=>{
  event.preventDefault();
  pause();
  byId('error').textContent='Графика временно недоступна. Ожидаем восстановления WebGL.';
  byId('error').hidden=false;
});
canvas.addEventListener('webglcontextrestored',()=>{
  byId('error').hidden=true;
  dirty=true;
});
try{
  view=createView(canvas);
  view.setCar(cars[car]);
  rebuildTrack();
  requestAnimationFrame(frame);
}catch(error){
  byId('error').textContent='Для заезда требуется WebGL. Проверьте настройки браузера и перезагрузите страницу.';
  byId('error').hidden=false;
  for(const button of document.querySelectorAll('#garage button')) button.disabled=true;
  console.error(error);
}
if('serviceWorker' in navigator) navigator.serviceWorker.register('./sw.js').catch(error=>console.warn('GT Rally offline cache:',error));
