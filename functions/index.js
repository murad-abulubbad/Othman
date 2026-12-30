import { initializeApp } from 'firebase-admin/app';
import { setTimeout as wait } from 'node:timers/promises';
import { getMessaging } from 'firebase-admin/messaging';
import { onDocumentCreated } from 'firebase-functions/v2/firestore';
import { registerDevice, notifyOrder } from './order-notifications.js';
import { getFirestore } from 'firebase-admin/firestore';
import { onCall, onRequest, HttpsError } from 'firebase-functions/v2/https';
import { logger } from 'firebase-functions/v2';
import { isAdmin } from './admin-access.js';
import { OrderError } from './errors.js';
import { readOrder, clientIp, saveOrder } from './order.js';
import { checkPromo, managePromos as runPromoAction } from './promo.js';
import { sendPage } from './pages.js';

initializeApp();

const OPTIONS = { region: 'europe-west1', maxInstances: 5, memory: '256MiB', timeoutSeconds: 30 };

async function answer(work, failure) {
  try {
    return await work();
  } catch (err) {
    if (err instanceof OrderError) {
      if (err.code === 'resource-exhausted') logger.warn('Blocked by limit', { by: err.by });
      throw new HttpsError(err.code, err.message, err.details);
    }
    logger.error(failure, err);
    throw new HttpsError('internal', `${failure}، حاول مرة ثانية`);
  }
}

export const registerOrderDevice = onCall(OPTIONS, request => registerDevice(getFirestore(), request));

export const notifyNewOrder = onDocumentCreated({
  ...OPTIONS, region: 'me-central1', document: 'Orders/{orderId}', timeoutSeconds: 90
}, async event => {
  // Bound retries within this invocation, independently of checkout.
  for (const delay of [0, 2000, 8000]) {
    if (delay) await wait(delay);
    try {
      return await notifyOrder(getFirestore(), getMessaging(), event);
    } catch (err) {
      if (delay === 8000) throw err;
    }
  }
});

export const placeOrder = onCall(OPTIONS, request => answer(async () => {
  const id = await saveOrder(getFirestore(), readOrder(request.data), clientIp(request.rawRequest));
  return { id };
}, 'تعذّر إرسال الطلب'));

export const checkPromoCode = onCall(OPTIONS, request => answer(
  () => checkPromo(getFirestore(), request.data, clientIp(request.rawRequest)), 'تعذّر فحص كود الخصم'));

export const managePromos = onCall(OPTIONS, request => {
  if (!request.auth) throw new HttpsError('unauthenticated', 'سجّل الدخول أولاً');
  if (!isAdmin(request.auth.uid)) throw new HttpsError('permission-denied', 'هذا الحساب غير مخوّل بالإدارة');
  return answer(() => runPromoAction(getFirestore(), request.data), 'تعذّر تنفيذ الطلب');
});

export const storePages = onRequest(
  { region: 'europe-west1', maxInstances: 3, memory: '256MiB', timeoutSeconds: 30, invoker: 'public' },
  async (req, res) => {
    try {
      await sendPage(getFirestore(), req, res);
    } catch (err) {
      logger.error('Page not sent', err);
      res.set('Cache-Control', 'no-store').status(500).send('');
    }
  }
);
