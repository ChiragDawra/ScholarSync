import { describe, expect, it } from 'vitest'
import { calculateFocusScore } from '@shared/utils/focusScore'
import { sanitizeString, sanitizeNumber, sanitizeEmail } from '@shared/utils/sanitize'
import { updateStreak, getDefaultStreak } from '@shared/utils/streakUtils'

describe('sanitize', () => {
    it('trims, strips tags and caps length', () => {
        expect(sanitizeString('  <b>Hello</b> world  ')).toBe('Hello world')
        expect(sanitizeString('<script>alert(1)</script>ok')).toBe('ok')
        expect(sanitizeString('abcdefghij', 4)).toBe('abcd')
        expect(sanitizeString(42)).toBe('')
    })
    it('clamps numbers and rejects bad emails', () => {
        expect(sanitizeNumber(150, 0, 100)).toBe(100)
        expect(sanitizeNumber('abc', 0, 100)).toBe(0)
        expect(sanitizeEmail('not-an-email')).toBe('')
        expect(sanitizeEmail(' A@B.CO ')).toBe('a@b.co')
    })
})

describe('focus score', () => {
    it('stays within 0–100 and rewards finished tasks with no pauses', () => {
        const good = calculateFocusScore({ durationMinutes: 50, pauseCount: 0, todosTotal: 4, todosCompleted: 4 })
        const poor = calculateFocusScore({ durationMinutes: 10, pauseCount: 6, todosTotal: 4, todosCompleted: 0 })
        expect(good).toBe(100)
        expect(poor).toBe(40)
        expect(good).toBeGreaterThan(poor)
        for (const v of [good, poor]) {
            expect(v).toBeGreaterThanOrEqual(0)
            expect(v).toBeLessThanOrEqual(100)
        }
    })
})

describe('streak', () => {
    it('starts a streak on the first session', () => {
        const s = updateStreak(getDefaultStreak(), '04:00')
        expect(s.current).toBe(1)
        expect(s.longest).toBeGreaterThanOrEqual(1)
        expect(s.lastLoggedDate).toMatch(/^\d{4}-\d{2}-\d{2}$/)
    })
    it('does not double count the same day', () => {
        const once = updateStreak(getDefaultStreak(), '04:00')
        const twice = updateStreak(once, '04:00')
        expect(twice.current).toBe(once.current)
    })
})
