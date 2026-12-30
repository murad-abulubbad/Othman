// Keep this allowlist in sync with firestore.rules and storage.rules.
// Use immutable Firebase UIDs. Never authorize by a client-provided email.
export const adminUids = Object.freeze([
  '8GZMpTw2LlUkJ9Q5L3agrGFsm4A3',
  '7GXQViYoGYQHJ6T6O74ccs6gx9g2'
]);

export const isAdmin = uid => adminUids.includes(uid);
