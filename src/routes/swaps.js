const express = require('express');
const SwapRequest = require('../models/SwapRequest');
const Task = require('../models/Task');
const auth = require('../middleware/auth');
const { notifyUsers } = require('../services/notificationService');

const router = express.Router();

router.get('/', auth, async (req, res) => {
  try {
    if (!req.user.houseId) return res.json({ swaps: [] });
    const swaps = await SwapRequest.find({ houseId: req.user.houseId })
      .populate('taskId', 'title category')
      .populate('fromUserId', 'name')
      .populate('toUserId', 'name')
      .sort({ createdAt: -1 })
      .limit(50);
    res.json({ swaps });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

router.post('/', auth, async (req, res) => {
  try {
    const { taskId, toUserId, reason } = req.body;
    if (!taskId || !toUserId) {
      return res.status(400).json({ error: 'taskId and toUserId are required' });
    }
    const task = await Task.findOne({ _id: taskId, houseId: req.user.houseId });
    if (!task) return res.status(404).json({ error: 'Task not found' });

    const swap = await SwapRequest.create({
      houseId: req.user.houseId,
      taskId,
      fromUserId: req.user._id,
      toUserId,
      reason: String(reason || '').trim(),
    });

    await notifyUsers({
      houseId: req.user.houseId,
      userIds: [toUserId],
      title: `Swap request: ${task.title}`,
      body: `${req.user.name} wants to swap ${task.title}${reason ? ` (${reason})` : ''}.`,
      type: 'swap',
    });

    const populated = await SwapRequest.findById(swap._id)
      .populate('taskId', 'title category')
      .populate('fromUserId', 'name')
      .populate('toUserId', 'name');

    res.status(201).json({ swap: populated });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

router.post('/:id/respond', auth, async (req, res) => {
  try {
    const { action } = req.body; // 'accept' | 'reject'
    if (!['accept', 'reject'].includes(action)) {
      return res.status(400).json({ error: 'action must be accept or reject' });
    }

    const swap = await SwapRequest.findOne({
      _id: req.params.id,
      houseId: req.user.houseId,
      status: 'pending',
    });
    if (!swap) return res.status(404).json({ error: 'Pending swap request not found' });

    if (String(swap.toUserId) !== String(req.user._id)) {
      return res.status(403).json({ error: 'Only the target roommate can respond' });
    }

    swap.status = action === 'accept' ? 'accepted' : 'rejected';
    await swap.save();

    const task = await Task.findById(swap.taskId);
    if (action === 'accept' && task) {
      task.overrideNextUserId = swap.toUserId;
      await task.save();
    }

    await notifyUsers({
      houseId: req.user.houseId,
      userIds: [swap.fromUserId],
      title: `Swap ${swap.status}: ${task?.title || 'Task'}`,
      body: `${req.user.name} ${swap.status} your swap request.`,
      type: 'swap',
    });

    res.json({ swap });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

module.exports = router;
