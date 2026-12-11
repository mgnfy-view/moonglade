import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from 'react'
import Lenis from 'lenis'
import { useLocation } from 'react-router-dom'

export interface LandingSectionMeta {
  id: 'overview' | 'flows' | 'makers' | 'faq'
  index: string
  label: string
}

export const LANDING_SECTIONS: readonly LandingSectionMeta[] = [
  { id: 'overview', index: '01', label: 'Overview' },
  { id: 'flows', index: '02', label: 'Flows' },
  { id: 'makers', index: '03', label: 'Makers' },
  { id: 'faq', index: '04', label: 'FAQ' },
] as const

interface LandingScrollContextValue {
  activeSection: LandingSectionMeta
  scrollProgress: number
  scrollToSection: (id: LandingSectionMeta['id']) => void
}

const LandingScrollContext = createContext<LandingScrollContextValue | null>(null)

const EASE_QUART_OUT = (t: number) => 1 - Math.pow(1 - t, 4)
const STEP_DURATION_S = 1.15
const STEP_LOCK_MS = 1150

export function LandingScrollProvider({ children }: { children: ReactNode }) {
  const { pathname } = useLocation()
  const isLanding = pathname === '/'
  const [activeSection, setActiveSection] = useState<LandingSectionMeta>(LANDING_SECTIONS[0])
  const [scrollProgress, setScrollProgress] = useState(0)
  const lenisRef = useRef<Lenis | null>(null)
  const lockUntilRef = useRef<number>(0)
  const lastWheelAtRef = useRef<number>(0)
  const wheelAccumRef = useRef<number>(0)
  const targetIdxRef = useRef<number>(0)

  const getTargets = useCallback((): HTMLElement[] => {
    const sections = LANDING_SECTIONS.map((s) => document.getElementById(s.id)).filter(
      (el): el is HTMLElement => el !== null,
    )
    const footer = document.querySelector('footer[data-landing-footer]')
    if (footer instanceof HTMLElement) sections.push(footer)
    return sections
  }, [])

  const stepToIndex = useCallback(
    (nextIdx: number) => {
      const targets = getTargets()
      if (targets.length === 0) return

      const clamped = Math.max(0, Math.min(targets.length - 1, nextIdx))
      targetIdxRef.current = clamped
      if (clamped < LANDING_SECTIONS.length) {
        setActiveSection(LANDING_SECTIONS[clamped])
      }

      const lenis = lenisRef.current
      if (clamped === 0) {
        if (lenis) {
          lenis.scrollTo(0, {
            duration: STEP_DURATION_S,
            easing: EASE_QUART_OUT,
            force: true,
          })
        } else {
          window.scrollTo({ top: 0, behavior: 'smooth' })
        }
        return
      }

      if (lenis) {
        lenis.scrollTo(targets[clamped], {
          duration: STEP_DURATION_S,
          easing: EASE_QUART_OUT,
          force: true,
        })
      } else {
        targets[clamped].scrollIntoView({ behavior: 'smooth', block: 'start' })
      }
    },
    [getTargets],
  )

  const scrollToSection = useCallback(
    (id: LandingSectionMeta['id']) => {
      const idx = LANDING_SECTIONS.findIndex((s) => s.id === id)
      if (idx < 0) return
      lockUntilRef.current = performance.now() + STEP_LOCK_MS
      wheelAccumRef.current = 0
      stepToIndex(idx)
    },
    [stepToIndex],
  )

  useEffect(() => {
    if (!isLanding) {
      targetIdxRef.current = 0
      return
    }

    const updateFromScroll = () => {
      const maxScroll = Math.max(1, document.documentElement.scrollHeight - window.innerHeight)
      setScrollProgress(Math.min(1, Math.max(0, window.scrollY / maxScroll)))

      const probeY = window.innerHeight * 0.36
      let bestIdx = 0
      for (let i = 0; i < LANDING_SECTIONS.length; i++) {
        const el = document.getElementById(LANDING_SECTIONS[i].id)
        if (!el) continue
        if (el.getBoundingClientRect().top <= probeY) {
          bestIdx = i
        }
      }
      setActiveSection(LANDING_SECTIONS[bestIdx])

      if (performance.now() >= lockUntilRef.current) {
        const targets = getTargets()
        const atBottom =
          targets.length > 0 &&
          window.scrollY + window.innerHeight >= document.documentElement.scrollHeight - 24
        targetIdxRef.current = atBottom ? targets.length - 1 : bestIdx
      }
    }

    updateFromScroll()

    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    const isDesktop = window.innerWidth >= 768

    if (reducedMotion || !isDesktop) {
      window.addEventListener('scroll', updateFromScroll, { passive: true })
      return () => window.removeEventListener('scroll', updateFromScroll)
    }

    // Prevent CSS scroll-behavior from fighting Lenis programmatic glides
    const prevScrollBehavior = document.documentElement.style.scrollBehavior
    document.documentElement.style.scrollBehavior = 'auto'

    // prevent: () => true + smoothWheel: false ensures Lenis never cancels our programmatic scrollTo on wheel events
    const lenis = new Lenis({
      duration: STEP_DURATION_S,
      easing: EASE_QUART_OUT,
      smoothWheel: false,
      prevent: () => true,
    })
    lenisRef.current = lenis

    let rafId = 0
    const onRaf = (time: number) => {
      lenis.raf(time)
      rafId = window.requestAnimationFrame(onRaf)
    }
    rafId = window.requestAnimationFrame(onRaf)

    lenis.on('scroll', updateFromScroll)

    const onWheel = (event: WheelEvent) => {
      if (event.ctrlKey || event.metaKey) return

      // Allow native scrolling inside dialogs (e.g. CommandPalette) and marked scroll containers
      const targetEl = event.target instanceof Element ? event.target : null
      if (document.querySelector('[role="dialog"]') || targetEl?.closest('[data-lenis-prevent]')) {
        return
      }

      event.preventDefault()
      event.stopPropagation()

      const rawDelta =
        event.deltaMode === 1
          ? event.deltaY * 32
          : event.deltaMode === 2
            ? event.deltaY * window.innerHeight
            : event.deltaY
      if (rawDelta === 0) return

      const now = performance.now()
      if (now < lockUntilRef.current) {
        wheelAccumRef.current = 0
        return
      }

      if (
        now - lastWheelAtRef.current > 180 ||
        (wheelAccumRef.current !== 0 && Math.sign(rawDelta) !== Math.sign(wheelAccumRef.current))
      ) {
        wheelAccumRef.current = 0
      }
      lastWheelAtRef.current = now

      wheelAccumRef.current += rawDelta
      if (Math.abs(wheelAccumRef.current) < 20) return

      const direction = wheelAccumRef.current > 0 ? 1 : -1
      wheelAccumRef.current = 0

      const targets = getTargets()
      if (targets.length === 0) return

      const nextIdx = Math.max(0, Math.min(targets.length - 1, targetIdxRef.current + direction))
      if (nextIdx === targetIdxRef.current) return

      lockUntilRef.current = now + STEP_LOCK_MS
      stepToIndex(nextIdx)
    }

    const onKeyDown = (event: KeyboardEvent) => {
      if (document.querySelector('[role="dialog"]')) return
      const tag = (event.target as HTMLElement | null)?.tagName
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return

      const targets = getTargets()
      if (targets.length === 0) return

      let nextIdx: number | null = null
      if (event.key === 'ArrowDown' || event.key === 'PageDown') {
        nextIdx = Math.min(targets.length - 1, targetIdxRef.current + 1)
      } else if (event.key === 'ArrowUp' || event.key === 'PageUp') {
        nextIdx = Math.max(0, targetIdxRef.current - 1)
      } else if (event.key === 'Home') {
        nextIdx = 0
      } else if (event.key === 'End') {
        nextIdx = targets.length - 1
      }

      if (nextIdx === null) return
      event.preventDefault()

      const now = performance.now()
      if (now < lockUntilRef.current) return

      if (nextIdx !== targetIdxRef.current) {
        lockUntilRef.current = now + STEP_LOCK_MS
        stepToIndex(nextIdx)
      }
    }

    window.addEventListener('wheel', onWheel, { passive: false, capture: true })
    window.addEventListener('keydown', onKeyDown)

    return () => {
      window.cancelAnimationFrame(rafId)
      window.removeEventListener('wheel', onWheel, { capture: true })
      window.removeEventListener('keydown', onKeyDown)
      lenis.destroy()
      lenisRef.current = null
      document.documentElement.style.scrollBehavior = prevScrollBehavior
    }
  }, [isLanding, getTargets, stepToIndex])

  return (
    <LandingScrollContext.Provider
      value={{
        activeSection: isLanding ? activeSection : LANDING_SECTIONS[0],
        scrollProgress: isLanding ? scrollProgress : 0,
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
