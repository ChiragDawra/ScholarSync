/**
 * Reminder schedule for the PRD's Smart Notifications (3.9): exam
 * countdowns (7 days, 3 days, 1 day, 3 hours), assignments due within
 * 24 hours, and the streak warning before the student's daily cutoff.
 *
 * Pure and deterministic so it can be tested and shared by web and mobile.
 * `dueReminders` returns what should fire *now* that has not been sent yet;
 * callers persist the returned ids.
 */
import { format } from 'date-fns'
import type { Assignment, Exam, NotificationPreferences, Streak, Subject } from '../types'

export type ReminderKind = 'exam' | 'assignment' | 'streak'

export interface Reminder {
    id: string
    kind: ReminderKind
    title: string
    body: string
    /** In-app route to open when the reminder is clicked. */
    link: string
}

export interface ReminderInput {
    now: Date
    exams: Exam[]
    assignments: Assignment[]
    subjects: Subject[]
    streak: Streak | null
    prefs?: Partial<NotificationPreferences>
    /** Daily streak cutoff, "HH:MM" (sessions before it count for the previous day). */
    cutoffTime?: string
    /** Ids already delivered. */
    sent: ReadonlySet<string>
}

const HOUR = 60 * 60 * 1000
const DAY = 24 * HOUR

/** Exam countdown points, most distant first. */
export const EXAM_OFFSETS: ReadonlyArray<{ key: string; ms: number; label: string }> = [
    { key: '7d', ms: 7 * DAY, label: 'in 7 days' },
    { key: '3d', ms: 3 * DAY, label: 'in 3 days' },
    { key: '1d', ms: DAY, label: 'tomorrow' },
    { key: '3h', ms: 3 * HOUR, label: 'in 3 hours' },
]

export const DEFAULT_STREAK_WARNING_MINUTES = 120

export function toMillis(ts: unknown): number {
    const t = ts as { toMillis?: () => number; toDate?: () => Date; seconds?: number } | Date | string | number | null
    if (t == null) return NaN
    if (typeof t === 'number') return t
    if (typeof t === 'string') return new Date(t).getTime()
    if (t instanceof Date) return t.getTime()
    if (typeof t.toMillis === 'function') return t.toMillis()
    if (typeof t.toDate === 'function') return t.toDate().getTime()
    if (typeof t.seconds === 'number') return t.seconds * 1000
    return NaN
}

function subjectName(subjects: Subject[], id: string): string {
    return subjects.find(s => s.id === id)?.name ?? 'Your'
}

/**
 * End of the streak "day" that contains `now`: the next occurrence of the
 * cutoff time after the start of the effective day.
 */
export function streakDeadline(now: Date, cutoffTime = '00:00'): { day: string; deadline: Date } {
    const [h, m] = cutoffTime.split(':').map(n => Number(n) || 0)
    const effective = new Date(now)
    if (now.getHours() < h || (now.getHours() === h && now.getMinutes() < m)) {
        effective.setDate(effective.getDate() - 1)
    }
    effective.setHours(0, 0, 0, 0)
    const deadline = new Date(effective)
    deadline.setDate(deadline.getDate() + 1)
    deadline.setHours(h, m, 0, 0)
    return { day: format(effective, 'yyyy-MM-dd'), deadline }
}

export function dueReminders(input: ReminderInput): Reminder[] {
    const { now, sent } = input
    const prefs = input.prefs ?? {}
    const t = now.getTime()
    const out: Reminder[] = []

    if (prefs.examAlerts !== false) {
        for (const exam of input.exams) {
            const at = toMillis(exam.date)
            if (!Number.isFinite(at) || t >= at) continue
            // Only the most urgent countdown point that has been reached fires,
            // so opening the app 2 days before an exam doesn't send "7 days" too.
            const reached = EXAM_OFFSETS.filter(o => t >= at - o.ms)
            const latest = reached[reached.length - 1]
            if (!latest) continue
            const id = `exam:${exam.id}:${latest.key}`
            if (sent.has(id) || (exam.notificationsSent ?? []).includes(latest.key)) continue
            const name = subjectName(input.subjects, exam.subjectId)
            out.push({
                id,
                kind: 'exam',
                title: `${name} exam ${latest.label}`,
                body: `Your ${name} exam is ${latest.label}. Open your exam plan to review what's left.`,
                link: '/exams',
            })
        }
    }

    if (prefs.assignmentAlerts !== false) {
        for (const a of input.assignments) {
            if (a.status === 'done') continue
            const due = toMillis(a.dueDate)
            if (!Number.isFinite(due) || t >= due || t < due - DAY) continue
            const id = `assignment:${a.id}:24h`
            if (sent.has(id)) continue
            const hours = Math.max(1, Math.round((due - t) / HOUR))
            out.push({
                id,
                kind: 'assignment',
                title: `"${a.title}" is due in ${hours} hour${hours === 1 ? '' : 's'}`,
                body: `${subjectName(input.subjects, a.subjectId)} assignment, status: ${a.status.replace('_', ' ')}.`,
                link: '/assignments',
            })
        }
    }

    if (prefs.streakWarning !== false && input.streak && input.streak.current > 0) {
        const minutes = prefs.streakWarningMinutes ?? DEFAULT_STREAK_WARNING_MINUTES
        const { day, deadline } = streakDeadline(now, input.cutoffTime)
        const loggedToday = input.streak.lastLoggedDate === day
        const inWindow = t >= deadline.getTime() - minutes * 60 * 1000 && t < deadline.getTime()
        const id = `streak:${day}`
        if (!loggedToday && inWindow && !sent.has(id)) {
            out.push({
                id,
                kind: 'streak',
                title: 'Your streak is at risk',
                body: `Log a session before ${format(deadline, 'h:mm a')} to keep your ${input.streak.current}-day streak.`,
                link: '/pomodoro',
            })
        }
    }

    return out
}
