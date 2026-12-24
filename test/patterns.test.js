import assert from 'node:assert/strict';
import { test } from 'node:test';
import '../extension/lib/patterns.js';

const { findCount, parseDuration, HOLD, URGENT } = globalThis.NoHurry;

test('reads the time left in many shapes', () => {
  for (const [text, seconds] of [
    ['15:00', 900], ['02:14:09', 8049], ['1:02:03:04', 93784], ['2d 03:00:01', 183601],
    ['2 h 5 m 10 s', 7510], ['09 hrs 14 mins 22 secs', 33262], ['1 day 2 hours', 93600],
    ['02 Hours 14 Minutes 09 Seconds', 8049], ['02 : 14 : 09', 8049], ['0 2 : 1 4 : 0 9', 8049],
    ['02 14 09', 8049], ['Ends in 9 minutes 59 seconds!', 599],
  ]) assert.equal(parseDuration(text)?.seconds, seconds, text);
});

test('knows a timer without seconds', () => {
  assert.equal(parseDuration('2h 15m').smallest, 60);
  assert.equal(parseDuration('2h 15m 3s').smallest, 1);
});

test('leaves other numbers alone', () => {
  for (const text of ['Open until 9:30 PM', '$12.99', '40% off', '4.8 (1,204 reviews)', 'Size 10 12 14', 'Call 555 0199', '2 min read', 'Model 12:34:56:78:90']) {
    assert.equal(parseDuration(text), null, text);
  }
});

test('finds counts', () => {
  for (const [text, kind, value] of [
    ['23 people are viewing this right now', 'viewers', 23],
    ['14 other shoppers are currently looking at this', 'viewers', 14],
    ['1,204 people viewing', 'viewers', 1204],
    ['8 viewing now', 'viewers', 8],
    ['Viewed by 31 people today', 'viewers', 31],
    ['In 12 carts', 'carts', 12],
    ['7 people have this in their cart', 'carts', 7],
    ['Hurry, only 3 left!', 'stock', 3],
    ['Only 2 rooms left at this price', 'stock', 2],
    ['Only 5 in stock', 'stock', 5],
    ['4 left in stock', 'stock', 4],
    ['118 sold in the last 24 hours', 'sold', 118],
    ['56 people bought this in the past week', 'sold', 56],
  ]) assert.deepEqual([findCount(text)?.kind, findCount(text)?.value], [kind, value], text);
});

test('does not take ordinary sentences for counts', () => {
  for (const text of ['Serves 4 people', 'Rated by 23 people', 'Only 5 minutes from the station', '2 for 1', 'Over 300 people work here', 'Turn left after 3 blocks']) {
    assert.equal(findCount(text), null, text);
  }
});

test('tells offers from personal holds', () => {
  assert.ok(URGENT.test('Sale ends in'));
  assert.ok(!URGENT.test('Song 3 of 12'));
  assert.ok(HOLD.test('Your cart is reserved for'));
  assert.ok(!HOLD.test('Flash sale ends in'));
});
