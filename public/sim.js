import {createNoise2D} from './vendor/simplex-noise.js';

export const cars = [
  {name:'Apex 16V', type:'FWD', style:'Хэтчбек', kg:980, hp:112, grip:1.04, frontWeight:.61, frontDrive:1, wheelbase:2.48, cg:.48, color:0xf4d746, top:45},
  {name:'Monza RS', type:'RWD', style:'Купе', kg:1090, hp:136, grip:.99, frontWeight:.51, frontDrive:0, wheelbase:2.57, cg:.46, color:0xe9553f, top:50},
  {name:'Terra 4', type:'AWD', style:'Компакт', kg:1210, hp:126, grip:1.07, frontWeight:.56, frontDrive:.49, wheelbase:2.52, cg:.55, color:0x42c7b9, top:47},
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

// Longitudinal limit, lateral limit, and rolling resistance on each surface.
const grass={long:.52, lat:.47, rolling:.073};
const snowBank={long:.42, lat:.37, rolling:.1};
const terrainTypes=[
  [{long:.83,lat:.81,rolling:.028},{long:.68,lat:.60,rolling:.047}],
  [{long:1.04,lat:1.06,rolling:.016},{long:.83,lat:.81,rolling:.028}],
  [{long:.66,lat:.61,rolling:.043},{long:.46,lat:.42,rolling:.065}],
];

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
  const surfaces=terrainTypes[biomes.indexOf(biome)]??[
    {long:biome.grip,lat:biome.grip,rolling:.028},
    {long:biome.grip*.78,lat:biome.grip*.78,rolling:.043},
  ];
  const surface = (x,s) => {
    const d=Math.abs(x-center(s))*Math.cos(heading(s));
    if(d>WIDTH*.5) return biome===biomes[2] ? snowBank : grass;
    return surfaces[Number(alternate(s))];
  };
  const grip = (x,s) => surface(x,s).long;

  const distance = new Float32Array(LENGTH+1);
  for(let s=1;s<=LENGTH;s++) distance[s]=distance[s-1]+Math.hypot(1,center(s)-center(s-1),altitude(s)-altitude(s-1));
  return {seed, biome, center, altitude, height, heading, alternate, surface, grip, distance};
}

const G=9.81;
// Front left/right followed by rear left/right.
const wheels=[[-.78,true],[.78,true],[-.78,false],[.78,false]];

export function spawn(track) {
  const x=track.center(0), yaw=track.heading(0);
  const pitch=Math.atan2(track.height(x+Math.sin(yaw),Math.cos(yaw))
    -track.height(x-Math.sin(yaw),-Math.cos(yaw)),2);
  return {x,s:0,speed:0,side:0,yaw,yawRate:0,steer:0,steerAngle:0,throttle:0,reverseHold:0,
    ride:track.height(x,0),rideRate:0,pitch,pitchRate:0,roll:0,rollRate:0,
    contacts:wheels.map(()=>({ground:null,travel:0,load:0,slip:0,long:0,lat:0})),
    elapsed:0,finished:false};
}

// Metres, seconds, kilograms and radians. Signs: forward = +s, right = +x at yaw 0.
// Adapted from DerevnyaRally's speed-sensitive steering, spring/damper loads,
// wheel-local lateral slip and combined-force ellipse (physics.js, d6637e7).
export function drive(state, input, track, car, dt=STEP) {
  if(state.finished) return;
  const speed=state.speed, side=state.side, moving=Math.abs(speed);
  const {hand}=input;
  const gas=clamp(Number(input.gas)||0,0,1), brake=clamp(Number(input.brake)||0,0,1);
  const steer=clamp(input.steer??(Number(!!input.right)-Number(!!input.left)),-1,1);
  state.steer+=(steer-state.steer)*(1-Math.exp(-dt*17));
  state.steerAngle=state.steer*.57/(1+moving*.037+moving*moving*.00135);
  state.throttle+=((brake?0:gas)-state.throttle)*(1-Math.exp(-dt*12));
  if(brake) state.throttle=0;
  state.reverseHold=brake&&!gas&&speed<.16 ? state.reverseHold+dt : 0;
  const reversing=state.reverseHold>.24&&!hand;
  const launchForce=car.kg*7.7;
  const engine=reversing ? -car.kg*3.4*brake
    : state.throttle*Math.min(launchForce,car.hp*580/Math.max(7,moving))*(1-smooth(car.top-5,car.top,moving));
  const serviceBrake=reversing?0:brake;
  const sin=Math.sin(state.yaw), cos=Math.cos(state.yaw);
  const spring=car.kg*30, damper=car.kg*3.4;
  const gripResponse=1-Math.exp(-dt*24);
  let longitudinal=0, lateral=0, support=0, yawTorque=0, pitchTorque=0, rollTorque=0;

  for(let i=0;i<wheels.length;i++){
    const [armX,front]=wheels[i];
    const armS=car.wheelbase*(front ? 1-car.frontWeight : -car.frontWeight);
    const x=state.x+armS*sin+armX*cos, s=state.s+armS*cos-armX*sin;
    const contact=state.contacts[i], ground=track.height(x,s);
    const restLoad=car.kg*G*(front?car.frontWeight:1-car.frontWeight)/2;
    const travel=ground-state.ride-state.pitch*armS-state.roll*armX;
    const terrainRate=contact.ground===null ? 0 : clamp((ground-contact.ground)/dt,-2.5,2.5);
    const compressionRate=terrainRate-state.rideRate-state.pitchRate*armS-state.rollRate*armX;
    const load=clamp(restLoad+spring*travel+damper*compressionRate,0,restLoad*3);
    contact.ground=ground;
    contact.travel=clamp(travel,-.15,.17);
    contact.load=load;
    support+=load;
    pitchTorque+=load*armS;
    rollTorque+=load*armX;

    const angle=front?state.steerAngle:0, c=Math.cos(angle), d=Math.sin(angle);
    const patchFwd=speed-state.yawRate*armX, patchSide=side+state.yawRate*armS;
    const wheelSpeed=patchFwd*c+patchSide*d, sideways=patchSide*c-patchFwd*d;
    const target=track.surface(x,s);
    contact.muLong??=target.long;
    contact.muLat??=target.lat;
    contact.muLong+=(target.long-contact.muLong)*gripResponse;
    contact.muLat+=(target.lat-contact.muLat)*gripResponse;
    const capLong=load*contact.muLong*car.grip;
    const locked=Boolean(hand&&!front);
    contact.locked=locked;
    const slip=Math.atan2(sideways,Math.max(1.7,Math.abs(wheelSpeed)));
    contact.slip=slip;
    const sideGrip=(locked?.44:1)*(1-.12*smooth(.17,.65,Math.abs(slip)));
    const capSide=load*contact.muLat*car.grip*sideGrip;
    const driveShare=(front?car.frontDrive:1-car.frontDrive)*.5;
    const brakeShare=front?.315:.185;
    const brakeForce=(car.kg*14*serviceBrake*brakeShare+(locked?car.kg*2.35:0));
    const stopping=Math.min(brakeForce,Math.abs(wheelSpeed)*car.kg/(4*dt))*Math.sign(wheelSpeed);
    let forward=clamp((locked?0:engine*driveShare)-stopping,-capLong,capLong);
    let across=clamp(-slip*capSide*7.5,-capSide,capSide);
    // Keep some steering authority under throttle or service braking.
    if(!locked){
      const latUse=across/Math.max(1,capSide);
      const reserve=capLong*Math.sqrt(1-.66*latUse*latUse);
      forward=clamp(forward,-reserve,reserve);
    }
    const combined=Math.hypot(forward/Math.max(capLong,1),across/Math.max(capSide,1));
    if(combined>1){forward/=combined;across/=combined;}
    forward-=load*target.rolling*Math.tanh(wheelSpeed*2);
    contact.long=forward;
    contact.lat=across;
    const fx=forward*c-across*d, fy=across*c+forward*d;
    longitudinal+=fx;
    lateral+=fy;
    yawTorque+=fy*armS-fx*armX;
  }

  const slopeFwd=((state.contacts[0].ground+state.contacts[1].ground)
    -(state.contacts[2].ground+state.contacts[3].ground))/(2*car.wheelbase);
  const slopeSide=((state.contacts[1].ground+state.contacts[3].ground)
    -(state.contacts[0].ground+state.contacts[2].ground))/(4*wheels[1][0]);
  const normalFraction=clamp(support/(car.kg*G),0,1);
  // Tyre forces act below the centre of mass, so they also pitch and roll the sprung body.
  state.rideRate+=(support/car.kg-G)*dt;
  state.ride+=state.rideRate*dt;
  state.pitchRate+=((pitchTorque+longitudinal*car.cg)/(car.kg*.85)-state.pitchRate*1.6)*dt;
  state.rollRate+=((rollTorque+lateral*car.cg)/(car.kg*.48)-state.rollRate*1.8)*dt;
  state.pitch+=state.pitchRate*dt;
  state.roll+=state.rollRate*dt;

  // Arcade stabilisation fades in with motion and is gentle while the rear is locked.
  const slipCorrection=clamp(Math.atan2(side,Math.max(2,moving)),-.8,.8)*Math.sign(speed);
  const assistance=smooth(2,10,moving)*normalFraction;
  state.yawRate+=(yawTorque/(car.kg*1.19)-state.yawRate*(.65+assistance*.65)
    +slipCorrection*assistance*(hand?.85:4.2))*dt;
  const yawDelta=state.yawRate*dt;
  const drag=.32*speed*Math.abs(speed);
  const nextSpeed=speed+((longitudinal-drag)/car.kg-G*slopeFwd*normalFraction)*dt;
  const nextSide=side+(lateral/car.kg-G*slopeSide*normalFraction)*dt;
  state.yaw+=yawDelta;
  state.speed=clamp(nextSpeed*Math.cos(yawDelta)+nextSide*Math.sin(yawDelta),-6,car.top);
  state.side=nextSide*Math.cos(yawDelta)-nextSpeed*Math.sin(yawDelta);
  if(serviceBrake&&moving<.18&&Math.abs(state.speed)<.18) state.speed=0;

  const oldS=state.s, oldX=state.x;
  state.x+=(Math.sin(state.yaw)*state.speed+Math.cos(state.yaw)*state.side)*dt;
  state.s+=(Math.cos(state.yaw)*state.speed-Math.sin(state.yaw)*state.side)*dt;
  state.s=Math.max(-28,state.s);
  const center=track.center(state.s);
  if(Math.abs(state.x-center)>32){
    state.x=center+Math.sign(state.x-center)*32;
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
