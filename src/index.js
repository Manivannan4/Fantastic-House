require('dotenv').config();
const dns = require('dns');
dns.setServers(['8.8.8.8', '1.1.1.1']);
const express = require('express');
const cors = require('cors');
const mongoose = require('mongoose');
const cron = require('node-cron');

const authRoutes = require('./routes/auth');
const houseRoutes = require('./routes/house');
const taskRoutes = require('./routes/tasks');
const swapRoutes = require('./routes/swaps');
const analyticsRoutes = require('./routes/analytics');
const notificationRoutes = require('./routes/notifications');

const Task = require('./models/Task');
const House = require('./models/House');
const { getCurrentAssignee } = require('./services/rotationEngine');
const { notifyUsers } = require('./services/notificationService');

const app = express();
app.use(cors());
app.use(express.json());

app.get('/health', (_req, res) => {
  res.json({ ok: true, service: 'fantastic-house-api', time: new Date().toISOString() });
});

app.use('/api/auth', authRoutes);
app.use('/api/house', houseRoutes);
app.use('/api/tasks', taskRoutes);
app.use('/api/swaps', swapRoutes);
app.use('/api/analytics', analyticsRoutes);
app.use('/api/notifications', notificationRoutes);

// Daily morning reminder at 8:00 AM server time
cron.schedule('0 8 * * *', async () => {
  try {
    if (mongoose.connection.readyState !== 1) return;
    const tasks = await Task.find({ isActive: true });
    for (const task of tasks) {
      const house = await House.findById(task.houseId).populate('members', 'isPaused');
      if (!house) continue;
      const pausedIds = house.members.filter((m) => m.isPaused).map((m) => String(m._id));
      const assigneeId = getCurrentAssignee(task, pausedIds);
      if (assigneeId) {
        await notifyUsers({
          houseId: task.houseId,
          userIds: [assigneeId],
          title: `Daily Reminder: ${task.title}`,
          body: `It's your turn for ${task.title} today.`,
          type: 'reminder',
        });
      }
    }
  } catch (err) {
    console.error('Daily reminder cron failed:', err.message);
  }
});

const PORT = process.env.PORT || 5000;
const MONGODB_URI = process.env.MONGODB_URI;

async function start() {
  if (!MONGODB_URI) {
    console.warn('Warning: MONGODB_URI not set. Set it in .env or Render env vars.');
  } else {
    await mongoose.connect(MONGODB_URI);
    console.log('Connected to MongoDB');
  }
  app.listen(PORT, () => {
    console.log(`Fantastic House API listening on port ${PORT}`);
  });
}

start().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
