// ═══════════════════════════════════════════════════════════════════
//  UPLOAD MODULE  (admin)
//  Compresses images in the browser, then stores them in Firebase Storage.
// ═══════════════════════════════════════════════════════════════════

import { storage, ref, uploadBytesResumable, getDownloadURL, deleteObject } from '../firebase.js';

const MAX_UPLOAD_WIDTH = 1000;
const WEBP_QUALITY     = 0.82;
const SKIP_COMPRESSION = /^image\/(gif|svg\+xml)$/i;

function compressImage(file) {
  return new Promise(resolve => {
    if (!file.type.startsWith('image/') || SKIP_COMPRESSION.test(file.type)) {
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
  const payload = await compressImage(file);

  const stem = file.name.replace(/\.[^.]+$/, '').replace(/[^a-zA-Z0-9]/g, '_');
  const ext  = payload === file
    ? (/\.([a-zA-Z0-9]+)$/.exec(file.name)?.[1] || 'jpg')
    : 'webp';

  return new Promise((resolve, reject) => {
    // Filenames are timestamped, so a stored object is immutable and
    // can be cached by the browser forever.
    const storageRef = ref(storage, `${folder}/${Date.now()}_${stem}.${ext}`);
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

// Deletes the stored files behind these URLs. Links hosted elsewhere are
// skipped, and a file that is already gone is not an error.
export async function deleteStoredImages(urls) {
  for (const url of urls) {
    if (!url?.includes('firebasestorage')) continue;
    try {
      const path = decodeURIComponent(url.split('/o/')[1].split('?')[0]);
      await deleteObject(ref(storage, path));
    } catch (err) { console.warn('Storage delete failed:', err.message); }
  }
}
