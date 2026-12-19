import { useEffect, useRef } from 'react'
import { useNavigate } from 'react-router-dom'
import toast from 'react-hot-toast'
import { collection, doc, getDoc, getDocs } from 'firebase/firestore'
import { db } from '@shared/api/firebase'
import type { Assignment, Exam, Streak, User } from '@shared/types'
import { dueReminders, type Reminder } from '@shared/utils/reminders'

const CHECK_EVERY_MS = 60 * 1000
const RELOAD_EVERY_MS = 15 * 60 * 1000
const MAX_SENT_IDS = 300

function storageKey(uid: string) {
    return `scholarsync:reminders-sent:${uid}`
}

function loadSent(uid: string): Set<string> {
    try {
        const raw = localStorage.getItem(storageKey(uid))
        return new Set(raw ? (JSON.parse(raw) as string[]) : [])
    } catch {
        return new Set()
    }
}

function saveSent(uid: string, sent: Set<string>) {
    const ids = [...sent].slice(-MAX_SENT_IDS)
    try {
        localStorage.setItem(storageKey(uid), JSON.stringify(ids))
    } catch {
        // Storage full or blocked: worst case a reminder repeats.
    }
}

export function notificationsSupported(): boolean {
    return typeof window !== 'undefined' && 'Notification' in window
}

/**
 * In-app reminders (PRD 3.9) while ScholarSync is open: exam countdowns,
 * assignments due within 24 hours and the streak warning. Uses browser
 * notifications when permitted, otherwise a toast.
 */
export function useReminders(uid: string | undefined, profile: User | null) {
    const navigate = useNavigate()
    const data = useRef<{ exams: Exam[]; assignments: Assignment[]; streak: Streak | null; loadedAt: number }>({
        exams: [],
        assignments: [],
        streak: null,
        loadedAt: 0,
    })

    useEffect(() => {
        if (!uid || !profile?.onboardingComplete) return
        let cancelled = false
        const sent = loadSent(uid)

        const deliver = (r: Reminder) => {
            if (notificationsSupported() && Notification.permission === 'granted' && document.visibilityState !== 'visible') {
                const n = new Notification(r.title, { body: r.body, tag: r.id, icon: '/pwa-192.png' })
                n.onclick = () => {
                    window.focus()
                    navigate(r.link)
                    n.close()
                }
            } else {
                toast(`${r.title}\n${r.body}`, { id: r.id, duration: 8000, icon: r.kind === 'streak' ? '🔥' : '⏰' })
            }
        }

        const reload = async () => {
            const [examSnap, assignSnap, streakSnap] = await Promise.all([
                getDocs(collection(db, 'users', uid, 'exams')),
                getDocs(collection(db, 'users', uid, 'assignments')),
                getDoc(doc(db, 'users', uid, 'streak', 'data')),
            ])
            data.current = {
                exams: examSnap.docs.map(d => ({ id: d.id, ...d.data() }) as Exam),
                assignments: assignSnap.docs.map(d => ({ id: d.id, ...d.data() }) as Assignment),
                streak: streakSnap.exists() ? (streakSnap.data() as Streak) : null,
                loadedAt: Date.now(),
            }
        }

        const check = async () => {
            try {
                if (Date.now() - data.current.loadedAt > RELOAD_EVERY_MS) await reload()
            } catch (err) {
                console.warn('Reminders: could not load data', err)
                return
            }
            if (cancelled) return
            const due = dueReminders({
                now: new Date(),
                exams: data.current.exams,
                assignments: data.current.assignments,
                subjects: profile.subjects ?? [],
                streak: data.current.streak,
                prefs: profile.notificationPreferences,
                cutoffTime: profile.streakCutoffTime,
                sent,
            })
            if (due.length === 0) return
            due.forEach(r => {
                sent.add(r.id)
                deliver(r)
            })
            saveSent(uid, sent)
        }

        check()
        const timer = window.setInterval(check, CHECK_EVERY_MS)
        return () => {
            cancelled = true
            window.clearInterval(timer)
        }
    }, [uid, profile, navigate])
}
