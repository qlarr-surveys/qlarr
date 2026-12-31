import React from "react";

import { reportReactError } from "~/utils/androidErrorReporter";

export default class AndroidErrorBoundary extends React.Component {
  state = { hasError: false, attempt: 0 };

  static getDerivedStateFromError() {
    return { hasError: true };
  }

  componentDidCatch(error, info) {
    reportReactError(error, info?.componentStack);
  }

  render() {
    if (!this.state.hasError) {
      return <React.Fragment key={this.state.attempt}>{this.props.children}</React.Fragment>;
    }
    return (
      <div style={{ padding: 24, textAlign: "center", fontFamily: "sans-serif" }}>
        <p>Something went wrong.</p>
        <button
          type="button"
          onClick={() => this.setState((s) => ({ hasError: false, attempt: s.attempt + 1 }))}
        >
          Try again
        </button>
      </div>
    );
  }
}
