import { initializeApp } from 'firebase/app';
import { getFirestore } from 'firebase/firestore';

const firebaseConfig = {
  apiKey: "AIzaSyCslThkqYCCNWRnp81P5_l2AY3gZkvFAgA",
  authDomain: "othmanforgaming.firebaseapp.com",
  projectId: "othmanforgaming",
  storageBucket: "othmanforgaming.firebasestorage.app",
  messagingSenderId: "373163148442",
  appId: "1:373163148442:web:1cb9617e58e6db0c2b8b23",
  measurementId: "G-NDJJSN8J4L"
};

export const app = initializeApp(firebaseConfig);
export const db = getFirestore(app);
export {
  collection, query, where, limit, getDocs, onSnapshot, addDoc, deleteDoc, doc, updateDoc, orderBy
} from 'firebase/firestore';
