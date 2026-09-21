import { useState, useEffect } from 'react'
import { NavLink, useLocation, useNavigate } from 'react-router-dom'
import { motion, AnimatePresence } from 'framer-motion'
import {
    LayoutDashboard, Timer, ClipboardList, BookOpen, MoreHorizontal,
    Target, BarChart3, Calculator, Sparkles, Settings, LogOut,
} from 'lucide-react'
import { useAuth } from '@/lib/AuthContext'

const TABS = [
    { path: '/dashboard', label: 'Home', icon: LayoutDashboard },
    { path: '/pomodoro', label: 'Focus', icon: Timer },
    { path: '/assignments', label: 'Tasks', icon: ClipboardList },
    { path: '/exams', label: 'Exams', icon: BookOpen },
]

const MORE_ITEMS = [
    { path: '/goals', label: 'Goals', icon: Target },
    { path: '/analytics', label: 'Analytics', icon: BarChart3 },
    { path: '/gpa', label: 'GPA Predictor', icon: Calculator },
    { path: '/ai-coach', label: 'AI Coach', icon: Sparkles },
    { path: '/settings', label: 'Settings', icon: Settings },
]

const MORE_PATHS = MORE_ITEMS.map((i) => i.path)

export function MobileTabBar() {
    const location = useLocation()
    const navigate = useNavigate()
    const { signOut } = useAuth()
    const [sheetOpen, setSheetOpen] = useState(false)

    useEffect(() => {
        setSheetOpen(false)
    }, [location.pathname])

    // Background must not scroll under the sheet, or the page drifts behind it.
    useEffect(() => {
        if (!sheetOpen) return
        const prev = document.body.style.overflow
        document.body.style.overflow = 'hidden'
        return () => { document.body.style.overflow = prev }
    }, [sheetOpen])

    const moreActive = MORE_PATHS.includes(location.pathname)

    return (
        <>
            <AnimatePresence>
                {sheetOpen && (
                    <>
                        <motion.div
                            className="sheet-backdrop"
                            initial={{ opacity: 0 }}
                            animate={{ opacity: 1 }}
                            exit={{ opacity: 0 }}
                            transition={{ duration: 0.18 }}
                            onClick={() => setSheetOpen(false)}
                        />
                        <motion.div
                            className="bottom-sheet"
                            role="dialog"
                            aria-label="More"
                            initial={{ y: '100%' }}
                            animate={{ y: 0 }}
                            exit={{ y: '100%' }}
                            transition={{ type: 'spring', damping: 32, stiffness: 340 }}
                        >
                            <div className="sheet-grabber" />
                            <div className="sheet-list">
                                {MORE_ITEMS.map(({ path, label, icon: Icon }) => (
                                    <button
                                        key={path}
                                        className={`sheet-item${location.pathname === path ? ' sheet-item-active' : ''}`}
                                        onClick={() => navigate(path)}
                                    >
                                        <Icon size={19} />
                                        <span>{label}</span>
                                    </button>
                                ))}
                                <button
                                    className="sheet-item sheet-item-danger"
                                    onClick={async () => {
                                        setSheetOpen(false)
                                        await signOut()
                                        navigate('/')
                                    }}
                                >
                                    <LogOut size={19} />
                                    <span>Sign out</span>
                                </button>
                            </div>
                        </motion.div>
                    </>
                )}
            </AnimatePresence>

            <nav className="mobile-tabbar" aria-label="Primary">
                {TABS.map(({ path, label, icon: Icon }) => {
                    const active = location.pathname === path
                    return (
                        <NavLink key={path} to={path} className="tab-item" aria-current={active ? 'page' : undefined}>
                            {active && (
                                <motion.span layoutId="tab-pill" className="tab-pill" transition={{ type: 'spring', damping: 30, stiffness: 400 }} />
                            )}
                            <Icon size={20} className={active ? 'tab-icon-active' : undefined} />
                            <span className={active ? 'tab-label-active' : undefined}>{label}</span>
                        </NavLink>
                    )
                })}

                <button
                    className="tab-item"
                    onClick={() => setSheetOpen(true)}
                    aria-expanded={sheetOpen}
                    aria-label="More"
                >
                    {moreActive && (
                        <motion.span layoutId="tab-pill" className="tab-pill" transition={{ type: 'spring', damping: 30, stiffness: 400 }} />
                    )}
                    <MoreHorizontal size={20} className={moreActive ? 'tab-icon-active' : undefined} />
                    <span className={moreActive ? 'tab-label-active' : undefined}>More</span>
                </button>
            </nav>
        </>
    )
}
