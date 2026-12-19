import { describe, expect, it } from 'vitest'
import { dueReminders, streakDeadline, type ReminderInput } from '@shared/utils/reminders'
import type { Assignment, Exam, Streak } from '@shared/types'

const HOUR = 3600_000
const DAY = 24 * HOUR
const now = new Date(2026, 11, 19, 18, 0, 0) // 19 Dec 2026, 6 PM local

const ts = (ms: number) => ({ toMillis: () => ms }) as unknown as Exam['date']

const exam = (id: string, inMs: number, sent: string[] = []): Exam => ({
    id,
    subjectId: 'os',
    date: ts(now.getTime() + inMs),
    difficulty: 3,
    notificationsSent: sent,
})

const assignment = (id: string, inMs: number, status: Assignment['status'] = 'todo'): Assignment => ({
    id,
    title: 'Lab report',
    subjectId: 'os',
    dueDate: ts(now.getTime() + inMs),
    complexity: 'medium',
    status,
    priority: 1,
    teamMode: false,
    assignees: [],
})

const streak = (lastLoggedDate: string, current = 5): Streak => ({
    current,
    longest: current,
    lastLoggedDate,
    freezesRemaining: 1,
    heatmap: {},
})

const base = (over: Partial<ReminderInput> = {}): ReminderInput => ({
    now,
    exams: [],
    assignments: [],
    subjects: [{ id: 'os', name: 'Operating Systems', color: '#fff' }],
    streak: null,
    sent: new Set(),
    ...over,
})

describe('exam countdown', () => {
    it('fires only the most urgent point reached', () => {
        const r = dueReminders(base({ exams: [exam('e1', 2 * DAY)] }))
        expect(r.map(x => x.id)).toEqual(['exam:e1:3d'])
        expect(r[0].title).toBe('Operating Systems exam in 3 days')
        expect(r[0].link).toBe('/exams')
    })

    it('fires the 3-hour point and nothing for exams more than 7 days away', () => {
        const r = dueReminders(base({ exams: [exam('soon', 2 * HOUR), exam('far', 8 * DAY)] }))
        expect(r.map(x => x.id)).toEqual(['exam:soon:3h'])
    })

    it('skips points already sent (locally or recorded on the exam) and past exams', () => {
        const r = dueReminders(
            base({
                exams: [exam('a', 20 * HOUR), exam('b', 20 * HOUR, ['1d']), exam('past', -HOUR)],
                sent: new Set(['exam:a:1d']),
            }),
        )
        expect(r).toEqual([])
    })

    it('respects the exam alerts toggle', () => {
        expect(dueReminders(base({ exams: [exam('e', HOUR)], prefs: { examAlerts: false } }))).toEqual([])
    })
})

describe('assignment due', () => {
    it('fires within 24 hours of the deadline for unfinished work', () => {
        const r = dueReminders(base({ assignments: [assignment('a1', 5 * HOUR)] }))
        expect(r).toHaveLength(1)
        expect(r[0].id).toBe('assignment:a1:24h')
        expect(r[0].title).toBe('"Lab report" is due in 5 hours')
    })

    it('ignores done, overdue and far-off assignments', () => {
        const r = dueReminders(
            base({
                assignments: [assignment('done', HOUR, 'done'), assignment('late', -HOUR), assignment('later', 2 * DAY)],
            }),
        )
        expect(r).toEqual([])
    })
})

describe('streak warning', () => {
    it('computes the deadline from the cutoff time', () => {
        const { day, deadline } = streakDeadline(now, '23:00')
        // A 23:00 cutoff means the day that started at 23:00 yesterday ends at 23:00 today.
        expect(day).toBe('2026-12-18')
        expect(deadline.getHours()).toBe(23)
        expect(deadline.getDate()).toBe(19)

        const early = streakDeadline(new Date(2026, 11, 20, 2, 0), '04:00')
        expect(early.day).toBe('2026-12-19')
        expect(early.deadline.getDate()).toBe(20)
        expect(early.deadline.getHours()).toBe(4)
    })

    it('warns inside the window when nothing was logged for the day', () => {
        const late = new Date(2026, 11, 19, 22, 30)
        const r = dueReminders(base({ now: late, streak: streak('2026-12-17'), cutoffTime: '00:00', prefs: { streakWarningMinutes: 120 } }))
        expect(r.map(x => x.id)).toEqual(['streak:2026-12-19'])
        expect(r[0].body).toContain('5-day streak')
        expect(r[0].body).toContain('12:00 AM')
    })

    it('stays quiet outside the window, after logging, or with no streak', () => {
        const early = new Date(2026, 11, 19, 20, 0)
        expect(dueReminders(base({ now: early, streak: streak('2026-12-18'), cutoffTime: '00:00', prefs: { streakWarningMinutes: 60 } }))).toEqual([])
        const late = new Date(2026, 11, 19, 23, 30)
        expect(dueReminders(base({ now: late, streak: streak('2026-12-19'), cutoffTime: '00:00' }))).toEqual([])
        expect(dueReminders(base({ now: late, streak: streak('2026-12-17', 0), cutoffTime: '00:00' }))).toEqual([])
        expect(dueReminders(base({ now: late, streak: streak('2026-12-17'), cutoffTime: '00:00', prefs: { streakWarning: false } }))).toEqual([])
    })
})
