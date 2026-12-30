import { app, auth, db } from '../firebase.js';
import { getFunctions, httpsCallable } from 'firebase/functions';
import { doc, getDoc } from 'firebase/firestore';
import { isAdmin } from '../../../../../functions/admin-access.js';
import { focusOrder } from './orders.js';

const register = httpsCallable(getFunctions(app, 'europe-west1'), 'registerOrderDevice', { timeout: 10000 });
const channel = window.OrderDevice;
const button = document.getElementById('order-alerts');
const banner = document.getElementById('order-push');
const key = 'ofg_push_installation';
let timer;
let queue = Promise.resolve();

function installation() {
  let id = localStorage.getItem(key);
  if (!id) {
    id = [...crypto.getRandomValues(new Uint8Array(16))].map(b => b.toString(16).padStart(2, '0')).join('');
    localStorage.setItem(key, id);
  }
  return id;
}

function syncDevice(token) {
  const uid = auth.currentUser?.uid;
  if (!isAdmin(uid)) return Promise.resolve();
  // Serialize refresh and removal so that logout wins over pending registrations.
  queue = queue.catch(() => {}).then(async () => {
    if (uid !== auth.currentUser?.uid) return;
    const deviceId = installation();
    await register(token ? {action: 'register', deviceId, token} : {action: 'remove', deviceId});
  });
  return queue;
}

export async function disconnectDevice() {
  channel?.postMessage('logout');
  banner.hidden = true;
  if (!auth.currentUser) return;
  try {
    if (localStorage.getItem(key)) {
      await Promise.race([syncDevice(null), new Promise(resolve => setTimeout(resolve, 3000))]);
    }
  } catch { /* Local logout must still work offline. The native client also invalidates its token. */ }
}

export function setSession(active) {
  if (!active) banner.hidden = true;
  channel?.postMessage(active ? 'active' : 'inactive');
}

export function initNotifications({ toast, refresh, navigate }) {
  button.hidden = !channel;
  button.onclick = () => channel?.postMessage('enable');
  window.updateOrderDevice = async (status, token) => {
    if (!isAdmin(auth.currentUser?.uid)) return;
    button.dataset.active = 'false';
    if (status === 'denied') {
      button.textContent = 'السماح بالإشعارات';
      toast('فعّل إشعارات التطبيق من إعدادات الجهاز');
      await syncDevice(null).catch(() => {});
      return;
    }
    try {
      if (status !== 'token' || !token) throw Error();
      await syncDevice(token);
      button.dataset.active = 'true';
      button.textContent = 'الإشعارات مفعّلة ✓';
    } catch {
      button.textContent = 'تفعيل الإشعارات';
      toast('تعذّر تفعيل إشعارات الجهاز. حاول مجددًا من القائمة.');
    }
  };

  async function openOrder(id) {
    banner.hidden = true;
    const uid = auth.currentUser?.uid;
    if (!isAdmin(uid)) return;
    try {
      const snap = await getDoc(doc(db, 'Orders', id));
      if (uid !== auth.currentUser?.uid) return;
      if (!snap.exists()) return toast('الطلب لم يعد متاحًا');
      const order = { ...snap.data(), id };
      navigate(order.status);
      focusOrder(order);
    } catch { toast('تعذّر فتح الطلب. تحقق من الاتصال وحاول مرة أخرى.'); }
  }

  window.receiveOrderPush = (id, tapped) => {
    if (!isAdmin(auth.currentUser?.uid) || !/^[a-zA-Z0-9]{20}$/.test(id)) return;
    refresh();
    if (tapped) return openOrder(id);
    clearTimeout(timer);
    banner.onclick = () => openOrder(id);
    banner.hidden = false;
    timer = setTimeout(() => { banner.hidden = true; }, 8000);
  };
}
