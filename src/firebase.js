import { initializeApp, getApps } from 'firebase/app';
import { getAnalytics, isSupported } from 'firebase/analytics';
import { getFirestore } from 'firebase/firestore';

export const firebaseConfig = {
  apiKey: 'AIzaSyAwgQzQpGd5c0MluV-dqFb1YS5pv2itC2c',
  authDomain: 'fiber-df6b4.firebaseapp.com',
  projectId: 'fiber-df6b4',
  storageBucket: 'fiber-df6b4.firebasestorage.app',
  messagingSenderId: '409243354571',
  appId: '1:409243354571:web:744c8f2aff5c445799624e',
  measurementId: 'G-KRJJ38EXZM',
};

export const firebaseApp = getApps().length ? getApps()[0] : initializeApp(firebaseConfig);
export const firestoreDb = getFirestore(firebaseApp);

export let analytics = null;
if (typeof window !== 'undefined') {
  isSupported()
    .then((yes) => {
      if (yes) {
        analytics = getAnalytics(firebaseApp);
      }
    })
    .catch(() => {});
}
