import { Sidebar } from './Sidebar'
import { MobileTopBar } from './MobileTopBar'
import { MobileTabBar } from './MobileTabBar'
import { useIsMobile } from '@/hooks/useIsMobile'
import { useReminders } from '@/hooks/useReminders'
import { useAuth } from '@/lib/AuthContext'

interface AppLayoutProps {
    children: React.ReactNode
}

export function AppLayout({ children }: AppLayoutProps) {
    const isMobile = useIsMobile()
    const { user, profile } = useAuth()
    useReminders(user?.uid, profile)

    if (isMobile) {
        return (
            <div className="mobile-shell">
                <MobileTopBar />
                <main className="app-main app-main-mobile animate-fade-in-up">
                    {children}
                </main>
                <MobileTabBar />
            </div>
        )
    }

    return (
        <div style={{ display: 'flex', minHeight: '100vh' }}>
            <Sidebar />
            <main className="app-main animate-fade-in-up">
                {children}
            </main>
        </div>
    )
}
