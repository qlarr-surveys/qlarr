import { forwardRef, useId } from "react";
import styles from "./Account.module.css";

/**
 * A labelled input with its hint and error. Spread react-hook-form's
 * `register()` on it. `children` sit between the input and the error.
 */
export const Field = forwardRef(function Field(
  { label, hint, error, children, describedBy, ...input },
  ref
) {
  const id = useId();
  const hintId = `${id}-hint`;
  const errorId = `${id}-error`;
  const description = [describedBy, hint && hintId, error && errorId]
    .filter(Boolean)
    .join(" ");

  return (
    <div className={styles.field}>
      <label htmlFor={id} className={styles.label}>
        {label}
      </label>
      <input
        ref={ref}
        id={id}
        type="text"
        className={styles.input}
        aria-invalid={Boolean(error)}
        aria-describedby={description || undefined}
        {...input}
      />
      {hint && (
        <p id={hintId} className={styles.hint}>
          {hint}
        </p>
      )}
      {children}
      {error && (
        <p id={errorId} className={styles.error}>
          {error}
        </p>
      )}
    </div>
  );
});
