'use client'

import { Component, type ErrorInfo, type ReactNode } from 'react'

type BoundaryProps = { children: ReactNode; onLeave: () => void }
type BoundaryState = { message: string | null }

/** A LiveKit render throw stays in the dock. It must not blank the document. */
export class CallStageBoundary extends Component<BoundaryProps, BoundaryState> {
  state: BoundaryState = { message: null }

  static getDerivedStateFromError(error: Error): BoundaryState {
    return { message: error.message || 'Call could not open' }
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('[call-stage]', error, info.componentStack)
  }

  render() {
    if (!this.state.message) return this.props.children
    return (
      <div className="flex w-[350px] flex-col gap-3 rounded-[15px] bg-zinc-950 p-4 text-sm text-white shadow-lg">
        <p>{this.state.message}</p>
        <button
          type="button"
          className="self-end rounded-full bg-red-600 px-3 py-1 text-xs"
          onClick={this.props.onLeave}
        >
          End
        </button>
      </div>
    )
  }
}
