import { useState, useEffect } from 'react'
import { NavLink, useLocation } from 'react-router-dom'
import { doc, getDoc } from 'firebase/firestore'
import { Flame } from 'lucide-react'
import { useAuth } from '@/lib/AuthContext'
import { db } from '@shared/api/firebase'
import type { Streak } from '@shared/types'

const TITLES: Record<string, string> = {
    '/dashboard': 'Dashboard',
    '/exams': 'Exams',
    '/assignments': 'Assignments',
    '/pomodoro': 'Focus',
    '/goals': 'Goals',
    '/analytics': 'Analytics',
    '/gpa': 'GPA Predictor',
    '/ai-coach': 'AI Coach',
    '/settings': 'Settings',
}

export function MobileTopBar() {
    const { user, profile } = useAuth()
    const location = useLocation()
    const [streak, setStreak] = useState(0)

    useEffect(() => {
        if (!user) return
        const loadStreak = async () => {
            try {
                const snap = await getDoc(doc(db, 'users', user.uid, 'streak', 'data'))
                if (snap.exists()) setStreak((snap.data() as Streak).current || 0)
            } catch { }
        }
        loadStreak()
    }, [user])

    return (
        <header className="mobile-topbar">
            <span className="mobile-topbar-title">
                {TITLES[location.pathname] || 'ScholarSync'}
            </span>

            <div className="mobile-topbar-actions">
                {streak > 0 && (
                    <span className="mobile-streak-pill">
                        <Flame size={12} /> {streak}
                    </span>
                )}
                <NavLink to="/settings" className="mobile-avatar" aria-label="Settings">
                    {user?.photoURL ? (
                        <img src={user.photoURL} alt="" />
                    ) : (
                        <span>{(profile?.name || user?.displayName || 'U').charAt(0).toUpperCase()}</span>
                    )}
                </NavLink>
            </div>
        </header>
    )
}
