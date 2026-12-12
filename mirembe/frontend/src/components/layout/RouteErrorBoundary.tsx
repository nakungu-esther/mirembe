import { Component, type ErrorInfo, type ReactNode } from 'react';
import { ErrorState } from '@/components/common/ErrorState';

/** Catches render errors in a page so the rest of the workspace keeps working. */
export class RouteErrorBoundary extends Component<{ children: ReactNode }, { error: unknown }> {
  override state = { error: null as unknown };
  static getDerivedStateFromError(error: unknown) {
    return { error };
  }
  override componentDidCatch(error: unknown, info: ErrorInfo) {
    console.error('Page failed to render', error, info.componentStack);
  }
  override render() {
    if (this.state.error) {
      return <ErrorState error={this.state.error} title="This page failed to load" onRetry={() => this.setState({ error: null })} />;
    }
    return this.props.children;
  }
}
