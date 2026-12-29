const BRIDGE_EXCEPTION = "Java exception was raised during method invocation";

function send(kind, message, stack, componentStack) {
  if (String(message ?? "").includes(BRIDGE_EXCEPTION)) return;
  try {
    window["Android"]?.reportError?.(
      JSON.stringify({ v: 1, kind, message: String(message ?? ""), stack, componentStack })
    );
  } catch (_) {}
}

export function reportUncaughtErrorsToAndroid() {
  window.addEventListener("error", (e) => {
    send("js_error", e.message, e.error?.stack);
  });
  window.addEventListener("unhandledrejection", (e) => {
    send("unhandled_rejection", e.reason?.message ?? e.reason, e.reason?.stack);
  });
}

export function reportReactError(error, componentStack) {
  send("react_render_error", error?.message ?? error, error?.stack, componentStack);
}
