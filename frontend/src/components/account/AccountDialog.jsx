import { useId } from "react";
import { Modal } from "@mui/material";
import { X } from "lucide-react";
import { useTranslation } from "react-i18next";
import { NAMESPACES } from "~/hooks/useNamespaceLoader";
import styles from "./Account.module.css";

const overlay = {
  display: "flex",
  alignItems: "center",
  justifyContent: "center",
  p: 2,
  "& .MuiBackdrop-root": { backgroundColor: "rgba(14, 19, 56, 0.45)" },
};

/**
 * A dialog of the account pages. MUI's Modal keeps the focus inside and gives
 * it back on close. Escape closes; a click outside doesn't, so a stray click
 * can't throw away what was typed.
 *
 * `alert` is for a short question: it has no close button, only its answers.
 */
export function AccountDialog({
  title,
  text,
  width,
  alert = false,
  onClose,
  children,
}) {
  const { t } = useTranslation(NAMESPACES.MANAGE);
  const id = useId();

  return (
    <Modal
      open
      sx={overlay}
      onClose={(_event, reason) => {
        if (reason !== "backdropClick") onClose();
      }}
    >
      <div
        role={alert ? "alertdialog" : "dialog"}
        aria-modal="true"
        aria-labelledby={`${id}-title`}
        aria-describedby={text ? `${id}-text` : undefined}
        className={styles.dialog}
        style={{ maxWidth: width }}
      >
        <div className={styles.dialogHead}>
          <h2 id={`${id}-title`} dir="auto" className={styles.dialogTitle}>
            {title}
          </h2>
          {!alert && (
            <button
              type="button"
              className={styles.dialogClose}
              aria-label={t("action_btn.close")}
              title={t("action_btn.close")}
              onClick={onClose}
            >
              <X size={16} aria-hidden="true" />
            </button>
          )}
        </div>
        {text && (
          <p id={`${id}-text`} className={styles.dialogText}>
            {text}
          </p>
        )}
        {children}
      </div>
    </Modal>
  );
}

/** The dialog's buttons, under an error that belongs to no single field. */
export function DialogActions({ error, children }) {
  return (
    <div className={styles.dialogActions}>
      {error && (
        <p role="alert" className={styles.error}>
          {error}
        </p>
      )}
      {children}
    </div>
  );
}
