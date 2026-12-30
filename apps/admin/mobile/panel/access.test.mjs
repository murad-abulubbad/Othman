import assert from 'node:assert/strict';
import { initializeApp, deleteApp } from 'firebase/app';
import { getFirestore, connectFirestoreEmulator, getDocFromServer, doc, setDoc } from 'firebase/firestore';
import { getStorage, connectStorageEmulator, uploadBytes, ref, deleteObject } from 'firebase/storage';
import { adminUids, isAdmin } from '../../../../functions/admin-access.js';
import { managePromos } from '../../../../functions/index.js';

const projectId = 'demo-othman-admin';
const firestore = process.env.FIRESTORE_EMULATOR_HOST;
const storage = process.env.FIREBASE_STORAGE_EMULATOR_HOST;
for (const host of [firestore, storage]) assert.match(host || '', /^(127\.0\.0\.1|localhost):\d+$/);
const port = host => Number(host.split(':')[1]);
assert.equal(new Set(adminUids).size, 2);
for (const uid of [null, 'ordinary-user', ...adminUids]) {
  const app = initializeApp({ projectId, storageBucket: projectId + '.appspot.com' }, uid || 'visitor');
  try {
    const db = getFirestore(app);
    const files = getStorage(app);
    const credentials = uid ? {mockUserToken: {sub: uid}} : {};
    connectFirestoreEmulator(db, '127.0.0.1', port(firestore), credentials);
    connectStorageEmulator(files, '127.0.0.1', port(storage), credentials);
    const item = doc(db, 'Items/test');
    const order = doc(db, 'Orders/test');
    const photo = ref(files, 'ofg/items/test.jpg');
    const upload = () => uploadBytes(photo, new Uint8Array([1,2]), {contentType: 'image/jpeg'});
    await getDocFromServer(item);
    await assert.rejects(setDoc(order, {status: 'جديد'}), {code: 'permission-denied'});
    if (isAdmin(uid)) {
      await getDocFromServer(order);
      await setDoc(item, {name: 'Test'});
      await upload();
      await deleteObject(photo);
      await assert.rejects(uploadBytes(photo, new Uint8Array([1]), {contentType:'text/plain'}), {code:'storage/unauthorized'});
    } else {
      await assert.rejects(getDocFromServer(order), {code:'permission-denied'});
      await assert.rejects(setDoc(item, {name:'Test'}), {code:'permission-denied'});
      await assert.rejects(upload(), {code:'storage/unauthorized'});
      await assert.rejects(async () => managePromos.run({auth: uid ? {uid} : undefined}), {code:uid ? 'permission-denied':'unauthenticated'});
    }
    console.log('PASS', uid ? (isAdmin(uid) ? 'administrator' : 'ordinary user') : 'visitor');
  } finally {
    await deleteApp(app);
  }
}
