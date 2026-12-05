const express = require('express');
const crypto = require('crypto');
const House = require('../models/House');
const User = require('../models/User');
const auth = require('../middleware/auth');

const router = express.Router();

function generateInviteCode() {
  return crypto.randomBytes(3).toString('hex').toUpperCase();
}

router.post('/create', auth, async (req, res) => {
  try {
    const { name } = req.body;
    if (!name || !String(name).trim()) {
      return res.status(400).json({ error: 'House name is required' });
    }

    let inviteCode = generateInviteCode();
    while (await House.findOne({ inviteCode })) {
      inviteCode = generateInviteCode();
    }

    const house = await House.create({
      name: String(name).trim(),
      inviteCode,
      createdBy: req.user._id,
      members: [req.user._id],
    });

    req.user.houseId = house._id;
    await req.user.save();

    const populated = await House.findById(house._id).populate('members', 'name phone isPaused');
    res.status(201).json({ house: populated });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

router.post('/join', auth, async (req, res) => {
  try {
    const { inviteCode } = req.body;
    const code = String(inviteCode || '').trim().toUpperCase();
    if (!code) {
      return res.status(400).json({ error: 'Invite code is required' });
    }

    const house = await House.findOne({ inviteCode: code });
    if (!house) {
      return res.status(404).json({ error: 'Invalid invite code' });
    }

    if (!house.members.some((m) => String(m) === String(req.user._id))) {
      house.members.push(req.user._id);
      await house.save();
    }

    req.user.houseId = house._id;
    await req.user.save();

    const populated = await House.findById(house._id).populate('members', 'name phone isPaused');
    res.json({ house: populated });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

router.get('/', auth, async (req, res) => {
  try {
    if (!req.user.houseId) {
      return res.json({ house: null });
    }
    const house = await House.findById(req.user.houseId).populate('members', 'name phone isPaused');
    res.json({ house });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

router.patch('/members/:memberId/pause', auth, async (req, res) => {
  try {
    const { isPaused } = req.body;
    const target = await User.findOne({
      _id: req.params.memberId,
      houseId: req.user.houseId,
    });
    if (!target) {
      return res.status(404).json({ error: 'Member not found in your house' });
    }
    target.isPaused = Boolean(isPaused);
    await target.save();
    res.json({
      member: {
        _id: target._id,
        name: target.name,
        phone: target.phone,
        isPaused: target.isPaused,
      },
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

module.exports = router;
