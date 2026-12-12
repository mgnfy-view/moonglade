import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { MemoryRouter } from 'react-router-dom'
import { expect, it, vi } from 'vitest'
import { LandingScrollProvider } from '../../hooks/useSectionScroll'
import { AppShell } from './AppShell'

const env = vi.hoisted(() => ({ mode: 'demo', isDemo: true, manifest: null, manifestLoading: false }))
vi.mock('../../theme/EnvironmentProvider', () => ({ useEnvironment: () => env }))
vi.mock('../shared/CommandPalette', () => ({ CommandPalette: () => null }))
vi.mock('../shared/ThemeToggle', () => ({ ThemeToggle: () => null }))
vi.mock('../shared/DemoControlBar', () => ({ DemoControlBar: () => null }))
vi.mock('../shared/WalletSlot', () => ({ WalletSlot: () => null }))

function render(path: string) {
  const shell = createElement(AppShell, { children: 'Market results' })
  return renderToStaticMarkup(createElement(MemoryRouter, { initialEntries: [path] },
    createElement(LandingScrollProvider, { children: shell })))
}

it('keeps unavailable demo data distinct from empty markets while leaving public pages accessible', () => {
  env.manifestLoading = true
  expect(render('/markets')).toContain('Preparing the demo')
  expect(render('/markets')).not.toContain('Market results')
  env.manifestLoading = false
  for (const route of ['/markets', '/portfolio', '/maker', '/desks/123']) {
    const html = render(route)
    expect(html).toContain('Retry demo')
    expect(html).not.toContain('Market results')
  }
  expect(render('/docs')).toContain('Market results')
  expect(render('/')).toContain('Market results')
})
