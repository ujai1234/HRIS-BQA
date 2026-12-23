import React, { ErrorInfo, ReactNode } from 'react';
import { Page500 } from './pages/Page500';

interface Props {
  children: ReactNode;
}

interface State {
  hasError: boolean;
  error?: Error;
}

export class ErrorBoundary extends React.Component<Props, State> {
  public state: State = {
    hasError: false
  };

  public static getDerivedStateFromError(error: Error): State {
    return { hasError: true, error };
  }

  public componentDidCatch(error: Error, errorInfo: ErrorInfo) {
    console.error('Uncaught runtime error:', error, errorInfo);
  }

  // Inherited at runtime; align the local React declaration with the class API.
  declare readonly props: Readonly<Props>;
  declare setState: (state: Partial<State>) => void;

  public handleReset = () => {
    this.setState({ hasError: false, error: undefined });
  };

  public render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen bg-[#ebedef] dark:bg-[#131924] flex items-center justify-center p-4">
          <Page500 onReset={this.handleReset} error={this.state.error} />
        </div>
      );
    }

    return this.props.children;
  }
}
