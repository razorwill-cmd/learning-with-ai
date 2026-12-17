import React from 'react';
import { reportClientError } from '../lib/clientTelemetry';
import { Button } from '@/src/components/ui/button';

interface Props {
  resetKey?: string; // moving to another page tries again
  quiet?: boolean; // for an extra the page can do without: show nothing
  children: React.ReactNode;
}

// Without one, React takes the whole app off the screen when any part of it fails.
export class ErrorBoundary extends React.Component<Props, { failed: boolean }> {
  state = { failed: false };

  static getDerivedStateFromError() { return { failed: true }; }

  componentDidCatch(error: unknown, info: React.ErrorInfo) {
    const e = error instanceof Error ? error : new Error(String(error));
    reportClientError({ kind: 'crash', message: `${e.name}: ${e.message}`, stack: `${e.stack ?? ''}\n${info.componentStack ?? ''}`.trim() });
  }

  componentDidUpdate(before: Props) {
    if (this.state.failed && before.resetKey !== this.props.resetKey) this.setState({ failed: false });
  }

  render() {
    if (!this.state.failed) return this.props.children;
    if (this.props.quiet) return null;
    return (
      <div role="alert" className="grid h-full min-h-60 place-items-center p-6 text-center">
        <div className="max-w-sm">
          <h1 className="text-lg font-semibold">This page stopped working</h1>
          <p className="mt-1 text-sm text-brand-text-muted">Something went wrong while showing it. Reload to try again; anything already saved is safe.</p>
          <div className="mt-4 flex justify-center gap-2">
            <Button onClick={() => window.location.reload()} className="px-4 py-2 text-sm">Reload</Button>
            <Button asChild variant="outline" className="px-4 py-2 text-sm"><a href="/">Home</a></Button>
          </div>
        </div>
      </div>
    );
  }
}
