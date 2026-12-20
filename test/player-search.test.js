import { test } from 'node:test';
import assert from 'node:assert/strict';
import { searchPlayers } from '../public/player-search.js';
import { playerNameKey } from '../public/player-name.js';

const names = (group) => group.map((player) => player.name);
const players = [
  'Ryan',
  'Ryan Chen',
  'Jeremy',
  'Sabrina',
  'Eric Hsu',
  'Pei',
  'Wei',
  'UU',
  'Christopher',
  '阿明',
  '阿名',
].map((name, i) => ({ id: String(i), name }));

test('normalization and match groups prioritize exact names over substrings and typos', () => {
  const results = searchPlayers(players, ' ＲＹＡＮ ');
  assert.deepEqual(names(results.exact), ['Ryan']);
  assert.deepEqual(names(results.partial), ['Ryan Chen']);
  assert.equal(results.canCreate, false);
  assert.deepEqual(names(searchPlayers(players, '  ERIC   HSU  ').exact), ['Eric Hsu']);
  assert.deepEqual(names(searchPlayers(players, 'erichsu').exact), ['Eric Hsu']);
  assert.deepEqual(searchPlayers(players).partial, players);
});

test('short Latin names allow one replacement, omission, insertion or adjacent swap', () => {
  for (const [query, expected] of [
    ['Rian', 'Ryan'],
    ['Ryn', 'Ryan'],
    ['Ryann', 'Ryan'],
    ['Ryna', 'Ryan'],
    ['Jeramy', 'Jeremy'],
    ['Sabrna', 'Sabrina'],
    ['Erci', 'Eric Hsu'],
  ]) {
    const result = searchPlayers(players, query);
    assert.ok(names(result.approximate).includes(expected), query);
    assert.equal(result.canCreate, true, `${query} can still be a distinct new player`);
  }
  assert.deepEqual(names(searchPlayers(players, 'Pei').approximate), ['Wei']);
  assert.deepEqual(searchPlayers(players, 'Xxan').approximate, []);
});

test('long names allow two typos while shorter names stay limited to one', () => {
  assert.deepEqual(names(searchPlayers(players, 'Chrastophar').approximate), ['Christopher']);
  assert.deepEqual(searchPlayers(players, 'Xxrastophar').approximate, []);
  assert.deepEqual(searchPlayers(players, 'Sxbrxna').approximate, []);
  assert.deepEqual(searchPlayers(players, 'x'.repeat(1000)).approximate, []);
});

test('short queries and Chinese queries never use fuzzy guesses or phonetic guesses', () => {
  for (const query of ['U', 'UV', 'Pi', '阿民', 'aming'])
    assert.deepEqual(searchPlayers(players, query).approximate, [], query);
  assert.deepEqual(names(searchPlayers(players, '阿明').exact), ['阿明']);
  assert.deepEqual(names(searchPlayers(players, '阿').partial), ['阿明', '阿名']);
  assert.deepEqual(names(searchPlayers(players, '阿明').approximate), []);
  assert.equal(searchPlayers(players, '超過十二個字的名字不應該允許建立新玩家').canCreate, false);
});

test('nearby results sort by distance and stay deterministic without mutating identities or input order', () => {
  const source = ['Christopher', 'Chrastopher', '阿明'].map((name, i) => ({ id: String(i), name }));
  const before = structuredClone(source);
  assert.deepEqual(names(searchPlayers(source, 'Chrastophar').approximate), [
    'Chrastopher',
    'Christopher',
  ]);
  assert.deepEqual(source, before);
  assert.notEqual(playerNameKey('Ryan'), playerNameKey('Rian'));
  assert.notEqual(playerNameKey('Eric Hsu'), playerNameKey('EricHsu'));
});
