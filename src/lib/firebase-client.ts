import { getApp, getApps, initializeApp } from "firebase/app";
import { getAuth } from "firebase/auth";

const config = {
  apiKey: process.env.NEXT_PUBLIC_FIREBASE_API_KEY,
  authDomain: process.env.NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN,
  projectId: process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID || "tlsend",
  appId: process.env.NEXT_PUBLIC_FIREBASE_APP_ID,
};

export function getFirebaseAuth() {
  if (!config.apiKey || !config.authDomain || !config.appId) {
    throw new Error("Firebase web configuration is incomplete. Set the NEXT_PUBLIC_FIREBASE_* variables.");
  }
  const app = getApps().length ? getApp() : initializeApp(config);
  return getAuth(app);
}
