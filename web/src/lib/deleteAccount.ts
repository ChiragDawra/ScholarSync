import { deleteUser, reauthenticateWithPopup, type User as FirebaseUser } from 'firebase/auth'
import { collection, doc, getDocs, writeBatch, type Firestore } from 'firebase/firestore'
import { googleProvider } from '@shared/api/firebase'

/** Every per-user collection the app writes (see firestore.rules). */
export const USER_COLLECTIONS = ['exams', 'assignments', 'sessions', 'goals', 'courses', 'chat', 'streak', 'settings'] as const

const BATCH_LIMIT = 450

/**
 * Permanently deletes the signed-in user's data and their Firebase Auth account.
 *
 * Google sign-in is re-confirmed first (Firebase only deletes accounts with a
 * recent sign-in), so a stale session fails before any data is removed.
 */
export async function deleteAccount(db: Firestore, user: FirebaseUser): Promise<void> {
    await reauthenticateWithPopup(user, googleProvider)

    for (const name of USER_COLLECTIONS) {
        const snap = await getDocs(collection(db, 'users', user.uid, name))
        for (let i = 0; i < snap.docs.length; i += BATCH_LIMIT) {
            const batch = writeBatch(db)
            snap.docs.slice(i, i + BATCH_LIMIT).forEach(d => batch.delete(d.ref))
            await batch.commit()
        }
    }
    const profileBatch = writeBatch(db)
    profileBatch.delete(doc(db, 'users', user.uid, 'profile', 'data'))
    await profileBatch.commit()

    try {
        localStorage.removeItem(`scholarsync:reminders-sent:${user.uid}`)
    } catch {
        // ignore
    }
    await deleteUser(user)
}
