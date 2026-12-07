import test from 'node:test';
import assert from 'node:assert/strict';
import { emptyCounters, addCounter, browseCounter, changeCounter, restoreCounters, editCounter, moveCounter, orderedCounters, parseGoal, toggleFavorite } from '../src/custom-counter.mjs';
import { initialState, restoreState } from '../src/core.mjs';

test('Independent custom counts survive saving and restoration; reset affects only the chosen dhikr', () => {
  const state = initialState();
  state.sessions['2026-10-05:morning'] = { counts: {}, selected: null, history: [] };
  let counters = addCounter(emptyCounters(), 'one', '  سبحان الله  ');
  for (let i = 0; i < 157; i++) counters = changeCounter(counters, 'one', 'increment');
  counters = addCounter(counters, 'two', 'الحمد لله');
  counters = changeCounter(counters, 'two', 'increment');
  state.customCounters = counters;
  const restored = restoreState(JSON.parse(JSON.stringify(state)), []);
  assert.deepEqual(restored.customCounters.entries.map(item => item.count), [157, 1]);
  assert.equal(restored.customCounters.selected, 'two');
  assert.equal(restored.customCounters.entries[0].text, 'سبحان الله');
  const reset = changeCounter(restored.customCounters, 'one', 'reset');
  assert.deepEqual(reset.entries.map(item => item.count), [0, 1]);
  assert.equal(restored.customCounters.entries[0].count, 157);
  const edited = editCounter(restored.customCounters, 'one', 'ذكر معدّل');
  assert.equal(edited.entries[0].count, 157);
  assert.equal(edited.selected, 'two');
  assert.equal(edited.entries[0].text, 'ذكر معدّل');
  assert.deepEqual(Object.keys(restored.sessions), ['2026-10-05:morning']);
});

test('goals accept Arabic digits, preserve counts across edits and do not cap or reset counts', () => {
  assert.equal(parseGoal(' ٣٣ '), 33);
  assert.equal(parseGoal('۱۰۰'), 100);
  assert.equal(parseGoal(''), null);
  for (const value of ['0', '-1', '1.5', '1e3', '1000001', 'ذكر']) assert.throws(() => parseGoal(value));
  let counters = addCounter(emptyCounters(), 'one', 'سبحان الله', { goal: 2 });
  for (let i = 0; i < 3; i++) counters = changeCounter(counters, 'one', 'increment');
  assert.equal(counters.entries[0].count, 3);
  counters = editCounter(counters, 'one', 'سبحان الله وبحمده', { goal: 100 });
  counters = toggleFavorite(counters, 'one');
  const restored = restoreCounters(JSON.parse(JSON.stringify(counters)));
  assert.deepEqual(restored, counters);
  assert.equal(restored.entries[0].count, 3);
  assert.equal(restored.entries[0].goal, 100);
  assert.equal(changeCounter(restored, 'one', 'reset').entries[0].goal, 100);
});

test('favorite ordering, manual ordering and browsing survive restoration without changing counts', () => {
  let counters = emptyCounters();
  for (const id of ['a', 'b', 'c', 'd']) counters = addCounter(counters, id, id);
  counters = changeCounter(counters, 'c', 'increment');
  for (const id of ['b', 'd']) counters = toggleFavorite(counters, id);
  assert.deepEqual(orderedCounters(counters).map(item => item.id), ['b', 'd', 'a', 'c']);
  counters = moveCounter(counters, 'd', -1);
  counters = moveCounter(counters, 'c', -1);
  counters = restoreCounters(JSON.parse(JSON.stringify(counters)));
  assert.deepEqual(orderedCounters(counters).map(item => item.id), ['d', 'b', 'c', 'a']);
  assert.equal(counters.entries.find(item => item.id === 'c').count, 1);
  assert.equal(browseCounter(counters, 1).selected, 'b');
  assert.equal(browseCounter(counters, -1).selected, 'a');
  assert.deepEqual(moveCounter(counters, 'd', -1), counters);
});

test('Old saves migrate safely and invalid counters cannot break restoration', () => {
  const legacy = initialState();
  delete legacy.customCounters;
  assert.deepEqual(restoreState(legacy, []).customCounters, emptyCounters());
  assert.equal(addCounter(emptyCounters(), 'empty', '   ').entries.length, 0);
  const counters = restoreCounters({ selected: 'missing', entries: [null, { id: 'a', text: 'ذكر', count: -5 }, { id: 'a', text: 'duplicate', count: 3 }, { id: 'b', text: 'ذكر آخر', count: 10000 }] });
  assert.equal(counters.selected, 'a');
  assert.deepEqual(counters.entries.map(item => item.count), [0, 10000]);
  assert.deepEqual(restoreCounters(counters), counters);
});
