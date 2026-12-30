import test from 'node:test';
import assert from 'node:assert/strict';
import {clock,parseTime,makeLine,lineText,issues,exportTTML,stamp,nextCue} from '../src/timing.js';
const line=(text,b,e)=>({...makeLine(text),b,e});
test('clock times and decimal offsets round trip to milliseconds',()=>{
  for(const time of [0,11,3599999,3600000,347145678]) assert.equal(parseTime(clock(time)),time);
  assert.equal(parseTime('3m'),180000);assert.equal(parseTime('75ms'),75);assert.equal(parseTime('1:02.008'),62008);
  for(const input of ['','-1','1:60','1:60:00','1.2:00','1:02.1:03','Infinity']) assert.equal(parseTime(input),null);
});
test('line-only export uses text paragraphs and escapes XML',()=>{
  const xml=exportTTML([line('Moon & <snow> 🌙',0,1400)]);
  assert.match(xml,/itunes:timing="Line"/);assert.match(xml,/itunes:key="L1">Moon &amp; &lt;snow&gt; 🌙<\/p>/);
  assert.doesNotMatch(xml,/<span/);
});
test('mixed export uses timed spans and preserves word gaps',()=>{
  const l=makeLine('Light  rain','word');l.voice='v2';Object.assign(l.words[0],{b:2100,e:2390});Object.assign(l.words[1],{b:2550,e:2900});
  const xml=exportTTML([line('Still awake',0,2000),l]);
  assert.match(xml,/itunes:timing="Word"/);assert.match(xml,/xml:id="v2"/);
  assert.match(xml,/<span begin="00:00.000" end="00:02.000">Still awake<\/span>/);
  assert.match(xml,/Light<\/span>  <span begin="00:02.550" end="00:02.900">rain<\/span>/);
});
test('capture advances words and closes the previous cue at the next onset',()=>{
  const lines=[makeLine('first next','word'),makeLine('last')];const first={row:0,word:0};
  assert.equal(stamp(lines,first,null,20),true);
  const second=nextCue(lines,first);assert.deepEqual(second,{row:0,word:1});
  assert.equal(stamp(lines,second,first,20),false);assert.equal(stamp(lines,second,first,500),true);
  assert.equal(lines[0].words[0].e,500);assert.deepEqual(nextCue(lines,second),{row:1,word:0});
});
test('validation rejects unfinished, reversed, overlapping words and out-of-order lines',()=>{
  assert.throws(()=>exportTTML([makeLine('untimed')]));
  assert.equal(issues([line('late',200,300),line('early',0,100)])[0].line,1);
  const l=makeLine('a b','word');Object.assign(l.words[0],{b:0,e:100});Object.assign(l.words[1],{b:80,e:130});
  assert.equal(issues([l]).length,1);assert.throws(()=>exportTTML([line('wrong',150,100)]));
});
test('international segmentation preserves text including unspaced scripts',()=>{
  const txt='夜が明ける。 ลมพัดเบาๆ';const l=makeLine(txt,'word');assert.equal(lineText(l),txt);assert.ok(l.words.length>2);
});
