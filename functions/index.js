import { initializeApp } from 'firebase-admin/app';
import { getFirestore } from 'firebase-admin/firestore';
import { onCall, onRequest, HttpsError } from 'firebase-functions/v2/https';
import { logger } from 'firebase-functions/v2';
import { OrderError, readOrder, clientIp, saveOrder } from './order.js';
import { sendPage } from './pages.js';

initializeApp();

export const placeOrder = onCall(
  { region: 'europe-west1', maxInstances: 5, memory: '256MiB', timeoutSeconds: 30 },
  async request => {
    try {
      const id = await saveOrder(getFirestore(), readOrder(request.data), clientIp(request.rawRequest));
      return { id };
    } catch (err) {
      if (err instanceof OrderError) {
        if (err.code === 'resource-exhausted') logger.warn('Order blocked by limit', { by: err.by });
        throw new HttpsError(err.code, err.message, err.details);
      }
      logger.error('Order not saved', err);
      throw new HttpsError('internal', 'تعذّر إرسال الطلب، حاول مرة ثانية');
    }
  }
);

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
