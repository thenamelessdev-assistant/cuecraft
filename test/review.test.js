import assert from 'node:assert/strict';
import test from 'node:test';
import { parseReview } from '../src/review.js';

const lines = [{}, { bg:true }, { bg:true }, {}];
const payload = (...comments) => JSON.stringify({ version:1, comments });
const note = (line, extra = {}) => ({ line, kind:'Fix', comment:' Check this. ', ...extra });

test('targets paragraph leads and specific backing vocals independently of row numbers', () => {
  const comment = { kind:'Fix', comment:'Check this.' };
  assert.deepEqual(parseReview(payload(note(1), note(1, { background:2 }), note(2), note(2, { kind:'Listen' })), lines),
    [[comment], [], [comment], [comment, { ...comment, kind:'Listen' }]]);
  assert.deepEqual(parseReview(payload(), lines), [[], [], [], []]);
  assert.deepEqual(lines, [{}, { bg:true }, { bg:true }, {}]);
});

test('rejects malformed or unresolvable reviews with an actionable error', () => {
  for (const [source, error] of [
    ['bad json', /valid JSON/], ['[]', /version 1/], ['{"version":2,"comments":[]}', /version 1/],
    [payload(null), /Comment 1: line/], [payload(note('1')), /line must/], [payload(note(3)), /L3 is not in this project/],
    [payload(note(1, { background:0 })), /background must/], [payload(note(2, { background:1 })), /L2, background 1 is not in this project/],
    [payload(note(1, { kind:'Error' })), /kind must/], [payload(note(1, { comment:' ' })), /non-empty/],
  ]) assert.throws(() => parseReview(source, lines), error);
});
