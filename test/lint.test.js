import test from 'node:test';
import assert from 'node:assert/strict';
import { makeLine } from '../src/timing.js';
import { lintProject } from '../src/lint.js';

const codes = items => items.map(item => item.code);
const timed = (text, b, e) => ({...makeLine(text), b, e});

test('reports missing credits and export blockers without mutating the project', () => {
  const lines = [makeLine('Hello'), timed('there', 500, 400)];
  const before = JSON.stringify(lines);
  const findings = lintProject(lines);
  assert.deepEqual(codes(findings), ['songwriters-missing', 'timing-missing', 'timing-invalid']);
  assert.equal(JSON.stringify(lines), before);
  assert.ok(findings.filter(f => f.code.startsWith('timing')).every(f => f.severity === 'error'));
});
test('word overlap, short cues, split-word gap, timeline order and audio end', () => {
  const line = makeLine('one two three','word');
  line.words[0].gap = '';
  Object.assign(line.words[0], {b:60,e:100}); Object.assign(line.words[1], {b:80,e:120}); Object.assign(line.words[2], {b:130,e:150});
  const findings = lintProject([line, timed('next', 50, 400)], ['Writer'], 300);
  for (const code of ['word-overlap','very-short-cue','line-order','past-audio']) assert.ok(codes(findings).includes(code), code);
  assert.equal(findings.find(f => f.code === 'word-overlap').word, 1);
  line.words[1].b = 500; line.words[1].e = 600;
  assert.ok(codes(lintProject([line], ['Writer'])).includes('gap-inside-word'));
});
test('mixed script confusables are reviewed but native-script lyrics are not flagged', () => {
  const lines = [timed('lovе',0,300),timed('Привет мир',300,600),timed('Ελληνικά',600,900)];
  const findings = lintProject(lines, ['Writer']);
  assert.equal(findings.filter(f => f.code === 'lookalike-letter').length, 1);
  assert.equal(findings.find(f => f.code === 'lookalike-letter').severity, 'warning');
});
test('style hints and clean project', () => {
  const findings = lintProject([timed('Wait–',0,300),timed('too  much',300,600),timed('hidden\u200Btext',600,900)], ['A','a']);
  for (const code of ['fake-dash','extra-spaces','invisible-character','duplicate-songwriter']) assert.ok(codes(findings).includes(code), code);
  assert.deepEqual(lintProject([timed('All clear',0,1000)], ['Someone']), []);
});
