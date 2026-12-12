import { useState, type ReactNode } from 'react'
import * as Dialog from '@radix-ui/react-dialog'
import { ArrowRight, ArrowUpRight, Menu, Search, X } from 'lucide-react'
import { Link, useLocation } from 'react-router-dom'
import { APP_NAV_ITEMS } from '../../content/landing'
import { LANDING_SECTIONS, useLandingScroll } from '../../hooks/useSectionScroll'
import { explorerAddressUrl } from '../../lib/contracts'
import { getActiveDefaultDeskHook, getActiveExplorerBaseUrl, isLocalApp } from '../../lib/environment'
import { useEnvironment } from '../../theme/EnvironmentProvider'
import { BrandWordmark } from '../shared/BrandWordmark'
import { CommandPalette } from '../shared/CommandPalette'
import { ConfirmActionDialog } from '../ui/ConfirmActionDialog'
import { DemoControlBar } from '../shared/DemoControlBar'
import { ThemeToggle } from '../shared/ThemeToggle'
import { WalletSlot } from '../shared/WalletSlot'

export function AppShell({ children }: { children: ReactNode }) {
  const { pathname } = useLocation()
  const { mode, isDemo, manifest, manifestLoading, refreshManifest } = useEnvironment()

  const [destination, setDestination] = useState<'mainnet' | 'demo' | null>(null)
  function handleSwitchMode(next: 'mainnet' | 'demo') {
    if (next === mode) return
    setMobileOpen(false)
    setDestination(next)
  }

  function enterEnvironment() {
    if (!destination) return
    // A fresh document isolates in-flight reads, forms, wallets and transaction state.
    const path = pathname.startsWith('/maker/') ? '/maker'
      : pathname.startsWith('/desks/') || pathname === '/swap' ? '/markets' : pathname
    window.location.replace(path + '?env=' + destination)
  }
  const { activeSection, scrollToSection } = useLandingScroll()
  const [paletteOpen, setPaletteOpen] = useState(false)
  const [mobileOpen, setMobileOpen] = useState(false)

  const desk = getActiveDefaultDeskHook()
  const deskExplorer = desk ? explorerAddressUrl(desk) : getActiveExplorerBaseUrl()

  const isLanding = pathname === '/'
  const isDocs = pathname.startsWith('/docs')
  const isTradeRoute =
    pathname === '/markets' ||
    pathname === '/makers' ||
    pathname === '/swap' ||
    pathname.startsWith('/desks/')
  const isAppRoute =
    isTradeRoute ||
    pathname === '/portfolio' ||
    pathname === '/maker' ||
    pathname.startsWith('/maker/')

  return (
    <div className="flex min-h-svh flex-col bg-canvas text-ink">
      <header className="sticky top-0 z-40 border-b border-hairline bg-canvas">
        <div className="page-frame flex h-[68px] items-center justify-between gap-4 md:h-[76px]">
          <BrandWordmark />

          <nav className="hidden items-center gap-6 lg:flex" aria-label="Primary navigation">
            {isLanding && (
              <>
                {LANDING_SECTIONS.filter((s) => s.id !== 'overview').map((sec) => {
                  const active = activeSection.id === sec.id
                  return (
                    <button
                      key={sec.id}
                      type="button"
                      aria-current={active ? 'location' : undefined}
                      onClick={() => scrollToSection(sec.id)}
                      className={`inline-flex min-h-[44px] items-center whitespace-nowrap text-[13px] font-medium transition-colors ${
                        active ? 'text-ink underline decoration-accent decoration-2 underline-offset-8' : 'text-ink-secondary hover:text-ink'
                      }`}
                    >
                      {sec.label}
                    </button>
                  )
                })}
                <Link
                  to="/docs"
                  className="inline-flex min-h-[44px] items-center whitespace-nowrap text-[13px] font-medium text-ink-secondary transition-colors hover:text-ink"
                >
                  Docs
                </Link>
              </>
            )}

            {isAppRoute &&
              APP_NAV_ITEMS.map((item) => {
                const active =
                  item.to === '/markets'
                    ? isTradeRoute
                    : pathname === item.to || pathname.startsWith(`${item.to}/`)
                return (
                  <Link
                    key={item.to}
                    to={item.to}
                    className={`inline-flex min-h-[44px] items-center whitespace-nowrap text-[13px] font-medium transition-colors ${
                      active
                        ? 'text-ink underline decoration-accent decoration-2 underline-offset-8'
                        : 'text-ink-secondary hover:text-ink'
                    }`}
                  >
                    {item.label}
                  </Link>
                )
              })}

            {isDocs && (
              <>
                <Link
                  to="/"
                  className="inline-flex min-h-[44px] items-center whitespace-nowrap text-[13px] font-medium text-ink-secondary transition-colors hover:text-ink"
                >
                  Overview
                </Link>
                <Link
                  to="/docs"
                  className="inline-flex min-h-[44px] items-center whitespace-nowrap text-[13px] font-medium text-ink underline decoration-accent decoration-2 underline-offset-8"
                >
                  Docs
                </Link>
              </>
            )}
          </nav>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setPaletteOpen(true)}
              aria-label="Open quick jump command palette"
              className="inline-flex min-h-[40px] items-center gap-2 rounded-[var(--radius-xs)] border border-hairline bg-surface px-3 py-2 text-xs font-medium text-ink-secondary transition-colors hover:border-accent hover:text-ink"
            >
              <Search size={14} aria-hidden="true" />

              <span className="hidden border border-hairline bg-canvas px-1.5 py-0.5 font-mono text-[10px] text-ink xl:inline">
                ⌘K
              </span>
            </button>

            <ThemeToggle compact />

            {isAppRoute && (
              <div
                role="group"
                aria-label="Network environment"
                className="hidden items-center rounded-[var(--radius-xs)] border border-hairline bg-surface p-0.5 sm:inline-flex"
              >
                <button
                  type="button"
                  aria-pressed={mode === 'mainnet'}
                  onClick={() => handleSwitchMode('mainnet')}
                  className={`rounded-[2px] px-2.5 py-1 text-[11px] font-medium transition-colors ${
                    mode === 'mainnet'
                      ? 'bg-ink text-canvas'
                      : 'text-ink-secondary hover:text-ink'
                  }`}
                >
                  Base Mainnet
                </button>
                <button
                  type="button"
                  aria-pressed={mode === 'demo'}
                  onClick={() => handleSwitchMode('demo')}
                  className={`rounded-[2px] px-2.5 py-1 text-[11px] font-medium transition-colors ${
                    mode === 'demo'
                      ? 'bg-accent text-accent-on'
                      : 'text-ink-secondary hover:text-ink'
                  }`}
                >
                  Demo
                </button>
              </div>
            )}

            {isAppRoute ? (
              !isDemo && <div className="hidden sm:inline-flex"><WalletSlot /></div>
            ) : (
              <Link
                to="/markets"
                className="hidden min-h-[40px] items-center gap-2 rounded-[var(--radius-xs)] bg-ink px-3.5 py-2 text-[13px] font-medium whitespace-nowrap text-canvas transition-colors hover:bg-accent hover:text-accent-on lg:inline-flex"
              >
                <span>Open app</span>
                <ArrowRight size={14} aria-hidden="true" />
              </Link>
            )}

            <Dialog.Root open={mobileOpen} onOpenChange={setMobileOpen}>
              <Dialog.Trigger asChild>
                <button
                  type="button"
                  aria-label="Open navigation menu"
                  className="inline-flex h-10 w-10 items-center justify-center rounded-[var(--radius-xs)] border border-hairline text-ink lg:hidden"
                >
                  <Menu size={18} aria-hidden="true" />
                </button>
              </Dialog.Trigger>
              <Dialog.Portal>
                <Dialog.Overlay className="fixed inset-0 z-50 bg-[#050129]/60" />
                <Dialog.Content
                  aria-describedby={undefined}
                  className="fixed inset-y-0 right-0 z-50 flex w-[min(320px,86vw)] flex-col gap-5 border-l border-hairline bg-canvas p-5 text-ink"
                >
                  <div className="flex items-center justify-between border-b border-hairline pb-3.5">
                    <Dialog.Title className="m-0 text-lg font-semibold">Moonglade</Dialog.Title>
                    <Dialog.Close asChild>
                      <button
                        type="button"
                        aria-label="Close menu"
                        className="inline-flex h-10 w-10 items-center justify-center border border-hairline text-ink"
                      >
                        <X size={18} aria-hidden="true" />
                      </button>
                    </Dialog.Close>
                  </div>

                  <nav className="flex flex-col" aria-label="Mobile navigation">
                    {isAppRoute ? (
                      APP_NAV_ITEMS.map((item) => (
                        <Link
                          key={item.to}
                          to={item.to}
                          onClick={() => setMobileOpen(false)}
                          className="flex min-h-[48px] items-center justify-between border-b border-hairline px-2 text-base font-medium"
                        >
                          <span>{item.label}</span>
                          <ArrowRight size={15} aria-hidden="true" />
                        </Link>
                      ))
                    ) : (
                      <>
                        {isLanding &&
                          LANDING_SECTIONS.filter((s) => s.id !== 'overview').map((sec) => (
                            <button
                              key={sec.id}
                              type="button"
                              onClick={() => {
                                setMobileOpen(false)
                                scrollToSection(sec.id)
                              }}
                              className="flex min-h-[48px] items-center justify-between border-b border-hairline px-2 text-left text-base font-medium"
                            >
                              <span>{sec.label}</span>
                              <ArrowRight size={15} aria-hidden="true" />
                            </button>
                          ))}
                        {isDocs && (
                          <Link
                            to="/"
                            onClick={() => setMobileOpen(false)}
                            className="flex min-h-[48px] items-center justify-between border-b border-hairline px-2 text-base font-medium"
                          >
                            <span>Overview</span>
                            <ArrowRight size={15} aria-hidden="true" />
                          </Link>
                        )}
                        <Link
                          to="/docs"
                          onClick={() => setMobileOpen(false)}
                          className="flex min-h-[48px] items-center justify-between border-b border-hairline px-2 text-base font-medium"
                        >
                          <span>Docs</span>
                          <ArrowRight size={15} aria-hidden="true" />
                        </Link>
                      </>
                    )}
                  </nav>

                  <div className="mt-auto space-y-3">
                    {isAppRoute && (
                      <div
                        role="group"
                        aria-label="Mobile network environment"
                        className="grid grid-cols-2 rounded-[var(--radius-xs)] border border-hairline bg-surface p-0.5"
                      >
                        <button
                          type="button"
                          aria-pressed={mode === 'mainnet'}
                          onClick={() => handleSwitchMode('mainnet')}
                          className={`rounded-[2px] py-2 text-xs font-medium transition-colors ${
                            mode === 'mainnet'
                              ? 'bg-ink text-canvas'
                              : 'text-ink-secondary hover:text-ink'
                          }`}
                        >
                          Base Mainnet
                        </button>
                        <button
                          type="button"
                          aria-pressed={mode === 'demo'}
                          onClick={() => handleSwitchMode('demo')}
                          className={`rounded-[2px] py-2 text-xs font-medium transition-colors ${
                            mode === 'demo'
                              ? 'bg-accent text-accent-on'
                              : 'text-ink-secondary hover:text-ink'
                          }`}
                        >
                          Demo
                        </button>
                      </div>
                    )}
                    {isAppRoute ? (
                      <WalletSlot primary />
                    ) : (
                      <Link
                        to="/markets"
                        onClick={() => setMobileOpen(false)}
                        className="swiss-btn-primary w-full"
                      >
                        <span>Open app</span>
                        <ArrowRight size={16} aria-hidden="true" />
                      </Link>
                    )}
                  </div>
                </Dialog.Content>
              </Dialog.Portal>
            </Dialog.Root>
          </div>
        </div>
      </header>
      {isAppRoute && (isDemo
        ? <DemoControlBar />
        : <div className="border-b border-hairline bg-surface px-[var(--page-gutter)] py-2 text-xs font-medium">
            Base Mainnet · Real funds
          </div>)}
      <ConfirmActionDialog
        open={destination !== null}
        onOpenChange={(open) => { if (!open) setDestination(null) }}
        title={destination === 'demo' ? 'Enter Demo?' : 'Switch to Base Mainnet?'}
        description={destination === 'demo'
          ? `Use a separate demo wallet and test funds on the ${isLocalApp() ? 'local' : 'hosted'} Base fork.`
          : 'Your connected wallet will sign transactions on Base Mainnet using real funds.'}
        confirmLabel={destination === 'demo' ? 'Enter Demo' : 'Enter Base Mainnet'}
        tone={destination === 'mainnet' ? 'warning' : 'default'}
        onConfirm={enterEnvironment}
      />

      <CommandPalette open={paletteOpen} onOpenChange={setPaletteOpen} />

      <div id="content" className="min-w-0 flex-1">
        {isAppRoute && isDemo && !manifest ? (
          <div className="page-frame py-16" role="status">
            <h1 className="text-3xl font-medium">{manifestLoading ? 'Preparing the demo…' : 'Demo unavailable'}</h1>
            {!manifestLoading && (
              <>
                <p className="my-5 text-ink-secondary">
                  {isLocalApp() ? 'Start the local fork and gateway with pnpm dev, then retry.' : 'We could not reach the demo service. Retry or explore the example on the home page.'}
                </p>
                <button className="swiss-btn-primary" type="button" onClick={() => void refreshManifest()}>Retry demo</button>
                <Link className="ml-5 underline" to="/">Back to overview</Link>
              </>
            )}
          </div>
        ) : children}
      </div>

      <footer className="border-t border-hairline bg-canvas">
        <div className="page-frame flex flex-wrap items-center justify-between gap-4 py-6 text-xs text-ink-muted">
          <span>© {new Date().getFullYear()} Moonglade</span>
          <nav className="flex flex-wrap items-center gap-5" aria-label="Footer links">
            {isLanding && (
              <Link to="/docs/whitepaper" className="hover:text-ink">
                Whitepaper
              </Link>
            )}
            <a
              href="https://github.com/mgnfy-view/moonglade"
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1 hover:text-ink"
            >
              <span>GitHub</span>
              <ArrowUpRight size={12} aria-hidden="true" />
            </a>
            {isAppRoute && deskExplorer && (
              <a
                href={deskExplorer}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1 hover:text-ink"
              >
                <span>{isDemo ? 'Demo Explorer' : 'Base Explorer'}</span>
                <ArrowUpRight size={12} aria-hidden="true" />
              </a>
            )}
          </nav>
        </div>
      </footer>
    </div>
  )
}
