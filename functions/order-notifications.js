import { createHash } from 'node:crypto';
import { HttpsError } from 'firebase-functions/v2/https';
import { logger } from 'firebase-functions';
import { isAdmin } from './admin-access.js';

const DEVICES = 'OrderPushDevices';
const RECEIPTS = 'OrderPushReceipts';
const HOUR = 3600_000;
const hash = value => createHash('sha256').update(value).digest('hex');
const expiredCodes = new Set(['messaging/invalid-registration-token', 'messaging/registration-token-not-registered']);

// Only the Functions runtime accesses these collections. Never accept a recipient UID from the client.
export async function registerDevice(db, request) {
  const uid = request.auth?.uid;
  if (!uid) throw new HttpsError('unauthenticated', 'سجّل الدخول أولاً');
  if (!isAdmin(uid)) throw new HttpsError('permission-denied', 'هذا الحساب غير مخوّل بالإدارة');
  const { deviceId, token, action } = request.data || {};
  if (typeof deviceId !== 'string' || !/^[a-f0-9]{32}$/.test(deviceId)) {
    throw new HttpsError('invalid-argument', 'معرّف الجهاز غير صالح');
  }
  const ref = db.collection(DEVICES).doc(hash(deviceId));
  if (action === 'remove') {
    await db.runTransaction(async tx => {
      const old = await tx.get(ref);
      if (old.get('uid') === uid) tx.delete(ref);
    });
    return { enabled: false };
  }
  if (action !== 'register' || typeof token !== 'string' || !/^[A-Za-z0-9_:-]{40,4096}$/.test(token)) {
    throw new HttpsError('invalid-argument', 'رمز الإشعارات غير صالح');
  }
  await ref.set({ uid, token, updatedAt: new Date() });
  return { enabled: true };
}

export function messageFor(orderId, tokens, now) {
  return {
    tokens,
    notification: { title: 'وصلك طلب جديد 🛍️', body: 'اضغط لعرض الطلب في إدارة عثمان للألعاب' },
    data: { type: 'new_order', orderId },
    android: {
      priority: 'high', ttl: HOUR,
      notification: { channelId: 'new_orders', tag: orderId, icon: 'ic_new_order', sound: 'default' }
    },
    apns: {
      headers: { 'apns-priority': '10', 'apns-push-type': 'alert', 'apns-collapse-id': orderId,
        'apns-expiration': String(Math.floor((now + HOUR) / 1000)) },
      payload: { aps: { sound: 'default' } }
    }
  };
}

export async function notifyOrder(db, messaging, event, now = Date.now()) {
  const id = event.params.orderId;
  if (!/^[A-Za-z0-9]{20}$/.test(id) || event.data?.get('status') !== 'جديد') return;
  const created = Date.parse(event.time);
  if (now - created > HOUR) return;

  // Firestore may deliver the same create event concurrently. Lease one send
  // and keep successful recipients out of retries after partial failures.
  const receipt = db.collection(RECEIPTS).doc(id);
  const state = await db.runTransaction(async tx => {
    const old = (await tx.get(receipt)).data();
    if (old?.done) return null;
    if (old?.lease > now) throw new Error('Notification delivery in progress');
    tx.set(receipt, { lease: now + 120_000 }, { merge: true });
    return { sent: new Set(old?.sent || []) };
  });
  if (!state) return;
  const { sent } = state;
  let retry = false;
  try {
    const devices = await db.collection(DEVICES).get();
    const byToken = new Map();
    for (const snap of devices.docs) {
      const { uid, token } = snap.data();
      if (isAdmin(uid) && token && !sent.has(snap.id)) byToken.set(token, snap);
    }
    const tokens = [...byToken.keys()];
    for (let i = 0; i < tokens.length; i += 500) {
      const batch = tokens.slice(i, i + 500);
      const result = await messaging.sendEachForMulticast(messageFor(id, batch, now));
      for (const [index, response] of result.responses.entries()) {
        const snap = byToken.get(batch[index]);
        const code = response.error?.code;
        if (response.success) sent.add(snap.id);
        else if (expiredCodes.has(code)) {
          // A concurrently refreshed registration must survive cleanup.
          await snap.ref.delete({ lastUpdateTime: snap.updateTime }).catch(err => {
            if (err.code !== 9 && err.code !== 5) throw err;
          });
        } else {
          logger.warn('Order notification delivery failed', { code });
          retry = true;
        }
      }
    }
    if (retry) throw new Error('Some order notifications failed');
    await receipt.set({ done: true, completedAt: new Date() });
  } catch (error) {
    await receipt.set({ lease: 0, sent: [...sent] });
    logger.error('Order notification retry needed', { code: error.code || 'delivery' });
    throw new Error('Order notification retry needed');
  }
}
