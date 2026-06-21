// Tests for the cue card editor's pure card operations.
// Run:  node cue_card_tests.mjs
//
// These tests extract the "PURE CARD OPS" block straight out of
// cue_card_editor.html and evaluate it, so they exercise the real source
// (no copy that can drift out of sync).

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const here = dirname(fileURLToPath(import.meta.url));
const html = readFileSync(join(here, 'cue_card_editor.html'), 'utf8');

// Grab only the code BETWEEN the START and END marker comments.
const block = html.match(/PURE CARD OPS \(START\)[^\n]*\n([\s\S]*?)\/\* ==== PURE CARD OPS \(END\)/);
assert.ok(block, 'Could not find PURE CARD OPS block in cue_card_editor.html');

// Evaluate the block and expose its functions.
const ops = {};
new Function(
  'exports',
  block[1] +
  '\nObject.assign(exports,{maxUid,splitCards,mergeCards,addCardAfter,deleteCard,groupSections});'
)(ops);
const { maxUid, splitCards, mergeCards, addCardAfter, deleteCard, groupSections } = ops;

// Helpers
const card = (id, text, continued = false, title = 'T') => ({ id, title, text, continued });
const ids = (list) => list.map(c => c.id);
function makeIdFactory(start) { let n = start; return () => 'c' + (++n); }
function allIdsUnique(list) { return new Set(ids(list)).size === list.length; }

test('maxUid finds the highest cN id', () => {
  assert.equal(maxUid([card('c1', 'a'), card('c7', 'b'), card('c3', 'c')]), 7);
  assert.equal(maxUid([]), 0);
  assert.equal(maxUid([{ id: 'weird' }]), 0);
});

test('splitCards splits at position and keeps order', () => {
  const list = [card('c1', 'AAA'), card('c2', 'HELLOWORLD'), card('c3', 'BBB')];
  const newId = makeIdFactory(maxUid(list)); // -> c4, c5
  const out = splitCards(list, 'c2', 5, newId);
  assert.equal(out.length, 4);
  assert.deepEqual(out.map(c => c.text), ['AAA', 'HELLO', 'WORLD', 'BBB']);
  // split card stays in place (index 1 & 2), neighbours unchanged
  assert.equal(out[0].id, 'c1');
  assert.equal(out[3].id, 'c3');
  // first half is marked continued
  assert.equal(out[1].continued, true);
});

test('REGRESSION: split after a restored session must not create duplicate ids', () => {
  // Simulates loading a saved session (ids c1..c4) then splitting.
  // Before the fix the id counter restarted at 0 and produced duplicate ids,
  // which made cards appear to jump around the list.
  const restored = [card('c1', 'one'), card('c2', 'two'), card('c3', 'splitme'), card('c4', 'four')];
  const newId = makeIdFactory(maxUid(restored)); // reseeded -> c5, c6
  const out = splitCards(restored, 'c3', 3, newId);
  assert.ok(allIdsUnique(out), 'all ids must be unique after split: ' + ids(out).join(','));
  assert.equal(out.length, 5);
  // c3 was at index 2 -> its two halves occupy indices 2 and 3; neighbours intact
  assert.deepEqual(ids(out).slice(0, 2), ['c1', 'c2']);
  assert.equal(out[4].id, 'c4');
});

test('splitCards is a no-op when position is at an edge or id missing', () => {
  const list = [card('c1', 'HELLO')];
  const newId = makeIdFactory(1);
  assert.equal(splitCards(list, 'c1', 0, newId), list);          // pos 0
  assert.equal(splitCards(list, 'c1', 5, newId), list);          // pos == length
  assert.equal(splitCards(list, 'nope', 2, newId), list);        // missing id
});

test('mergeCards joins a card with the next and removes one', () => {
  const list = [card('c1', 'top', true), card('c2', 'bottom', false), card('c3', 'x')];
  const out = mergeCards(list, 'c1');
  assert.equal(out.length, 2);
  assert.equal(out[0].text, 'top\nbottom');
  assert.equal(out[0].continued, false); // inherits the second card's flag
  assert.ok(allIdsUnique(out));
});

test('mergeCards is a no-op on the last card', () => {
  const list = [card('c1', 'only')];
  assert.equal(mergeCards(list, 'c1'), list);
});

test('addCardAfter inserts a blank card after the target', () => {
  const list = [card('c1', 'a'), card('c2', 'b')];
  const newId = makeIdFactory(maxUid(list)); // -> c3
  const out = addCardAfter(list, 'c1', newId);
  assert.deepEqual(ids(out), ['c1', 'c3', 'c2']);
  assert.equal(out[1].text, '');
  assert.ok(allIdsUnique(out));
});

test('deleteCard removes only the target', () => {
  const list = [card('c1', 'a'), card('c2', 'b'), card('c3', 'c')];
  assert.deepEqual(ids(deleteCard(list, 'c2')), ['c1', 'c3']);
});

test('groupSections rebuilds sections from continued-chains', () => {
  // Section 1 spans c1->c2 (c1 continued), section 2 is c3 alone.
  const list = [
    card('c1', 'line1', true, 'OPENING'),
    card('c2', 'line2', false, 'OPENING'),
    card('c3', 'solo', false, 'CLOSING'),
  ];
  const groups = groupSections(list);
  assert.equal(groups.length, 2);
  assert.deepEqual(groups[0], { title: 'OPENING', text: 'line1\nline2' });
  assert.deepEqual(groups[1], { title: 'CLOSING', text: 'solo' });
});

test('groupSections treats duplicate-titled but separate sections distinctly', () => {
  const list = [
    card('c1', 'a', false, 'INTERACTION'),
    card('c2', 'b', false, 'INTERACTION'),
  ];
  // Neither is continued, so they are two independent sections, not merged.
  assert.equal(groupSections(list).length, 2);
});
ndependent sections, not merged.
  assert.equal(groupSections(list).length, 2);
});
