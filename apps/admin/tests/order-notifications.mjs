import assert from 'node:assert/strict';
import { createRequire } from "node:module";
const require = createRequire(new URL("../../../functions/package.json", import.meta.url));
const { getFirestore } = require("firebase-admin/firestore");
const { initializeApp } = require("firebase-admin/app");
import { adminUids } from '../../../functions/admin-access.js';
import { notifyOrder, registerDevice } from '../../../functions/order-notifications.js';

assert.match(process.env.FIRESTORE_EMULATOR_HOST || '', /^(127\.0\.0\.1|localhost):\d+$/);
const db = getFirestore(initializeApp({projectId: 'demo-othman-admin'}));
const call = (uid, key, token, action = 'register') => registerDevice(db, {
  auth: uid && {uid}, data: {action, deviceId: key.repeat(32), token}
});
const a = 'A'.repeat(140), b = 'B'.repeat(140), c = 'C'.repeat(140);
await assert.rejects(call(null, 'a', a), {code: 'unauthenticated'});
await assert.rejects(call('other-user', 'a', a), {code: 'permission-denied'});
await assert.rejects(call(adminUids[0], 'a', 'bad token'), {code: 'invalid-argument'});
await call(adminUids[0], 'a', c);
await call(adminUids[0], 'a', a);
await call(adminUids[1], 'b', b);
const calls = [];
const send = { sendEachForMulticast: async message => {
  calls.push(message);
  return {responses: message.tokens.map(() => ({success:true}))};
}};
const event = id => ({time: new Date().toISOString(), params:{orderId: id.repeat(20)}, data:{get: k => k === 'status' ? 'جديد' : 'PRIVATE CUSTOMER'}});
await notifyOrder(db, send, event('A'));
await notifyOrder(db, send, event('A'));
assert.equal(calls.length,1);
assert.deepEqual(calls[0].tokens.sort(), [a,b]);
assert.equal(calls[0].android.notification.channelId, 'new_orders');
assert.equal(calls[0].apns.payload.aps.sound, 'default');
assert.deepEqual(calls[0].data,{type:'new_order', orderId:'A'.repeat(20)});
assert(!JSON.stringify(calls[0]).includes('PRIVATE CUSTOMER'));
await assert.rejects(notifyOrder(db, {sendEachForMulticast: async ({tokens})=>({
  responses: tokens.map(t=>t === a ? {success:true} : {success:false,error:{code:'messaging/server-unavailable'}})
})}, event('B')));
await notifyOrder(db,send,event('B'));
assert.deepEqual(calls[1].tokens,[b]);
await call(adminUids[1], 'b', b, 'remove');
await notifyOrder(db,send,event('C'));
assert.deepEqual(calls[2].tokens,[a]);
await notifyOrder(db,{sendEachForMulticast:async()=>({responses:[{success:false,error:{code:'messaging/registration-token-not-registered'}}]})},event('D'));
await notifyOrder(db,send,event('E'));
assert.equal(calls.length,3);
await db.terminate();
console.log('PASS admin notification registration, delivery, retries, logout and invalid token cleanup');
