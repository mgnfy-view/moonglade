import { Component, type ErrorInfo, type ReactNode } from 'react'

interface ErrorBoundaryProps {
  children: ReactNode
  variant?: 'root' | 'route'
  resetKey?: string
  onReset?: () => void
}

interface ErrorBoundaryState {
  failed: boolean
  errorMessage: string | null
  lastResetKey?: string
}

export class ErrorBoundary extends Component<ErrorBoundaryProps, ErrorBoundaryState> {
  state: ErrorBoundaryState = {
    failed: false,
    errorMessage: null,
    lastResetKey: this.props.resetKey,
  }

  static getDerivedStateFromError(error: Error): Partial<ErrorBoundaryState> {
    return {
      failed: true,
      errorMessage: error.message || 'Unexpected rendering error.',
    }
  }

  static getDerivedStateFromProps(
    props: ErrorBoundaryProps,
    state: ErrorBoundaryState,
  ): Partial<ErrorBoundaryState> | null {
    if (props.resetKey !== state.lastResetKey) {
      return {
        failed: false,
        errorMessage: null,
        lastResetKey: props.resetKey,
      }
    }
    return null
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('Moonglade boundary caught render error', error, info.componentStack)
  }

  private handleRetry = () => {
    this.props.onReset?.()
    this.setState({ failed: false, errorMessage: null })
  }

  render() {
    if (!this.state.failed) return this.props.children

    const isRoute = this.props.variant === 'route'
    if (isRoute) {
      return (
        <div className="mx-auto max-w-[640px] px-4 py-16 sm:px-6">
          <div className="border border-hairline bg-surface p-8 text-ink">
            <p className="font-mono text-[11px] uppercase tracking-[0.14em] text-ink-muted">
              Moonglade · Base
            </p>
            <h1 className="mt-2 text-[26px] font-medium tracking-tight text-ink">
              Unable to render this view.
            </h1>
            <p className="mt-2 text-[14px] leading-[1.55] text-ink-secondary">
              {this.state.errorMessage ??
                'Your funds remain untouched in your wallet or on Morpho Midnight.'}
            </p>
            <div className="mt-6 flex flex-wrap gap-3">
              <button
                type="button"
                onClick={this.handleRetry}
                className="swiss-btn-primary px-5 py-2.5 text-[13px]"
              >
                Retry view
              </button>
              <button
                type="button"
                onClick={() => window.location.reload()}
                className="swiss-btn-secondary px-5 py-2.5 text-[13px]"
              >
                Reload page
              </button>
            </div>
          </div>
        </div>
      )
    }

    return (
      <main className="min-h-screen bg-canvas px-[8vw] py-[10vh] text-ink">
        <p className="font-mono text-[11px] uppercase tracking-[0.14em] text-ink-muted">
          Moonglade / Base
        </p>
        <h1 className="mt-3 text-[34px] font-medium tracking-tight text-ink">
          The app could not load.
        </h1>
        <p className="mt-2 max-w-[48ch] text-[15px] leading-[1.6] text-ink-secondary">
          Reload the page to reconnect. Your assets remain in your wallet or on Morpho Midnight.
        </p>
        <button
          type="button"
          onClick={() => window.location.reload()}
          className="swiss-btn-primary mt-6 px-5 py-2.5 text-[14px]"
        >
          Reload
        </button>
      </main>
    )
  }
}
