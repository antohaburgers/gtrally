import {test} from 'node:test';
import assert from 'node:assert/strict';
import {cars,biomes,makeTrack,spawn,drive,LENGTH,STEP} from '../public/sim.js';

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

test('vehicle traction, handbrake and surfaces influence velocity',()=>{
  const results=cars.map(car=>{
    const track=makeTrack(1507,biomes[0]), state=spawn(track);
    for(let i=0;i<240;i++) drive(state,{gas:true},track,car);
    return state.speed;
  });
  assert.equal(new Set(results).size,3);
  assert.ok(results.every(speed=>speed>8));
  const track=makeTrack(1507,biomes[0]), state={...spawn(track),speed:15};
  const locked={...state};
  for(let i=0;i<35;i++){
    drive(state,{right:true,gas:true},track,cars[1]);
    drive(locked,{right:true,gas:true,hand:true},track,cars[1]);
  }
  assert.ok(Math.abs(locked.side)>Math.abs(state.side));
  assert.ok(track.grip(30,0)<track.grip(0,0));
  assert.ok(makeTrack(1507,biomes[2]).grip(0,0)<track.grip(0,0));
});

test('all car and biome combinations can finish the seeded stage',()=>{
  for(const biome of biomes) for(const car of cars){
    const track=makeTrack(1507,biome), state=spawn(track);
    for(let i=0;i<180/STEP&&!state.finished;i++){
      const target=state.s+8;
      const desired=Math.atan2(track.center(target)-state.x,8);
      const error=desired-state.yaw;
      drive(state,{gas:state.speed<19,brake:state.speed>23,left:error<-.027,right:error>.027},track,car);
    }
    assert.ok(state.finished,car.name+' / '+biome.name+' at '+state.s);
    assert.equal(state.s,LENGTH);
    assert.ok(state.elapsed>55&&state.elapsed<180);
  }
});

test('off-road and reverse crossings cannot finish the stage',()=>{
  const track=makeTrack(3,biomes[0]);
  const start={...spawn(track),s:LENGTH-.05,speed:14,x:track.center(LENGTH)+13};
  drive(start,{},track,cars[0]);
  assert.ok(start.s>=LENGTH);
  assert.equal(start.finished,false);
  const reverse={...start,x:track.center(LENGTH),s:LENGTH+.05,speed:-14};
  drive(reverse,{},track,cars[0]);
  assert.ok(reverse.s<LENGTH);
  assert.equal(reverse.finished,false);
});

test('braking can stop a car and then engage reverse',()=>{
  const track=makeTrack(19,biomes[1]), state={...spawn(track),speed:12};
  let min=state.speed;
  for(let i=0;i<1000;i++){
    drive(state,{brake:true},track,cars[0]);
    min=Math.min(min,state.speed);
  }
  assert.ok(min<-.9);
  assert.ok(state.s<0);
});
