import React, { useEffect, useRef } from "react";
import { useTranslation } from "react-i18next";
import { TriangleAlert, X } from "lucide-react";
import { NAMESPACES } from "~/hooks/useNamespaceLoader";
import styles from "./CalculationsSurvey.module.css";

// The rules below follow the expression validator (@qlarr/survey-engine-script)
// and the calculation engine. Every example has been checked against both.

const REFERENCES = [
  { code: "Q1.value", key: "ref_value" },
  { code: "Q1A1.value", key: "ref_row" },
  { code: "Q1Aother.value", key: "ref_other" },
  { code: "Q1.value_meta", key: "ref_value_meta" },
  { code: "Survey.mode", key: "ref_mode" },
  { code: "Survey.disqualified", key: "ref_disqualified" },
];

const TYPES = [
  { key: "type_text", example: '"hello"' },
  { key: "type_number", example: "42" },
  { key: "type_nps", example: "9" },
  { key: "type_scq", example: '"A1"' },
  { key: "type_mcq", example: '["A1", "A3"]' },
  { key: "type_scq_array", example: '"Ac2"' },
  { key: "type_mcq_array", example: '["Ac1", "Ac3"]' },
  { key: "type_ranking", example: "2" },
  { key: "type_date", example: '"2001-05-03 00:00:00"' },
  { key: "type_time", example: '"1970-01-01 14:30:00"' },
  { key: "type_file", example: '{"filename": "cv.pdf", "size": 1024, "type": "application/pdf", …}' },
];

const RULES = [
  { key: "rule_single", example: 'Q1.value >= 9 ? "high" : Q1.value >= 5 ? "mid" : "low"' },
  { key: "rule_no_statements" },
  { key: "rule_concat", example: 'Q1.value + " years"' },
  { key: "rule_global", example: "Number.parseInt(Q1.value)" },
  { key: "rule_brackets", example: 'QlarrScripts.safeAccess(Q1.value_meta, "en")' },
  { key: "rule_object", example: '({"min": Q1.value, "max": Q2.value})' },
  { key: "rule_callbacks", example: '(Q1.value || []).filter((a) => a !== "A1").length' },
  { key: "rule_limits" },
];

const FUNCTIONS = [
  { key: "fn_math", code: "Math.round(x), Math.floor, Math.ceil, Math.abs, Math.min, Math.max, Math.pow, Math.sqrt, Math.log, Math.PI, …" },
  { key: "fn_number", code: "Number.parseInt(x), Number.parseFloat(x), Number.isFinite(x), Number.isInteger(x), Number.isNaN(x), x.toFixed(2), x.toPrecision(3)" },
  { key: "fn_date", code: "new Date(...), Date.now(), Date.parse(x), d.getFullYear(), d.getMonth(), d.getDate(), d.getDay(), d.getTime(), …" },
  { key: "fn_object", code: "Object.keys(o), Object.entries(o)" },
  { key: "fn_text", code: "s.length, s.includes, s.startsWith, s.endsWith, s.indexOf, s.slice, s.substring, s.toLowerCase, s.toUpperCase, s.trim, s.replace, s.replaceAll, s.split, s.match, s.padStart, /^a/.test(s), new RegExp(...)" },
  { key: "fn_lists", code: "l.length, l.includes, l.indexOf, l.at, l.filter, l.map, l.reduce, l.some, l.find, l.findIndex, l.slice, l.toSorted, l.toReversed, l.toString" },
  { key: "fn_qlarr", code: 'QlarrScripts.isVoid(x), QlarrScripts.isNotVoid(x), QlarrScripts.wordCount(text), QlarrScripts.hasDuplicates(list), QlarrScripts.safeAccess(obj, "key"), QlarrScripts.listStrings(list, "en"), QlarrScripts.stripTags(html), QlarrScripts.isValidSqlDateTime(x), QlarrScripts.sqlDateTimeToDate(x), QlarrScripts.formatSqlDate(x, "DD/MM/YYYY")' },
];

const PITFALLS = ["pit_unanswered", "pit_dates", "pit_lists", "pit_join"];

const EXAMPLES = [
  { key: "ex_age_group", code: 'QlarrScripts.isVoid(Qage.value) ? undefined : Qage.value < 18 ? "minor" : "adult"' },
  { key: "ex_nps_group", code: 'QlarrScripts.isVoid(Qnps.value) ? undefined : Qnps.value >= 9 ? "promoter" : Qnps.value >= 7 ? "passive" : "detractor"' },
  { key: "ex_bmi", code: "Math.round(Qweight.value / Math.pow(Qheight.value / 100, 2) * 10) / 10" },
  { key: "ex_total", code: "(Qa.value || 0) + (Qb.value || 0)" },
  { key: "ex_selected_count", code: "(Qfruits.value || []).length" },
  { key: "ex_picked", code: '(Qfruits.value || []).includes("A2")' },
  { key: "ex_choices", code: 'QlarrScripts.listStrings(Qfruits.value || [], "en")' },
  { key: "ex_birth_year", code: "QlarrScripts.isValidSqlDateTime(Qdob.value) ? QlarrScripts.sqlDateTimeToDate(Qdob.value).getFullYear() : undefined" },
  { key: "ex_words", code: "QlarrScripts.wordCount(Qcomment.value)" },
  { key: "ex_offline", code: 'Survey.mode === "offline"' },
  { key: "ex_range", code: '({"min": Math.min(Qa.value, Qb.value), "max": Math.max(Qa.value, Qb.value)})' },
];

/**
 * The sections, in the order they appear, for the chips under the title.
 * The chips carry their own short labels; the headings' own titles are
 * sentences, too long to sit in a row of chips.
 */
const SECTIONS = [
  { id: "references", chip: "toc_references" },
  { id: "types", chip: "toc_types" },
  { id: "results", chip: "toc_results" },
  { id: "rules", chip: "toc_rules" },
  { id: "functions", chip: "toc_functions" },
  { id: "pitfalls", chip: "toc_pitfalls" },
  { id: "examples", chip: "toc_examples" },
];

function Code({ children, block }) {
  return block ? (
    <code dir="ltr" className={styles.codeBlock}>
      {children}
    </code>
  ) : (
    <code dir="ltr" className={styles.code}>
      {children}
    </code>
  );
}

/** A side panel explaining how to write a calculation expression. */
function ExpressionHelp({ open, onClose }) {
  const { t } = useTranslation(NAMESPACES.MANAGE);
  const h = (key, options) => t(`calculations.help.${key}`, options);
  const panel = useRef(null);
  const closeButton = useRef(null);

  // The panel takes focus when it opens, and gives it back on close.
  useEffect(() => {
    if (!open) return undefined;
    const previous = document.activeElement;
    closeButton.current?.focus();
    return () => {
      if (previous instanceof HTMLElement) previous.focus();
    };
  }, [open]);

  if (!open) return null;

  // Escape closes; Tab stays inside the panel.
  const onKeyDown = (event) => {
    if (event.key === "Escape") {
      event.preventDefault();
      onClose();
      return;
    }
    if (event.key !== "Tab" || !panel.current) return;
    const focusable = panel.current.querySelectorAll(
      'button, [href], input, select, textarea, [tabindex]:not([tabindex="-1"])'
    );
    if (focusable.length === 0) return;
    const first = focusable[0];
    const last = focusable[focusable.length - 1];
    if (event.shiftKey && document.activeElement === first) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && document.activeElement === last) {
      event.preventDefault();
      first.focus();
    }
  };

  const goTo = (id) => {
    panel.current
      ?.querySelector(`#calculations-help-${id}`)
      ?.scrollIntoView({ block: "start", behavior: "smooth" });
  };

  return (
    <div className={styles.scrim}>
      <button
        type="button"
        className={styles.scrimBack}
        aria-label={h("close")}
        onClick={onClose}
      />
      <aside
        ref={panel}
        id="calculations-help"
        role="dialog"
        aria-modal="true"
        aria-labelledby="calculations-help-title"
        tabIndex={-1}
        className={styles.drawer}
        onKeyDown={onKeyDown}
      >
        <div className={styles.drawerHead}>
          <h2 id="calculations-help-title" className={styles.drawerTitle}>
            {h("title")}
          </h2>
          <button
            ref={closeButton}
            type="button"
            className={styles.drawerClose}
            aria-label={h("close")}
            title={h("close")}
            onClick={onClose}
          >
            <X size={20} aria-hidden="true" />
          </button>
        </div>

        <nav className={styles.toc} aria-label={h("title")}>
          {SECTIONS.map(({ id, chip }) => (
            <button
              key={id}
              type="button"
              className={styles.tocChip}
              onClick={() => goTo(id)}
            >
              {h(chip)}
            </button>
          ))}
        </nav>

        <div className={styles.drawerBody}>
          <p className={styles.drawerText}>{h("intro")}</p>
          <p className={`${styles.drawerText} ${styles.drawerMuted}`}>
            {h("test_hint")}
          </p>
          <p className={styles.drawerNotice} role="note">
            <span aria-hidden="true" className={styles.noticeIcon}>
              <TriangleAlert size={16} />
            </span>
            <span>{t("calculations.design_warning")}</span>
          </p>

          <h3 id="calculations-help-references" className={styles.drawerHeading}>
            {h("references_title")}
          </h3>
          {REFERENCES.map(({ code, key }) => (
            <p key={key} className={styles.drawerText}>
              <Code>{code}</Code> — {h(key)}
            </p>
          ))}
          <p className={`${styles.drawerText} ${styles.drawerMuted}`}>
            {h("ref_unanswered")}
          </p>

          <h3 id="calculations-help-types" className={styles.drawerHeading}>
            {h("types_title")}
          </h3>
          <table className={styles.drawerTable}>
            <thead>
              <tr>
                <th scope="col" className={styles.drawerTh}>
                  {h("type_col_question")}
                </th>
                <th scope="col" className={styles.drawerTh}>
                  {h("type_col_value")}
                </th>
                <th scope="col" className={styles.drawerTh}>
                  {h("type_col_example")}
                </th>
              </tr>
            </thead>
            <tbody>
              {TYPES.map(({ key, example }) => (
                <tr key={key}>
                  <td className={styles.drawerTd}>{h(`${key}_question`)}</td>
                  <td className={`${styles.drawerTd} ${styles.drawerTdMuted}`}>
                    {h(`${key}_value`)}
                  </td>
                  <td className={styles.drawerTd}>
                    <Code>{example}</Code>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>

          <h3 id="calculations-help-results" className={styles.drawerHeading}>
            {h("results_title")}
          </h3>
          {["res_value", "res_empty", "res_error"].map((key) => (
            <p key={key} className={styles.drawerText}>
              {h(key)}
            </p>
          ))}

          <h3 id="calculations-help-rules" className={styles.drawerHeading}>
            {h("rules_title")}
          </h3>
          {RULES.map(({ key, example }) => (
            <p key={key} className={styles.drawerText}>
              {h(key)}
              {example && <Code block>{example}</Code>}
            </p>
          ))}

          <h3 id="calculations-help-functions" className={styles.drawerHeading}>
            {h("functions_title")}
          </h3>
          {FUNCTIONS.map(({ key, code }) => (
            <div key={key}>
              <p className={styles.drawerSubheading}>{h(key)}</p>
              <Code block>{code}</Code>
            </div>
          ))}

          <h3 id="calculations-help-pitfalls" className={styles.drawerHeading}>
            {h("pitfalls_title")}
          </h3>
          {PITFALLS.map((key) => (
            <p key={key} className={styles.drawerText}>
              {h(key)}
            </p>
          ))}

          <h3 id="calculations-help-examples" className={styles.drawerHeading}>
            {h("examples_title")}
          </h3>
          <p className={`${styles.drawerText} ${styles.drawerMuted}`}>
            {h("examples_note")}
          </p>
          {EXAMPLES.map(({ key, code }) => (
            <div key={key}>
              <p className={styles.drawerSubheading}>{h(key)}</p>
              <Code block>{code}</Code>
            </div>
          ))}
        </div>
      </aside>
    </div>
  );
}

export default React.memo(ExpressionHelp);
