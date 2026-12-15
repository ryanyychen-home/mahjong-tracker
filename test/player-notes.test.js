import { test } from 'node:test';
import assert from 'node:assert/strict';
import { playerNotes, playerNoteCloud } from '../public/player-notes.js';

test('player notes retain session results, include active notes and zero, and sort newest first', () => {
  const session = (id, date, points, note, extra = {}) => ({
    id,
    date,
    status: 'settled',
    participants: [
      { id: 'a', points, rounds: 2, note },
      { id: 'b', points: 100, note: 'other' },
    ],
    ...extra,
  });
  const sessions = [
    session('old', '2026-11-01', 500, 'old note'),
    session('a', '2026-12-01', 0, 'even'),
    session('b', '2026-12-01', -100, 'ongoing', { status: 'active' }),
    session('blank', '2026-12-02', 100, '  '),
    session('missing', '2026-12-02', null, 'not submitted'),
    session('deleted', '2026-12-02', 100, 'removed', { deleted_at: '2026-12-03' }),
  ];
  const notes = playerNotes(sessions, 'a');
  assert.deepEqual(
    notes.map(({ session }) => session.id),
    ['b', 'a', 'old'],
  );
  assert.deepEqual(
    notes.map(({ result }) => result.points),
    [-100, 0, 500],
  );
  assert.equal(notes[0].result.note, 'ongoing');
  assert.equal(sessions[0].id, 'old');
  assert.deepEqual(playerNotes(sessions, 'missing-player'), []);
});

test('note bubbles escape user text and pair each note with its session link and exact result', () => {
  const html = playerNoteCloud(
    [
      {
        id: 'session',
        date: '2026-12-01',
        title: '<script>title</script>',
        status: 'active',
        multiplier_units: 2500,
        participants: [{ id: 'a', points: -100, rounds: 2, note: '<img src=x>\nHello' }],
      },
    ],
    'a',
    { amount: String },
  );
  assert.match(html, /<details class="player-note-section"/);
  assert.doesNotMatch(html, /<details class="player-note-section"[^>]*\bopen\b/);
  assert.match(html, /<summary class="section-head">/);
  assert.match(html, /href="\/sessions\/session"/);
  assert.match(html, /&lt;img src=x&gt;\nHello/);
  assert.match(html, /&lt;script&gt;title&lt;\/script&gt;/);
  assert.match(html, /-100 點/);
  assert.match(html, /−\$0\.25/);
  assert.match(html, /2 將/);
  assert.match(html, /進行中/);
  assert.doesNotMatch(html, /<img|<script/);
  assert.match(playerNoteCloud([], 'a', { amount: String }), /還沒有留下心得/);
});
