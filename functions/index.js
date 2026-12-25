import { initializeApp } from 'firebase-admin/app';
import { getFirestore } from 'firebase-admin/firestore';
import { onCall, HttpsError } from 'firebase-functions/v2/https';
import { logger } from 'firebase-functions/v2';
import { OrderError, readOrder, clientIp, saveOrder } from './order.js';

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
