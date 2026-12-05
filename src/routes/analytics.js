const express = require('express');
const Task = require('../models/Task');
const TaskLog = require('../models/TaskLog');
const House = require('../models/House');
const auth = require('../middleware/auth');

const router = express.Router();

router.get('/', auth, async (req, res) => {
  try {
    if (!req.user.houseId) {
      return res.json({ taskAnalytics: [], memberFairness: [], recentLogs: [] });
    }

    const [house, tasks, logs] = await Promise.all([
      House.findById(req.user.houseId).populate('members', 'name phone isPaused'),
      Task.find({ houseId: req.user.houseId, isActive: true }),
      TaskLog.find({ houseId: req.user.houseId })
        .populate('scheduledUserId', 'name')
        .populate('actedByUserId', 'name')
        .populate('taskId', 'title category')
        .sort({ createdAt: -1 })
        .limit(200),
    ]);

    const taskAnalytics = tasks.map((task) => {
      const taskLogs = logs.filter((l) => String(l.taskId?._id || l.taskId) === String(task._id));
      const completed = taskLogs.filter((l) => l.status === 'completed' || l.status === 'pending_resolved').length;
      const covered = taskLogs.filter((l) => l.status === 'covered').length;
      const pending = taskLogs.filter((l) => l.status === 'pending').length;
      const total = completed + covered + pending;
      const completionRate = total > 0 ? Math.round(((completed + covered) / total) * 100) : 100;
      const recentReasons = taskLogs
        .filter((l) => l.status === 'pending' && l.reason)
        .slice(0, 5)
        .map((l) => ({
          userName: l.scheduledUserId?.name || 'Roommate',
          reason: l.reason,
          date: l.createdAt,
        }));

      return {
        taskId: task._id,
        title: task.title,
        category: task.category,
        completed,
        covered,
        pending,
        openPendingCount: task.pendingQueue.length,
        completionRate,
        recentReasons,
      };
    });

    const members = house ? house.members : [];
    const memberFairness = members.map((member) => {
      const mId = String(member._id);
      const completedCount = logs.filter(
        (l) =>
          String(l.actedByUserId?._id || l.actedByUserId) === mId &&
          (l.status === 'completed' || l.status === 'pending_resolved')
      ).length;
      const coveredCount = logs.filter(
        (l) => String(l.actedByUserId?._id || l.actedByUserId) === mId && l.status === 'covered'
      ).length;
      const missedCount = logs.filter(
        (l) => String(l.scheduledUserId?._id || l.scheduledUserId) === mId && l.status === 'pending'
      ).length;
      const openPendingOwed = tasks.reduce(
        (sum, t) => sum + t.pendingQueue.filter((p) => String(p.userId) === mId).length,
        0
      );

      return {
        userId: member._id,
        name: member.name,
        isPaused: member.isPaused,
        completedCount,
        coveredCount,
        missedCount,
        openPendingOwed,
      };
    });

    res.json({
      taskAnalytics,
      memberFairness,
      recentLogs: logs.slice(0, 25),
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

module.exports = router;
