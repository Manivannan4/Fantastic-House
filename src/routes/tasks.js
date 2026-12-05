const express = require('express');
const Task = require('../models/Task');
const TaskLog = require('../models/TaskLog');
const House = require('../models/House');
const User = require('../models/User');
const auth = require('../middleware/auth');
const {
  getCurrentAssignee,
  getNextAssignee,
  completeCurrentTurn,
  markPendingTurn,
  completePendingTurn,
} = require('../services/rotationEngine');
const { notifyUsers } = require('../services/notificationService');

const router = express.Router();

async function getHouseContext(houseId) {
  const house = await House.findById(houseId).populate('members', 'name phone isPaused');
  if (!house) return { house: null, pausedIds: [] };
  const pausedIds = house.members.filter((m) => m.isPaused).map((m) => String(m._id));
  return { house, pausedIds };
}

function enrichTask(task, pausedIds) {
  const obj = task.toObject();
  obj.currentAssigneeId = getCurrentAssignee(obj, pausedIds);
  obj.nextAssigneeId = getNextAssignee(obj, pausedIds);
  return obj;
}

router.get('/', auth, async (req, res) => {
  try {
    if (!req.user.houseId) return res.json({ tasks: [] });
    const { pausedIds } = await getHouseContext(req.user.houseId);
    const tasks = await Task.find({ houseId: req.user.houseId, isActive: true }).sort({ createdAt: 1 });
    res.json({ tasks: tasks.map((t) => enrichTask(t, pausedIds)) });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

router.post('/', auth, async (req, res) => {
  try {
    if (!req.user.houseId) {
      return res.status(400).json({ error: 'Join or create a house first' });
    }
    const {
      title,
      category,
      frequencyType,
      intervalDays,
      weekDays,
      timeSlots,
      rotationOrder,
    } = req.body;

    if (!title || !String(title).trim()) {
      return res.status(400).json({ error: 'Task title is required' });
    }

    const { house, pausedIds } = await getHouseContext(req.user.houseId);
    const order =
      Array.isArray(rotationOrder) && rotationOrder.length > 0
        ? rotationOrder
        : house.members.map((m) => m._id);

    const task = await Task.create({
      houseId: req.user.houseId,
      title: String(title).trim(),
      category: category || 'custom',
      frequencyType: frequencyType || 'daily',
      intervalDays: intervalDays || 1,
      weekDays: Array.isArray(weekDays) ? weekDays : [],
      timeSlots: Array.isArray(timeSlots) ? timeSlots : [],
      rotationOrder: order,
    });

    res.status(201).json({ task: enrichTask(task, pausedIds) });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

router.patch('/:id', auth, async (req, res) => {
  try {
    const task = await Task.findOne({ _id: req.params.id, houseId: req.user.houseId });
    if (!task) return res.status(404).json({ error: 'Task not found' });

    const allowed = ['title', 'category', 'frequencyType', 'intervalDays', 'weekDays', 'timeSlots', 'rotationOrder', 'isActive'];
    for (const key of allowed) {
      if (req.body[key] !== undefined) {
        task[key] = req.body[key];
      }
    }
    await task.save();
    const { pausedIds } = await getHouseContext(req.user.houseId);
    res.json({ task: enrichTask(task, pausedIds) });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

router.delete('/:id', auth, async (req, res) => {
  try {
    const task = await Task.findOneAndDelete({ _id: req.params.id, houseId: req.user.houseId });
    if (!task) return res.status(404).json({ error: 'Task not found' });
    res.json({ ok: true });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

router.post('/:id/complete', auth, async (req, res) => {
  try {
    const task = await Task.findOne({ _id: req.params.id, houseId: req.user.houseId });
    if (!task) return res.status(404).json({ error: 'Task not found' });

    const { house, pausedIds } = await getHouseContext(req.user.houseId);
    const result = completeCurrentTurn(task, req.user._id, pausedIds);
    await task.save();

    await TaskLog.create({
      houseId: req.user.houseId,
      taskId: task._id,
      scheduledUserId: result.scheduledUserId,
      actedByUserId: result.actedByUserId,
      status: result.status,
    });

    if (result.nextAssigneeId) {
      await notifyUsers({
        houseId: req.user.houseId,
        userIds: [result.nextAssigneeId],
        title: `Your turn next: ${task.title}`,
        body: `${req.user.name} completed ${task.title}. You're up next!`,
        type: 'completed',
      });
    }

    res.json({ task: enrichTask(task, pausedIds), logStatus: result.status });
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

router.post('/:id/pending', auth, async (req, res) => {
  try {
    const { reason } = req.body;
    const task = await Task.findOne({ _id: req.params.id, houseId: req.user.houseId });
    if (!task) return res.status(404).json({ error: 'Task not found' });

    const { pausedIds } = await getHouseContext(req.user.houseId);
    const result = markPendingTurn(task, reason, pausedIds);
    await task.save();

    await TaskLog.create({
      houseId: req.user.houseId,
      taskId: task._id,
      scheduledUserId: result.missedUserId,
      actedByUserId: req.user._id,
      status: 'pending',
      reason: result.reason,
    });

    const missedUser = await User.findById(result.missedUserId).select('name');
    if (result.nextAssigneeId) {
      await notifyUsers({
        houseId: req.user.houseId,
        userIds: [result.nextAssigneeId],
        title: `Cover needed: ${task.title}`,
        body: `${missedUser?.name || 'Roommate'} marked ${task.title} pending (${result.reason}). Please cover this turn.`,
        type: 'pending',
      });
    }

    res.json({ task: enrichTask(task, pausedIds) });
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

router.post('/:id/complete-pending', auth, async (req, res) => {
  try {
    const targetUserId = req.body.userId || req.user._id;
    const task = await Task.findOne({ _id: req.params.id, houseId: req.user.houseId });
    if (!task) return res.status(404).json({ error: 'Task not found' });

    const { pausedIds } = await getHouseContext(req.user.houseId);
    const result = completePendingTurn(task, targetUserId, pausedIds);
    await task.save();

    await TaskLog.create({
      houseId: req.user.houseId,
      taskId: task._id,
      scheduledUserId: targetUserId,
      actedByUserId: req.user._id,
      status: 'pending_resolved',
      reason: result.resolvedEntry.reason,
      shiftedNextUserId: result.shiftedUserId,
    });

    if (result.shiftedUserId) {
      await notifyUsers({
        houseId: req.user.houseId,
        userIds: [result.shiftedUserId],
        title: `Schedule flexed: ${task.title}`,
        body: `${req.user.name} completed their pending ${task.title}, so your turn shifted forward one step.`,
        type: 'completed',
      });
    }

    res.json({
      task: enrichTask(task, pausedIds),
      shiftedUserId: result.shiftedUserId,
    });
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

module.exports = router;
