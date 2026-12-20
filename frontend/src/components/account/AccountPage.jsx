import { useEffect, useRef } from "react";
import { ArrowLeft } from "lucide-react";
import { useTranslation } from "react-i18next";
import { NAMESPACES } from "~/hooks/useNamespaceLoader";
import styles from "./Account.module.css";

/**
 * The frame of Profile and Manage users: a top bar with the way back, then the
 * page's heading and content. It replaces the app's general header.
 */
export function AccountPage({
  title,
  subtitle,
  action,
  width,
  onBack,
  children,
}) {
  const { t } = useTranslation(NAMESPACES.MANAGE);
  const heading = useRef(null);

  // The page was opened from a menu that is gone now: start from its title.
  useEffect(() => {
    heading.current?.focus();
  }, []);

  return (
    <div className={styles.page}>
      <header className={styles.topBar}>
        <button type="button" className={styles.back} onClick={onBack}>
          <ArrowLeft size={17} aria-hidden="true" className={styles.backIcon} />
          {t("account.back")}
        </button>
        <span aria-hidden="true" className={styles.topBarDivider} />
        <img src="/qlarr.png" alt="Qlarr" className={styles.logo} />
        <nav aria-label={t("account.breadcrumb")} className={styles.breadcrumb}>
          <span className={styles.breadcrumbParent}>{t("account.title")}</span>
          <span aria-hidden="true" className={styles.breadcrumbParent}>
            ›
          </span>
          <span aria-current="page" className={styles.breadcrumbCurrent}>
            {title}
          </span>
        </nav>
      </header>

      <main className={styles.content} style={{ maxWidth: width }}>
        <div className={styles.heading}>
          <div className={styles.headingText}>
            <h1 ref={heading} tabIndex={-1} className={styles.title}>
              {title}
            </h1>
            <p className={styles.subtitle}>{subtitle}</p>
          </div>
          {action}
        </div>
        {children}
      </main>
    </div>
  );
}
