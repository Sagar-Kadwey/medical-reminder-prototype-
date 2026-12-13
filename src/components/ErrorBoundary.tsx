// Medical Reminder — Firebase Edition (v2.0.0)
import React from 'react';
import { AlertTriangle, RotateCcw } from 'lucide-react';

interface ErrorBoundaryState {
  hasError: boolean;
  errorMessage: string;
}

export class ErrorBoundary extends React.Component<
  { children: React.ReactNode },
  ErrorBoundaryState
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, errorMessage: '' };
  }

  static getDerivedStateFromError(error: unknown): ErrorBoundaryState {
    let errorMessage =
      error instanceof Error ? error.message : 'An unexpected error occurred.';
    try {
      const parsed = JSON.parse(errorMessage) as {
        error?: string;
        operationType?: string;
        path?: string;
      };
      if (parsed?.error) {
        errorMessage = parsed.path
          ? `${parsed.error} (${parsed.operationType || 'operation'} on ${parsed.path})`
          : parsed.error;
      }
    } catch {
      // plain string message
    }
    return {
      hasError: true,
      errorMessage,
    };
  }

  componentDidCatch(error: unknown) {
    console.error('Unhandled application error:', error);
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen bg-[#F7F8FA] flex items-center justify-center p-6">
          <div className="max-w-md w-full bg-white border border-zinc-200 rounded-2xl p-6 shadow-xs text-center space-y-4">
            <div className="w-11 h-11 rounded-2xl bg-red-50 text-red-700 flex items-center justify-center mx-auto">
              <AlertTriangle className="w-5 h-5" aria-hidden="true" />
            </div>
            <div className="space-y-1.5">
              <h1 className="font-display text-lg font-bold text-zinc-900">
                Something went wrong
              </h1>
              <p className="text-xs text-zinc-600 leading-relaxed">
                {this.state.errorMessage}
              </p>
            </div>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="min-h-[42px] px-4 py-2 bg-orange-700 hover:bg-orange-800 text-white text-sm font-semibold rounded-xl inline-flex items-center gap-2 cursor-pointer"
            >
              <RotateCcw className="w-4 h-4" aria-hidden="true" />
              <span>Reload Workspace</span>
            </button>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
