import { Component, type ErrorInfo, type ReactNode } from 'react'

interface ComponentErrorBoundaryProps {
  children: ReactNode
  label: string
}

interface ComponentErrorBoundaryState {
  error: Error | null
}

export class ComponentErrorBoundary extends Component<
  ComponentErrorBoundaryProps,
  ComponentErrorBoundaryState
> {
  state: ComponentErrorBoundaryState = { error: null }

  static getDerivedStateFromError(error: Error): ComponentErrorBoundaryState {
    return { error }
  }

  componentDidCatch(error: Error, info: ErrorInfo): void {
    console.error(`${this.props.label} failed and was isolated.`, error, info.componentStack)
  }

  private reset = (): void => {
    this.setState({ error: null })
  }

  render() {
    if (this.state.error) {
      return (
        <section className="component-error-fallback" role="alert">
          <strong>{this.props.label} could not be rendered</strong>
          <span>{this.state.error.message || 'An unexpected component error occurred.'}</span>
          <button onClick={this.reset} type="button">Reset Component</button>
        </section>
      )
    }
    return this.props.children
  }
}
