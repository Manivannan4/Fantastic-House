const express = require('express');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const User = require('../models/User');
const auth = require('../middleware/auth');

const router = express.Router();

function signToken(userId) {
  return jwt.sign({ userId }, process.env.JWT_SECRET || 'dev_secret_key', {
    expiresIn: '30d',
  });
}

function normalizePhone(phone) {
  return String(phone || '').replace(/[\s\-()]/g, '');
}

router.post('/register', async (req, res) => {
  try {
    const { name, phone, pin } = req.body;
    const cleanPhone = normalizePhone(phone);
    if (!name || !cleanPhone) {
      return res.status(400).json({ error: 'Name and phone number are required' });
    }
    if (!/^\d{4}$/.test(String(pin || ''))) {
      return res.status(400).json({ error: 'PIN must be exactly 4 digits' });
    }

    const existing = await User.findOne({ phone: cleanPhone });
    if (existing) {
      return res.status(409).json({ error: 'Phone number is already registered' });
    }

    const pinHash = await bcrypt.hash(String(pin), 10);
    const user = await User.create({
      name: String(name).trim(),
      phone: cleanPhone,
      pinHash,
    });

    const token = signToken(user._id);
    res.status(201).json({
      token,
      user: {
        _id: user._id,
        name: user.name,
        phone: user.phone,
        houseId: user.houseId,
        isPaused: user.isPaused,
      },
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

router.post('/login', async (req, res) => {
  try {
    const { phone, pin } = req.body;
    const cleanPhone = normalizePhone(phone);
    if (!cleanPhone || !pin) {
      return res.status(400).json({ error: 'Phone and PIN are required' });
    }

    const user = await User.findOne({ phone: cleanPhone });
    if (!user) {
      return res.status(401).json({ error: 'Invalid phone number or PIN' });
    }

    const ok = await bcrypt.compare(String(pin), user.pinHash);
    if (!ok) {
      return res.status(401).json({ error: 'Invalid phone number or PIN' });
    }

    const token = signToken(user._id);
    res.json({
      token,
      user: {
        _id: user._id,
        name: user.name,
        phone: user.phone,
        houseId: user.houseId,
        isPaused: user.isPaused,
      },
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

router.get('/me', auth, (req, res) => {
  res.json({ user: req.user });
});

router.post('/fcm-token', auth, async (req, res) => {
  try {
    const { fcmToken } = req.body;
    req.user.fcmToken = String(fcmToken || '');
    await req.user.save();
    res.json({ ok: true });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

module.exports = router;
