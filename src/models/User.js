const mongoose = require('mongoose');

const userSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true },
    phone: { type: String, required: true, unique: true, trim: true },
    pinHash: { type: String, required: true },
    houseId: { type: mongoose.Schema.Types.ObjectId, ref: 'House', default: null },
    isPaused: { type: Boolean, default: false },
    fcmToken: { type: String, default: '' },
  },
  { timestamps: true }
);

module.exports = mongoose.model('User', userSchema);
