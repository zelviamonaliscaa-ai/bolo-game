import test from 'node:test';
import assert from 'node:assert/strict';
import {Counter, sequence, chinese} from '../dist/engine.js';

function harness(values) {
  let now = 0, id = 0, events, said = [], errors = [], timers = new Map();
  const c = new Counter({speak:(text,e) => {said.push(text); events=e; e.start();}, cancel:() => {}, change:() => {}, clock:() => now, setTimer:(f,ms) => {timers.set(++id,{f,at:now+ms});return id;},clearTimer:key => timers.delete(key)});
  c.onError = e => errors.push(e);
  c.reset(values);
  return {c,said,errors,events:() => events,finish:() => events.end(),advance(ms) {const end=now+ms;for (;;) {const first=[...timers].filter(([,t])=>t.at<=end).sort((a,b)=>a[1].at-b[1].at)[0];if(!first)break;now=first[1].at;timers.delete(first[0]);first[1].f();}now=end;}};
}
test('range includes only reachable values and supports reverse/single/zero',() => {
  assert.deepEqual(sequence(100,500,100),[100,200,300,400,500]);
  assert.deepEqual(sequence(10,1,3),[10,7,4,1]);
  assert.deepEqual(sequence(1,10,4),[1,5,9]);
  assert.deepEqual(sequence(0,0,1),[0]);
  for(const args of [[1,50,0],[0,10000,1],[1.5,3,1],[1,50,100],[10,1,100]]) assert.throws(()=>sequence(...args));
});
test('Chinese readings include compound numbers and requested hundreds',() => {
  const pairs=[[0,'零'],[10,'十'],[11,'十一'],[20,'二十'],[101,'一百零一'],[200,'两百'],[220,'两百二十'],[1010,'一千零一十'],[1001,'一千零一'],[9999,'九千九百九十九']];
  pairs.forEach(([n,w])=>assert.equal(chinese(n),w));
});
test('pause after twenty continues at twenty-one, reset returns to start',() => {
  const h=harness(sequence(1,50,1));h.c.start();
  for(let i=1;i<=20;i++){h.finish();if(i<20)h.advance(1000);}
  h.c.pause();h.advance(10000);assert.equal(h.said.length,20);
  h.c.start();assert.equal(h.said.at(-1),'二十一');h.c.reset();h.c.start();assert.equal(h.said.at(-1),'一');
});
test('interrupted number is repeated, stale end cannot skip a number',() => {
  const h=harness([1,2,3]);h.c.start();const old=h.events();h.c.pause();h.c.start();old.end();assert.equal(h.c.total,0);h.finish();h.advance(1000);assert.deepEqual(h.said,['一','一','二']);
});
test('loop wraps with round tracking and one-shot stops',() => {
  const h=harness([100,200]);h.c.start();h.finish();h.advance(1000);h.finish();h.advance(1000);assert.equal(h.c.round,2);assert.deepEqual(h.said,['一百','两百','一百']);
  const single=harness([1,2]);single.c.loop=false;single.c.start();single.finish();single.advance(1000);single.finish();single.advance(5000);assert.equal(single.c.running,false);assert.equal(single.c.finished,true);assert.equal(single.said.length,2);
});
test('live speed adjusts next onset without resetting or overlapping',() => {
  const h=harness([1,2,3]);h.c.start();h.advance(200);h.finish();h.c.speed(120);h.advance(299);assert.equal(h.said.length,1);h.advance(1);assert.equal(h.said.at(-1),'二');h.advance(2000);assert.equal(h.said.length,2);h.finish();h.advance(0);assert.equal(h.said.at(-1),'三');
});
test('voice errors pause without silently counting and can retry',() => {
  const h=harness([1,2]);h.c.start();h.events().error();assert.equal(h.c.running,false);assert.equal(h.c.total,0);assert.equal(h.errors.length,1);h.c.start();assert.deepEqual(h.said,['一','一']);
});
test('duplicate completion and delayed error do not skip or pause the next number',()=>{
  const h=harness([1,2,3]);h.c.start();const first=h.events();first.end();first.end();first.error();assert.equal(h.c.total,1);assert.equal(h.c.running,true);h.advance(1000);assert.deepEqual(h.said,['一','二']);
});
