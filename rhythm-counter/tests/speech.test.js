import test from 'node:test';
import assert from 'node:assert/strict';
import {NumberSpeech} from '../dist/speech.js';
import {Counter, sequence} from '../dist/engine.js';

function harness({missingEnd=false, stuckBusy=false, missingStart=false, silent=false, error=false}={}) {
  let now=0, nextId=0, timers=new Map(), recoveries=0;
  const spoken=[], utterances=[];
  const setTimer=(fn,ms)=>{timers.set(++nextId,{fn,at:now+ms});return nextId;};
  const clearTimer=id=>timers.delete(id);
  const synth={speaking:false,pending:false,paused:false,cancels:0,
    cancel(){this.cancels++;this.speaking=false;this.pending=false;},
    resume(){this.paused=false;},
    speak(u){
      spoken.push(u.text);utterances.push(u);
      if(error){u.onerror();return;}
      if(silent){this.pending=true;return;}
      this.speaking=true;
      if(!missingStart)u.onstart();
      setTimer(()=>{if(!stuckBusy)this.speaking=false;if(!missingEnd)u.onend();},300);
    }
  };
  const speech=new NumberSpeech({synth,Utterance:class {constructor(text){this.text=text;}},clock:()=>now,setTimer,clearTimer,recovered:()=>recoveries++});
  const c=new Counter({speak:(t,e)=>speech.speak(t,e),cancel:()=>speech.cancel(),change:()=>{},clock:()=>now,setTimer,clearTimer});
  c.reset(sequence(1,10,1));
  const errors=[];c.onError=e=>errors.push(e);
  return {c,speech,synth,spoken,utterances,errors,recoveries:()=>recoveries,advance(ms){const end=now+ms;for(let steps=0;steps<10000;steps++){const first=[...timers].filter(([,t])=>t.at<=end).sort((a,b)=>a[1].at-b[1].at)[0];if(!first){now=end;return;}now=first[1].at;timers.delete(first[0]);first[1].fn();}throw Error('Timer loop');}};
}

test('real adapter contract advances through 1–10 and wraps',()=>{
  const h=harness();h.c.start();h.advance(10500);
  assert.deepEqual(h.spoken,['一','二','三','四','五','六','七','八','九','十','一']);
  assert.equal(h.c.round,2);assert.equal(h.synth.cancels,0);
});
test('lost native end callback recovers and advances instead of replaying one',()=>{
  const h=harness({missingEnd:true});h.c.start();h.advance(10500);
  assert.deepEqual(h.spoken,['一','二','三','四','五','六','七','八','九','十','一']);
  assert.ok(h.recoveries()>=10);assert.equal(h.errors.length,0);
});
test('stuck busy state plus missing end is cancelled and advances',()=>{
  const h=harness({missingEnd:true,stuckBusy:true});h.c.start();h.advance(9500);
  assert.deepEqual(h.spoken,['一','二','三','四']);assert.equal(h.recoveries(),3);
});
test('no start event can be recovered from speaking state',()=>{
  const h=harness({missingStart:true,missingEnd:true});h.c.start();h.advance(2600);
  assert.deepEqual(h.spoken,['一','二','三']);
});
test('silent or denied speech does not silently count',()=>{
  const h=harness({silent:true});h.c.start();h.advance(8000);assert.equal(h.c.total,0);assert.equal(h.c.running,false);assert.equal(h.errors.length,1);
  const bad=harness({error:true});bad.c.start();bad.advance(5000);assert.equal(bad.c.total,0);assert.equal(bad.c.running,false);
});
test('pause cancels recovery timer, late completion does not advance',()=>{
  const h=harness({missingEnd:true,stuckBusy:true});h.c.start();h.advance(100);h.c.pause();h.advance(8000);
  h.utterances[0].onend();assert.equal(h.c.total,0);assert.equal(h.spoken.length,1);
  h.c.start();h.advance(3500);assert.deepEqual(h.spoken,['一','一','二']);
});
test('duplicate native completion is ignored',()=>{
  const h=harness();h.c.start();h.advance(300);h.utterances[0].onend();assert.equal(h.c.total,1);h.advance(700);assert.deepEqual(h.spoken,['一','二']);
});
test('resume after completed twenty starts twenty-one with missing end',()=>{
  const h=harness({missingEnd:true});h.c.reset(sequence(1,50,1));h.c.start();h.advance(19700);assert.equal(h.c.total,20);h.c.pause();h.advance(5000);h.c.start();assert.equal(h.spoken.at(-1),'二十一');
});
