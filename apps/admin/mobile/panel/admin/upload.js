import { storage, ref, uploadBytesResumable, getDownloadURL, deleteObject } from '../firebase.js';

const MAX_UPLOAD_WIDTH = 1000;
const WEBP_QUALITY     = 0.82;
const EXTENSIONS = new Map([
  ['image/jpeg', 'jpg'], ['image/png', 'png'], ['image/webp', 'webp'], ['image/gif', 'gif']
]);
const MAX_SIZE = 10 * 1024 * 1024;

function compressImage(file) {
  return new Promise(resolve => {
    if (file.type === 'image/gif') {
      resolve(file);
      return;
    }

    const objectUrl = URL.createObjectURL(file);
    const img = new Image();

    img.onload = () => {
      URL.revokeObjectURL(objectUrl);
      const scale  = Math.min(1, MAX_UPLOAD_WIDTH / img.naturalWidth);
      const canvas = document.createElement('canvas');
      canvas.width  = Math.round(img.naturalWidth  * scale);
      canvas.height = Math.round(img.naturalHeight * scale);

      const ctx = canvas.getContext('2d');
      ctx.imageSmoothingQuality = 'high';
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height);

      canvas.toBlob(
        blob => resolve(blob && blob.size < file.size ? blob : file),
        'image/webp',
        WEBP_QUALITY
      );
    };
    img.onerror = () => { URL.revokeObjectURL(objectUrl); resolve(file); };
    img.src = objectUrl;
  });
}

async function uploadToFirebase(file, folder, onProgress = () => {}) {
  if (!EXTENSIONS.has(file.type) || !file.size || file.size > MAX_SIZE) {
    throw new Error('اختر صورة JPG أو PNG أو WebP أو GIF بحجم لا يتجاوز 10 ميغابايت');
  }
  const payload = await compressImage(file);
  if (payload.size >= 5 * 1024 * 1024) throw new Error('يجب أن يكون حجم الصورة بعد الضغط أقل من 5 ميغابايت');
  const ext = EXTENSIONS.get(payload.type);

  return new Promise((resolve, reject) => {
    const storageRef = ref(storage, `${folder}/${crypto.randomUUID()}.${ext}`);
    const uploadTask = uploadBytesResumable(storageRef, payload, {
      contentType: payload.type || file.type,
      cacheControl: 'public, max-age=31536000, immutable'
    });
    uploadTask.on('state_changed',
      s => onProgress(s.bytesTransferred / s.totalBytes),
      reject,
      () => getDownloadURL(uploadTask.snapshot.ref).then(resolve, reject)
    );
  });
}

export const uploadCatImage  = file => uploadToFirebase(file, 'ofg/categories');
export const uploadItemImage = (file, onProgress) => uploadToFirebase(file, 'ofg/items', onProgress);

export async function deleteStoredImages(urls) {
  for (const url of urls) {
    if (!url?.includes('firebasestorage')) continue;
    try {
      const path = decodeURIComponent(url.split('/o/')[1].split('?')[0]);
      await deleteObject(ref(storage, path));
    } catch (err) { console.warn('Storage delete failed:', err.message); }
  }
}
