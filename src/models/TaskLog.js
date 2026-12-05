const mongoose = require('mongoose');

const taskLogSchema = new mongoose.Schema(
  {
    houseId: { type: mongoose.Schema.Types.ObjectId, ref: 'House', required: true, index: true },
    taskId: { type: mongoose.Schema.Types.ObjectId, ref: 'Task', required: true, index: true },
    scheduledUserId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    actedByUserId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    status: {
      type: String,
      enum: ['completed', 'pending', 'covered', 'pending_resolved'],
      required: true,
    },
    reason: { type: String, default: '', trim: true },
    shiftedNextUserId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    cycleDate: { type: Date, default: Date.now },
  },
  { timestamps: true }
);

module.exports = mongoose.model('TaskLog', taskLogSchema);
