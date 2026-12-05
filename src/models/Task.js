const mongoose = require('mongoose');

const pendingEntrySchema = new mongoose.Schema(
  {
    userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    reason: { type: String, required: true, trim: true },
    missedAt: { type: Date, default: Date.now },
    coveredBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
  },
  { _id: true }
);

const taskSchema = new mongoose.Schema(
  {
    houseId: { type: mongoose.Schema.Types.ObjectId, ref: 'House', required: true, index: true },
    title: { type: String, required: true, trim: true },
    category: {
      type: String,
      enum: ['cooking', 'cleaning', 'toilet', 'trash', 'groceries', 'water', 'custom'],
      default: 'custom',
    },
    frequencyType: {
      type: String,
      enum: ['daily', 'interval', 'weekly', 'monthly'],
      default: 'daily',
    },
    intervalDays: { type: Number, default: 1, min: 1 },
    weekDays: [{ type: Number, min: 0, max: 6 }], // 0=Sun..6=Sat
    timeSlots: [{ type: String, trim: true }], // e.g. ["Morning", "Night"]
    rotationOrder: [{ type: mongoose.Schema.Types.ObjectId, ref: 'User' }],
    currentIndex: { type: Number, default: 0, min: 0 },
    // Override for next scheduled person (e.g. from an accepted swap)
    overrideNextUserId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    // Queue of missed turns that the respective user still owes
    pendingQueue: [pendingEntrySchema],
    lastCompletedAt: { type: Date, default: null },
    nextDueDate: { type: Date, default: Date.now },
    isActive: { type: Boolean, default: true },
  },
  { timestamps: true }
);

module.exports = mongoose.model('Task', taskSchema);
