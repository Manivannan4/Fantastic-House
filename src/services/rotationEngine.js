/**
 * Pure rotation & pending-catchup engine for Fantastic House.
 * Works with string IDs or Mongoose ObjectIds (converted via String(id)).
 */

function toIdStr(id) {
  return id == null ? null : String(id);
}

function getActiveRotation(rotationOrder = [], pausedUserIds = []) {
  const paused = new Set(pausedUserIds.map(toIdStr));
  const active = rotationOrder.map(toIdStr).filter((id) => !paused.has(id));
  return active.length > 0 ? active : rotationOrder.map(toIdStr);
}

function getCurrentAssignee(task, pausedUserIds = []) {
  const active = getActiveRotation(task.rotationOrder, pausedUserIds);
  if (active.length === 0) return null;
  if (task.overrideNextUserId) {
    return toIdStr(task.overrideNextUserId);
  }
  const idx = ((task.currentIndex || 0) % active.length + active.length) % active.length;
  return active[idx];
}

function getNextAssignee(task, pausedUserIds = []) {
  const active = getActiveRotation(task.rotationOrder, pausedUserIds);
  if (active.length === 0) return null;
  const idx = ((task.currentIndex || 0) + 1) % active.length;
  return active[idx];
}

function computeNextDueDate(task, fromDate = new Date()) {
  const next = new Date(fromDate);
  const freq = task.frequencyType || 'daily';

  if (freq === 'daily') {
    next.setDate(next.getDate() + 1);
    return next;
  }
  if (freq === 'interval') {
    next.setDate(next.getDate() + Math.max(1, task.intervalDays || 1));
    return next;
  }
  if (freq === 'weekly') {
    const days = Array.isArray(task.weekDays) && task.weekDays.length > 0 ? task.weekDays : null;
    if (!days) {
      next.setDate(next.getDate() + 7);
      return next;
    }
    for (let offset = 1; offset <= 7; offset++) {
      const candidate = new Date(fromDate);
      candidate.setDate(candidate.getDate() + offset);
      if (days.includes(candidate.getDay())) {
        return candidate;
      }
    }
    next.setDate(next.getDate() + 7);
    return next;
  }
  if (freq === 'monthly') {
    next.setMonth(next.getMonth() + 1);
    return next;
  }
  next.setDate(next.getDate() + 1);
  return next;
}

function advanceIndex(task, pausedUserIds = []) {
  const active = getActiveRotation(task.rotationOrder, pausedUserIds);
  if (active.length === 0) return;
  if (task.overrideNextUserId) {
    task.overrideNextUserId = null;
  } else {
    task.currentIndex = ((task.currentIndex || 0) + 1) % active.length;
  }
}

function completeCurrentTurn(task, actingUserId, pausedUserIds = [], now = new Date()) {
  const scheduledUserId = getCurrentAssignee(task, pausedUserIds);
  const actedBy = toIdStr(actingUserId);
  if (!scheduledUserId) {
    throw new Error('Task has no members in rotation');
  }
  const status = actedBy === scheduledUserId ? 'completed' : 'covered';
  advanceIndex(task, pausedUserIds);
  task.lastCompletedAt = now;
  task.nextDueDate = computeNextDueDate(task, now);
  return {
    scheduledUserId,
    actedByUserId: actedBy,
    status,
    nextAssigneeId: getCurrentAssignee(task, pausedUserIds),
  };
}

function markPendingTurn(task, reason, pausedUserIds = [], now = new Date()) {
  const missedUserId = getCurrentAssignee(task, pausedUserIds);
  if (!missedUserId) {
    throw new Error('Task has no members in rotation');
  }
  if (!reason || !String(reason).trim()) {
    throw new Error('A reason is required when marking a task pending');
  }
  task.pendingQueue = task.pendingQueue || [];
  task.pendingQueue.push({
    userId: missedUserId,
    reason: String(reason).trim(),
    missedAt: now,
  });
  // Next scheduled person steps in for the current cycle
  advanceIndex(task, pausedUserIds);
  return {
    missedUserId,
    reason: String(reason).trim(),
    nextAssigneeId: getCurrentAssignee(task, pausedUserIds),
  };
}

function completePendingTurn(task, userId, pausedUserIds = [], now = new Date()) {
  const targetId = toIdStr(userId);
  task.pendingQueue = task.pendingQueue || [];
  const idx = task.pendingQueue.findIndex((entry) => toIdStr(entry.userId) === targetId);
  if (idx === -1) {
    throw new Error('No pending task found for this user');
  }
  const [resolvedEntry] = task.pendingQueue.splice(idx, 1);
  // The person currently scheduled flexes one step forward because this pending
  // completion satisfies the current/upcoming cycle.
  const shiftedUserId = getCurrentAssignee(task, pausedUserIds);
  advanceIndex(task, pausedUserIds);
  task.lastCompletedAt = now;
  task.nextDueDate = computeNextDueDate(task, now);

  return {
    resolvedEntry,
    shiftedUserId,
    newNextAssigneeId: getCurrentAssignee(task, pausedUserIds),
  };
}

module.exports = {
  getActiveRotation,
  getCurrentAssignee,
  getNextAssignee,
  computeNextDueDate,
  completeCurrentTurn,
  markPendingTurn,
  completePendingTurn,
};
