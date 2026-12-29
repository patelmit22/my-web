// NOTE: apiKey below is a public Firebase *web* config key (flagged by GitHub
// secret scanning, but this is expected — Firebase web keys are meant to be
// public; they only identify the project to the client SDK). Real access
// control lives in Firebase Auth (see src/api/authApi.ts) and the Realtime
// Database security rules configured in the Firebase console (not in this
// repo) — that's what actually needs to be locked down, not this key.
export const firebaseConfig = {
  apiKey: 'AIzaSyAQ9wofxNenjO3Wv7qXlujTt2rF3zva6Dc',
  authDomain: 'our-atlas-6f5f7.firebaseapp.com',
  projectId: 'our-atlas-6f5f7',
  storageBucket: 'our-atlas-6f5f7.firebasestorage.app',
  messagingSenderId: '545205180619',
  appId: '1:545205180619:web:6010c6847844c51410a34e',
  databaseURL: 'https://our-atlas-6f5f7-default-rtdb.firebaseio.com'
};

export const ownerEmail = 'patelmit4127@gmail.com';
export const ownerDisplay = 'Mit';
