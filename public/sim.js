import {createNoise2D} from './vendor/simplex-noise.js';

export const cars = [
  {name:'Apex 16V', type:'FWD', style:'Хэтчбек', kg:980, hp:112, grip:1.04, balance:.91, color:0xf4d746, top:45},
  {name:'Monza RS', type:'RWD', style:'Купе', kg:1090, hp:136, grip:.94, balance:1.17, color:0xe9553f, top:50},
  {name:'Terra 4', type:'AWD', style:'Компакт', kg:1210, hp:126, grip:1.13, balance:1.03, color:0x42c7b9, top:47},
];
export const biomes = [
  {name:'Лес', region:'PINE RIDGE', surface:'Гравий / грязь', grip:.83, sky:0xc2cec2, ground:0x697f42, road:0x887258, tree:0x254930, ridge:0x557263, elevation:1},
  {name:'Поля', region:'GOLDEN VALLEY', surface:'Асфальт / гравий', grip:1.02, sky:0xc4d8de, ground:0xa69b50, road:0x595b58, tree:0x666a35, ridge:0x788d81, elevation:.65},
  {name:'Горы', region:'FROST PASS', surface:'Снег / лёд', grip:.68, sky:0xbdcede, ground:0xe1e7e8, road:0x8e9ba8, tree:0x385460, ridge:0x869dad, elevation:1.75},
];
export const LENGTH = 1680;
export const WIDTH = 11;
export const STEP = 1/120;
export const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
const smooth = (a,b,t) => {const u=clamp((t-a)/(b-a),0,1); return u*u*(3-2*u);};

export function random(seed) {
  let n=seed>>>0;
  return () => {
    n=(n+0x6D2B79F5)|0;
    let x=Math.imul(n^(n>>>15),1|n);
    x^=x+Math.imul(x^(x>>>7),61|x);
    return ((x^(x>>>14))>>>0)/4294967296;
  };
}

export function makeTrack(seed, biome) {
  const rand = random(seed);
  const noise = createNoise2D(random(seed^0x146f125));
  const phase = rand()*6.28, frequency=.014+rand()*.006;
  const center = s => smooth(8,105,s)*(24*Math.sin(s*frequency+phase)+21*Math.sin(s*.009-phase)+14*noise(s*.011,7));
  const altitude = s => biome.elevation*(10*Math.sin(s*.008+phase)+7*noise(s*.005,1));
  const heading = s => Math.atan2(center(s+.5)-center(s-.5),1);
  const height = (x,s) => {
    const d=Math.abs(x-center(s));
    return altitude(s)+smooth(6,42,d)*(12*noise(x*.018,s*.012)+5*noise(x*.042,s*.042))*biome.elevation;
  };
  const alternate = s => s>65 && noise(s*.010,13)>.26;
  const grip = (x,s) => {
    const d=Math.abs(x-center(s))*Math.cos(heading(s));
    return d>WIDTH*.5 ? biome.grip*.67 : biome.grip*(alternate(s)?.78:1);
  };
  const distance = new Float32Array(LENGTH+1);
  for(let s=1;s<=LENGTH;s++) distance[s]=distance[s-1]+Math.hypot(1,center(s)-center(s-1),altitude(s)-altitude(s-1));
  return {seed, biome, center, altitude, height, heading, alternate, grip, distance};
}

export function spawn(track) {
  return {x:track.center(0), s:0, speed:0, side:0, yaw:track.heading(0), steer:0, elapsed:0, finished:false};
}

// Longitudinal and lateral velocity in m/s, yaw in radians, mass in kg.
export function drive(state, input, track, car, dt=STEP) {
  if(state.finished) return;
  const {left,right,gas,brake,hand}=input;
  const grip=track.grip(state.x,state.s);
  const offRoad=Math.abs(state.x-track.center(state.s))*Math.cos(track.heading(state.s))>WIDTH/2;
  const moving=Math.abs(state.speed);
  const target=Number(!!right)-Number(!!left);
  state.steer+=(target-state.steer)*(1-Math.exp(-dt*12));
  const engine=gas ? Math.min(7.5,car.hp*460/(car.kg*Math.max(5,moving))) : 0;
  const traction=car.type==='AWD' ? 1.24 : car.type==='RWD' ? .92 : 1;
  const braking=brake ? (state.speed>.8 || gas ? -11*grip : -3.1*grip) : hand && moving > 1 ? -3.3*grip : 0;
  const slope=(track.altitude(state.s+.5)-track.altitude(state.s-.5))*Math.cos(state.yaw);
  const drag=(.43+.0027*moving*moving+(offRoad ? 1.6 : 0))*Math.sign(state.speed);
  const acceleration=Math.min(engine,grip*8*traction)+braking-drag-8*slope;
  const next=clamp(state.speed+acceleration*dt,-7,car.top);
  state.speed=!gas && !brake && Math.sign(next)!==Math.sign(state.speed) ? 0 : next;
  if(brake && moving<1 && gas) state.speed=0;

  const steerAngle=state.steer*.49/(1+moving*.055);
  const yawRate=Math.tan(steerAngle)*state.speed/2.5;
  const slipFactor=hand ? .21 : car.type==='RWD' && gas && moving>10 ? .73 : 1;
  const yawDelta=yawRate*dt*car.balance*(.72+grip*.32)*(hand && moving>4 ? 1.5 : 1);
  state.yaw+=yawDelta;
  state.side=(state.side*Math.cos(yawDelta)-state.speed*Math.sin(yawDelta))
    *Math.exp(-dt*(2.1+3.1*grip*car.grip)*slipFactor);
  state.side=clamp(state.side,-14,14);

  const oldS=state.s, oldX=state.x;
  state.x+=(Math.sin(state.yaw)*state.speed+Math.cos(state.yaw)*state.side)*dt;
  state.s+=(Math.cos(state.yaw)*state.speed-Math.sin(state.yaw)*state.side)*dt;
  state.s=Math.max(-28,state.s);
  const limit=track.center(state.s)+Math.sign(state.x-track.center(state.s))*32;
  if(Math.abs(state.x-track.center(state.s))>32){
    state.x=limit;
    state.speed*=Math.exp(-dt*8);
    state.side*=Math.exp(-dt*10);
  }
  state.elapsed+=dt;
  if(oldS<LENGTH && state.s>=LENGTH){
    const crossing=(LENGTH-oldS)/(state.s-oldS);
    const x=oldX+(state.x-oldX)*crossing;
    if(Math.abs(x-track.center(LENGTH))*Math.cos(track.heading(LENGTH))<=WIDTH/2){
      state.finished=true;
      state.elapsed-=dt*(1-crossing);
      state.x=x;
      state.s=LENGTH;
    }
  }
  state.s=Math.min(LENGTH+28,state.s);
}
