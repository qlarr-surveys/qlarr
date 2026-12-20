import { forwardRef } from "react";
import styles from "./Account.module.css";

/** `variant` is "primary", "secondary" or "danger". */
export const Button = forwardRef(function Button(
  { variant = "secondary", loading = false, disabled, children, ...other },
  ref
) {
  return (
    <button
      ref={ref}
      type="button"
      className={`${styles.button} ${styles[variant]}`}
      disabled={disabled || loading}
      aria-busy={loading || undefined}
      {...other}
    >
      {loading && <span className={styles.spinner} aria-hidden="true" />}
      {children}
    </button>
  );
});
