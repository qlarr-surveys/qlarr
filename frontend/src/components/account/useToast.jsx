import { useCallback, useEffect, useState } from "react";
import { Info } from "lucide-react";
import styles from "./Account.module.css";

const VISIBLE_MS = 4500;

/**
 * `const [toast, showToast] = useToast()`: render `toast` once in the page and
 * call `showToast(message)`. The live region stays mounted while empty, so
 * screen readers announce each message.
 */
export function useToast() {
  const [message, setMessage] = useState(null);

  useEffect(() => {
    if (!message) return undefined;
    const timer = setTimeout(() => setMessage(null), VISIBLE_MS);
    return () => clearTimeout(timer);
  }, [message]);

  // An object, so showing the same text twice restarts the timer.
  const showToast = useCallback((text) => setMessage({ text }), []);

  const toast = (
    <div role="status">
      {message && (
        <div className={styles.toast}>
          <Info size={16} aria-hidden="true" className={styles.toastIcon} />
          <span>{message.text}</span>
        </div>
      )}
    </div>
  );

  return [toast, showToast];
}
