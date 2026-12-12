import { lazy, Suspense, useEffect } from 'react'
import { QueryErrorResetBoundary } from '@tanstack/react-query'
import { Navigate, Route, Routes, useLocation, useSearchParams } from 'react-router-dom'
import { ErrorBoundary } from './ErrorBoundary'
import { AppShell } from './components/layout/AppShell'
import { PanelSkeleton, Skeleton } from './components/ui/Skeleton'
import { LandingScrollProvider } from './hooks/useSectionScroll'
import { getActiveDefaultDeskHook } from './lib/environment'
import LandingPage from './pages/LandingPage'
import { useEnvironment } from './theme/EnvironmentProvider'

const MarketsPage = lazy(() => import('./pages/MarketsPage'))
const DeskPage = lazy(() => import('./pages/DeskPage'))
const PortfolioPage = lazy(() => import('./pages/PortfolioPage'))
const MakerDashboardPage = lazy(() => import('./pages/MakerDashboardPage'))
const MakerNewDeskPage = lazy(() => import('./pages/MakerNewDeskPage'))
const MakerDeskManagePage = lazy(() => import('./pages/MakerDeskManagePage'))
const DocsPage = lazy(() => import('./docs/DocsPage'))

function SwapRedirect() {
  const [params] = useSearchParams()
  const qs = params.toString()
  const { isDemo, manifestLoading } = useEnvironment()
  const desk = getActiveDefaultDeskHook()
  if (isDemo && manifestLoading) return <RouteFallback />
  if (!desk) return <Navigate to="/markets" replace />
  return <Navigate to={`/desks/${desk}${qs ? `?${qs}` : ''}`} replace />
}

function RouteFallback() {
  return (
    <div
      role="status"
      aria-busy="true"
      aria-label="Loading view"
      className="mx-auto max-w-[920px] space-y-6 px-4 py-12 sm:px-6"
    >
      <Skeleton className="h-3 w-32" />
      <Skeleton className="h-10 w-64" />
      <PanelSkeleton heightClass="h-56" label="Loading page content" />
    </div>
  )
}

function ScrollToTopOnNavigate() {
  const { pathname, hash } = useLocation()
  useEffect(() => {
    if (!hash) {
      window.scrollTo({ top: 0, behavior: 'instant' })
    }
  }, [pathname, hash])
  return null
}

function RouteContent() {
  const { pathname } = useLocation()

  return (
    <QueryErrorResetBoundary>
      {({ reset }) => (
        <ErrorBoundary variant="route" resetKey={pathname} onReset={reset}>
          <Suspense fallback={<RouteFallback />}>
            <Routes>
              <Route path="/" element={<LandingPage />} />
              <Route path="/markets" element={<MarketsPage />} />
              <Route path="/makers" element={<MarketsPage />} />
              <Route path="/desks/:hookAddress" element={<DeskPage />} />
              <Route path="/swap" element={<SwapRedirect />} />
              <Route path="/portfolio" element={<PortfolioPage />} />
              <Route path="/maker" element={<MakerDashboardPage />} />
              <Route path="/maker/new" element={<MakerNewDeskPage />} />
              <Route path="/maker/desks/:hookAddress" element={<MakerDeskManagePage />} />
              <Route path="/docs" element={<DocsPage />} />
              <Route path="/docs/:slug" element={<DocsPage />} />
              <Route path="*" element={<Navigate to="/" replace />} />
            </Routes>
          </Suspense>
        </ErrorBoundary>
      )}
    </QueryErrorResetBoundary>
  )
}

export default function App() {
  const { mode } = useEnvironment()

  return (
    <LandingScrollProvider>
      <ScrollToTopOnNavigate />
      <a className="skip-link" href="#content">
        Skip to content
      </a>
      <AppShell>
        <RouteContent key={mode} />
      </AppShell>
    </LandingScrollProvider>
  )
}
