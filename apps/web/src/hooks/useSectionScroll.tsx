import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useState,
  type ReactNode,
} from 'react'
import { useLocation } from 'react-router-dom'

export interface LandingSectionMeta {
  id: 'overview' | 'flows' | 'makers' | 'faq'
  index: string
  label: string
}

export const LANDING_SECTIONS: readonly LandingSectionMeta[] = [
  { id: 'overview', index: '01', label: 'Overview' },
  { id: 'flows', index: '02', label: 'How it works' },
  { id: 'makers', index: '03', label: 'For makers' },
  { id: 'faq', index: '04', label: 'FAQ' },
] as const

interface LandingScrollContextValue {
  activeSection: LandingSectionMeta
  scrollToSection: (id: LandingSectionMeta['id']) => void
}

const LandingScrollContext = createContext<LandingScrollContextValue | null>(null)

export function LandingScrollProvider({ children }: { children: ReactNode }) {
  const { pathname } = useLocation()
  const isLanding = pathname === '/'
  const [activeSection, setActiveSection] = useState<LandingSectionMeta>(LANDING_SECTIONS[0])
  const scrollToSection = useCallback((id: LandingSectionMeta['id']) => {
    const behavior = window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth'
    if (id === 'overview') window.scrollTo({ top: 0, behavior })
    else document.getElementById(id)?.scrollIntoView({ block: 'start', behavior })
  }, [])

  useEffect(() => {
    if (!isLanding) return

    const updateFromScroll = () => {
      const atBottom = window.scrollY + window.innerHeight >= document.documentElement.scrollHeight - 1
      const probeY = atBottom ? window.innerHeight : 100
      let bestIdx = 0
      for (let i = 0; i < LANDING_SECTIONS.length; i++) {
        const el = document.getElementById(LANDING_SECTIONS[i].id)
        if (!el) continue
        if (el.getBoundingClientRect().top <= probeY) {
          bestIdx = i
        }
      }
      setActiveSection(LANDING_SECTIONS[bestIdx])
    }

    updateFromScroll()
    window.addEventListener('scroll', updateFromScroll, { passive: true })
    return () => window.removeEventListener('scroll', updateFromScroll)
  }, [isLanding])

  return (
    <LandingScrollContext.Provider
      value={{
        activeSection: isLanding ? activeSection : LANDING_SECTIONS[0],
        scrollToSection,
      }}
    >
      {children}
    </LandingScrollContext.Provider>
  )
}

export function useLandingScroll(): LandingScrollContextValue {
  const ctx = useContext(LandingScrollContext)
  if (!ctx) {
    throw new Error('useLandingScroll must be used inside LandingScrollProvider')
  }
  return ctx
}
