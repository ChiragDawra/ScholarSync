import { initializeApp } from "firebase/app"
import { getAuth, GoogleAuthProvider } from "firebase/auth"
import {
    getFirestore,
    initializeFirestore,
    persistentLocalCache,
    persistentMultipleTabManager,
} from "firebase/firestore"

// Platform-aware env access: Vite uses import.meta.env, React Native uses process.env
function getEnv(viteKey: string, expoKey: string): string {
    // `import.meta.env` must appear verbatim — Vite's dev transform matches it
    // textually, and `(import.meta as any)?.env` silently defeats that, leaving
    // env undefined in dev. Kept inside try/catch because Metro/Hermes (Expo)
    // can throw on `import.meta` outright.
    try {
        const viteEnv = (import.meta.env as any)?.[viteKey]
        if (viteEnv) return viteEnv
    } catch {}
    // Fallback to process.env (React Native / Expo). `process` is undeclared in
    // browsers, so a bare reference throws rather than returning undefined.
    if (typeof process !== "undefined" && process?.env) {
        return (process.env as any)[expoKey] ?? ""
    }
    return ""
}

const firebaseConfig = {
    apiKey: getEnv("VITE_FIREBASE_API_KEY", "EXPO_PUBLIC_FIREBASE_API_KEY"),
    authDomain: getEnv("VITE_FIREBASE_AUTH_DOMAIN", "EXPO_PUBLIC_FIREBASE_AUTH_DOMAIN"),
    projectId: getEnv("VITE_FIREBASE_PROJECT_ID", "EXPO_PUBLIC_FIREBASE_PROJECT_ID"),
    storageBucket: getEnv("VITE_FIREBASE_STORAGE_BUCKET", "EXPO_PUBLIC_FIREBASE_STORAGE_BUCKET"),
    messagingSenderId: getEnv("VITE_FIREBASE_MESSAGING_SENDER_ID", "EXPO_PUBLIC_FIREBASE_MESSAGING_SENDER_ID"),
    appId: getEnv("VITE_FIREBASE_APP_ID", "EXPO_PUBLIC_FIREBASE_APP_ID"),
}

const app = initializeApp(firebaseConfig)

export const auth = getAuth(app)

// Installed as a PWA the app gets launched offline, so cached reads matter.
// IndexedDB is web-only — React Native falls back to the default memory cache.
export const db = typeof indexedDB !== "undefined"
    ? initializeFirestore(app, {
        localCache: persistentLocalCache({ tabManager: persistentMultipleTabManager() }),
    })
    : getFirestore(app)
export const googleProvider = new GoogleAuthProvider()