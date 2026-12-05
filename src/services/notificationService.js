const Notification = require('../models/Notification');
const User = require('../models/User');

/**
 * Creates an in-app notification and optionally dispatches an FCM push
 * if FCM_SERVER_KEY is configured and the target user has an fcmToken.
 */
async function notifyUsers({ houseId, userIds, title, body, type = 'system' }) {
  const uniqueIds = [...new Set(userIds.map(String))];
  if (uniqueIds.length === 0) return;

  const docs = uniqueIds.map((userId) => ({
    houseId,
    userId,
    title,
    body,
    type,
  }));
  await Notification.insertMany(docs);

  const fcmKey = process.env.FCM_SERVER_KEY;
  if (!fcmKey) return;

  const users = await User.find({ _id: { $in: uniqueIds }, fcmToken: { $ne: '' } }).select('fcmToken');
  for (const user of users) {
    try {
      await fetch('https://fcm.googleapis.com/fcm/send', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `key=${fcmKey}`,
        },
        body: JSON.stringify({
          to: user.fcmToken,
          notification: { title, body },
          data: { type, houseId: String(houseId) },
        }),
      });
    } catch (err) {
      console.warn('FCM push failed:', err.message);
    }
  }
}

module.exports = { notifyUsers };
