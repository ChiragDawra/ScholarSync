import { useSyncExternalStore } from 'react'

const QUERY = '(max-width: 768px)'

const mql = typeof window !== 'undefined' ? window.matchMedia(QUERY) : null

function subscribe(onChange: () => void) {
    mql?.addEventListener('change', onChange)
    return () => mql?.removeEventListener('change', onChange)
}

/**
 * Matches the 768px breakpoint already used throughout index.css, so the JS
 * shell swap and the CSS rules can never disagree mid-resize.
 */
export function useIsMobile() {
    return useSyncExternalStore(
        subscribe,
        () => mql?.matches ?? false,
        () => false,
    )
}
