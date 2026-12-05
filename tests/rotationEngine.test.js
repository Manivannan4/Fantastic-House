const test = require('node:test');
const assert = require('node:assert/strict');
const {
  getCurrentAssignee,
  completeCurrentTurn,
  markPendingTurn,
  completePendingTurn,
} = require('../src/services/rotationEngine');

test('normal rotation cycles A -> B -> C -> A', () => {
  const task = { rotationOrder: ['A', 'B', 'C'], currentIndex: 0, pendingQueue: [] };
  assert.equal(getCurrentAssignee(task), 'A');

  const r1 = completeCurrentTurn(task, 'A');
  assert.equal(r1.status, 'completed');
  assert.equal(getCurrentAssignee(task), 'B');

  completeCurrentTurn(task, 'B');
  assert.equal(getCurrentAssignee(task), 'C');

  completeCurrentTurn(task, 'C');
  assert.equal(getCurrentAssignee(task), 'A');
});

test('marking pending lets next person cover, and completing pending flexes schedule forward', () => {
  const task = { rotationOrder: ['A', 'B', 'C'], currentIndex: 0, pendingQueue: [] };

  // 1. A misses turn -> marked pending with reason -> B steps in
  const pendingRes = markPendingTurn(task, 'Out of town');
  assert.equal(pendingRes.missedUserId, 'A');
  assert.equal(pendingRes.nextAssigneeId, 'B');
  assert.equal(task.pendingQueue.length, 1);

  // 2. B covers and completes that turn -> C is now scheduled next
  const coverRes = completeCurrentTurn(task, 'B');
  assert.equal(coverRes.scheduledUserId, 'B');
  assert.equal(coverRes.status, 'completed');
  assert.equal(getCurrentAssignee(task), 'C');

  // 3. A returns and completes their pending task -> C flexes forward to A (or next cycle)
  const resolved = completePendingTurn(task, 'A');
  assert.equal(resolved.resolvedEntry.userId, 'A');
  assert.equal(resolved.shiftedUserId, 'C');
  assert.equal(task.pendingQueue.length, 0);
  assert.equal(getCurrentAssignee(task), 'A');
});

test('covering someone else turn records status as covered', () => {
  const task = { rotationOrder: ['A', 'B', 'C'], currentIndex: 0, pendingQueue: [] };
  const res = completeCurrentTurn(task, 'C');
  assert.equal(res.scheduledUserId, 'A');
  assert.equal(res.actedByUserId, 'C');
  assert.equal(res.status, 'covered');
  assert.equal(getCurrentAssignee(task), 'B');
});

test('paused members are skipped in rotation', () => {
  const task = { rotationOrder: ['A', 'B', 'C'], currentIndex: 1, pendingQueue: [] };
  // B is paused, so active rotation is ['A', 'C']; index 1 => 'C'
  assert.equal(getCurrentAssignee(task, ['B']), 'C');
});
