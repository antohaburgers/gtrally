import {test} from 'node:test';
import assert from 'node:assert/strict';
import {cars,biomes,clamp,makeTrack,spawn,drive,LENGTH,STEP} from '../public/sim.js';

const route=makeTrack(1507,biomes[0]);
const gravel=route.surface(0,0), grass=route.surface(30,0);
const snow=makeTrack(1507,biomes[2]).surface(0,0);
function flat(surface=gravel,height=()=>0){
  return {...route,center:()=>0,heading:()=>0,height,altitude:()=>0,surface:()=>surface};
}
function run(state,input,track,car,time){
  for(let i=0;i<Math.round(time/STEP);i++) drive(state,input,track,car);
  return state;
}
const axle=(state,start)=>state.contacts[start].load+state.contacts[start+1].load;

test('seed reproduces the road regardless of sampling order',()=>{
  for(const biome of biomes){
    const sample=track=>[0,90,278,910,LENGTH].map(s=>[track.center(s),track.height(30,s),track.grip(0,s)]);
    const track=makeTrack(1507,biome);
    const copy=makeTrack(1507,biome);
    for(let s=LENGTH;s>=0;s-=5) copy.height(31,s);
    assert.deepEqual(sample(track),sample(copy));
    assert.notDeepEqual(sample(track),sample(makeTrack(1508,biome)));
  }
});

test('acceleration transfers load and drives the configured axle(s)',()=>{
  const track=flat();
  const results=cars.map(car=>{
    const state=run(spawn(track),{gas:1},track,car,2);
    const front=axle(state,0);
    assert.ok(front<car.frontWeight*car.kg*9.81,car.name);
    assert.ok(state.pitch>.006);
    assert.ok(state.speed>7);
    if(car.frontDrive>0) assert.ok(state.contacts[0].long>0);
    else assert.ok(state.contacts[0].long<0);
    if(car.frontDrive<1) assert.ok(state.contacts[2].long>0);
    else assert.ok(state.contacts[2].long<0);
    return state.speed;
  });
  assert.ok(results[2]>Math.max(...results.slice(0,2))+1);
  const half=run(spawn(track),{gas:.5},track,cars[2],2);
  assert.ok(half.speed>0&&half.speed<results[2]);
});

test('braking transfers load and varies across gravel, grass and snow',()=>{
  const car=cars[0];
  const stops=[gravel,grass,snow].map(surface=>{
    const track=flat(surface);
    const state={...spawn(track),speed:20};
    for(let i=0;i<6/STEP&&state.speed>.18;i++) drive(state,{brake:1},track,car);
    assert.ok(state.speed<=.18&&state.speed>=0);
    assert.ok(axle(state,0)>car.frontWeight*car.kg*9.81);
    assert.ok(state.pitch<0);
    return state.s;
  });
  assert.ok(stops[1]>stops[0]*1.3);
  assert.ok(stops[2]>stops[0]*1.15);
  assert.ok(stops[0]>18&&stops[0]<28);
});

test('steering is proportional and reduces lock as speed rises',()=>{
  const track=flat(), car=cars[0];
  const turn=(speed,steer)=>run({...spawn(track),speed},{steer},track,car,.4);
  const shallow=turn(12,.25), deep=turn(12,.55), fast=turn(27,.55);
  assert.ok(shallow.yaw>.05&&deep.yaw>shallow.yaw);
  assert.ok(fast.steerAngle<deep.steerAngle*.7);
  assert.ok(shallow.roll>0&&shallow.contacts[0].load>shallow.contacts[1].load);
  assert.equal(turn(0,1).yaw,0);
  assert.ok(turn(-4,.5).yaw<0);
});

test('rear handbrake rotates the car and opposite steering arrests the drift',()=>{
  const track=flat(), car=cars[1];
  const corner=run({...spawn(track),speed:18},{steer:.58},track,car,.55);
  const drift=run({...spawn(track),speed:18},{steer:.58,hand:true},track,car,.55);
  assert.ok(drift.yaw>corner.yaw&&Math.abs(drift.side)>Math.abs(corner.side)*1.5);
  assert.ok(drift.contacts.slice(2).every(wheel=>wheel.locked));
  assert.ok(drift.contacts.slice(0,2).every(wheel=>!wheel.locked));
  const continued=run(structuredClone(drift),{steer:.15},track,car,.35);
  const corrected=run(structuredClone(drift),{steer:-.55},track,car,.35);
  assert.ok(Math.abs(corrected.yawRate)<Math.abs(continued.yawRate)*.6);
  assert.ok(corrected.yaw<continued.yaw);
  const powered=cars.map(model=>run({...spawn(track),speed:15},{steer:.6,gas:1},track,model,1));
  assert.ok(Math.abs(powered[1].side)>1.3*Math.max(Math.abs(powered[0].side),Math.abs(powered[2].side)));
});

test('a one-wheel bump moves the wheel and the damped body settles',()=>{
  const track=flat(gravel,(x,s)=>x>0?.13*Math.exp(-((s-6)**2)/.4):0);
  const state={...spawn(track),speed:10};
  let travel=0, roll=0;
  for(let i=0;i<2.25/STEP;i++){
    drive(state,{},track,cars[0]);
    travel=Math.max(travel,Math.abs(state.contacts[1].travel));
    roll=Math.max(roll,Math.abs(state.roll));
  }
  assert.ok(travel>.04&&roll>.015);
  assert.ok(Math.abs(state.roll)<.003&&Math.abs(state.pitch)<.005&&Math.abs(state.ride)<.008);
});

test('all car and biome combinations can finish the seeded stage',()=>{
  for(const biome of biomes) for(const car of cars){
    const track=makeTrack(1507,biome), state=spawn(track);
    let limit=18;
    for(let i=0;i<215/STEP&&!state.finished;i++){
      const v=Math.max(0,state.speed), look=5+v*.19;
      const desired=Math.atan2(track.center(state.s+look)-state.x,look);
      const error=desired-state.yaw;
      const steer=Math.atan2(Math.sin(error),Math.cos(error))*2.6+state.side*.045-state.yawRate*.23;
      if(i%8===0){
        limit=23;
        for(const ahead of [0,5,10,15,20,25]){
          const s=state.s+ahead, heading=track.heading(s);
          const curve=Math.abs(track.heading(s+3)-track.heading(s-3))*Math.cos(heading)/6;
          const safe=(1.45+track.surface(track.center(s),s).lat*3)/Math.max(curve,.003);
          limit=Math.min(limit,Math.sqrt(safe+ahead*3));
        }
      }
      drive(state,{gas:clamp((limit-v)*.4,0,1),brake:clamp((v-limit-.5)*.24,0,1),steer},track,car);
    }
    assert.ok(state.finished,car.name+' / '+biome.name+' at '+state.s);
    assert.equal(state.s,LENGTH);
    assert.ok(state.elapsed>55&&state.elapsed<215);
  }
});

test('off-road and reverse crossings cannot finish the stage',()=>{
  const track=makeTrack(3,biomes[0]);
  const start={...spawn(track),s:LENGTH-.03,speed:14,x:track.center(LENGTH)+13};
  drive(start,{},track,cars[0]);
  assert.ok(start.s>=LENGTH);
  assert.equal(start.finished,false);
  const reverse={...spawn(track),x:track.center(LENGTH),s:LENGTH+.03,speed:-6};
  drive(reverse,{},track,cars[0]);
  assert.ok(reverse.s<LENGTH);
  assert.equal(reverse.finished,false);
});

test('braking from forward motion requires a short stop before reversing',()=>{
  const track=flat(), state={...spawn(track),speed:12};
  while(state.speed>.18) drive(state,{brake:1},track,cars[0]);
  run(state,{brake:1},track,cars[0],.12);
  assert.ok(state.speed>=0);
  run(state,{brake:1},track,cars[0],.75);
  assert.ok(state.speed<-.9);
});
