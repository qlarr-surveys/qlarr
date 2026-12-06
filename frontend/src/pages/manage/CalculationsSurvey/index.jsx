import React, { useCallback, useEffect, useRef, useState } from "react";
import { useParams } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { Controller, useFieldArray, useForm } from "react-hook-form";
import { yupResolver } from "@hookform/resolvers/yup";
import * as Yup from "yup";
import { Alert, Snackbar } from "@mui/material";
import {
  CircleAlert,
  FlaskConical,
  Info,
  Play,
  Plus,
  Trash2,
  TriangleAlert,
} from "lucide-react";
import { NAMESPACES } from "~/hooks/useNamespaceLoader";
import { useService } from "~/hooks/use-service";
import ConfirmActionModal from "~/components/common/ConfirmActionModal";
import LoadingDots from "~/components/common/LoadingDots";
import { FailuresDialog } from "~/components/manage/JobFailures";
import { PROCESSED_ERRORS } from "~/utils/errorsProcessor";
import { hasJobAtStake, isActive } from "~/utils/computeJobs";
import ExpressionHelp from "./ExpressionHelp";
import styles from "./CalculationsSurvey.module.css";

const CALC_COMPUTE = "calc.compute";
const MAX_CALCULATIONS = 10;
const MAX_EXPRESSION_LENGTH = 500;
const POLL_INTERVAL_MS = 2000;

/**
 * A calculation's internal code: the key its values are stored under. Authors
 * never see it; it's set once when the calculation is added and kept after,
 * so editing a calculation doesn't orphan its computed values. Fits the
 * engine's rule (a lowercase letter, then lowercase letters, digits and _).
 */
const newCalculationCode = () =>
  `c${Math.random().toString(36).slice(2, 10).padEnd(8, "0")}`;

const schema = Yup.object().shape({
  calculations: Yup.array().of(
    Yup.object().shape({
      label: Yup.string().required("calculations.label_required"),
      expression: Yup.string().required("calculations.expression_required"),
    })
  ),
});

/** Form values from the stored set; `errors` ride along so they follow their card. */
const toFormValues = (calculations) => ({
  calculations: calculations.map(({ code, label, expression, errors }) => ({
    code,
    label,
    expression,
    errors: errors ?? [],
  })),
});

const isOutOfDate = ({ errors }) =>
  (errors ?? []).some((e) => e.name === "OutOfDate");

/** One cell of the Test sample: invalid, error, value or no value. */
function sampleCell(calculation, row) {
  if ((calculation.errors ?? []).length > 0) return { state: "invalid" };
  const error = row.errors[calculation.code];
  if (error) return { state: "error", message: `${error.name}: ${error.message}` };
  if (calculation.code in row.results) {
    return { state: "value", value: row.results[calculation.code] };
  }
  return { state: "empty" };
}

/** The time a Test ran, for the line above its table. */
const formatTime = (date, language) =>
  date.toLocaleTimeString(language, { hour: "2-digit", minute: "2-digit" });

/** A coloured line of status, the one shape every banner in this view takes. */
function Notice({ tone = "info", icon, children, actions, role }) {
  const toneClass = {
    info: styles.noticeInfo,
    warning: styles.noticeWarning,
    error: styles.noticeError,
  }[tone];
  return (
    <div
      role={role ?? (tone === "error" ? "alert" : "status")}
      className={`${styles.notice} ${toneClass}`}
    >
      {icon && (
        <span aria-hidden="true" className={styles.noticeIcon}>
          {icon}
        </span>
      )}
      <span className={styles.noticeText}>{children}</span>
      {actions}
    </div>
  );
}

/** The question-mark bubble beside a section's heading. */
function InfoTip({ label, text }) {
  const [open, setOpen] = useState(false);
  const id = React.useId();
  return (
    <span
      className={styles.tip}
      onMouseEnter={() => setOpen(true)}
      onMouseLeave={() => setOpen(false)}
    >
      <button
        type="button"
        className={styles.tipBtn}
        aria-label={label}
        aria-describedby={open ? id : undefined}
        onFocus={() => setOpen(true)}
        onBlur={() => setOpen(false)}
        onKeyDown={(e) => {
          if (e.key === "Escape") setOpen(false);
        }}
      >
        <Info size={16} />
      </button>
      {open && (
        <span id={id} role="tooltip" className={styles.tipBubble}>
          {text}
        </span>
      )}
    </span>
  );
}

/** A run button that shows a spinner in place of its icon while it works. */
function RunButton({ icon, busy, className, children, ...rest }) {
  return (
    <button type="button" className={className} {...rest}>
      {busy ? <span className={styles.spinner} aria-hidden="true" /> : icon}
      {children}
    </button>
  );
}

/**
 * The Calculated fields tab: author a survey's calculations, save them
 * (validated server-side, stored with their errors), test the saved set on the
 * latest responses, and start or cancel the Compute job. A Save deletes the
 * results and cancels a Compute in progress.
 */
function CalculationsSurvey({ onDirtyChange }) {
  const { t, i18n } = useTranslation(NAMESPACES.MANAGE);
  const surveyService = useService("survey");
  const { surveyId } = useParams();

  const [state, setState] = useState(null);
  const [loadError, setLoadError] = useState(null);
  // The last Test: its rows and the time it ran.
  const [sample, setSample] = useState(null);
  const [conflict, setConflict] = useState(false);
  const [busy, setBusy] = useState(null); // "save" | "test" | "compute" | "cancel" | "retry"
  const [helpOpen, setHelpOpen] = useState(false);
  const [failuresOpen, setFailuresOpen] = useState(false);
  const [computeDone, setComputeDone] = useState(false);
  // The form values of a first save, held until the author confirms the warning.
  const [firstSave, setFirstSave] = useState(null);
  // The form values of a save that would cancel a job or delete results,
  // held until the author confirms.
  const [invalidatingSave, setInvalidatingSave] = useState(null);
  // Status seen last, so the success notice shows only for a job that
  // finishes while the tab is open, not on first load.
  const prevStatus = useRef(null);

  const methods = useForm({
    resolver: yupResolver(schema),
    defaultValues: { calculations: [] },
  });
  const {
    control,
    handleSubmit,
    reset,
    formState: { isDirty },
  } = methods;
  const { fields, append, remove } = useFieldArray({
    control,
    name: "calculations",
  });

  const active = isActive(state?.status);
  const savedEmpty = (state?.calculations.length ?? 0) === 0;
  // Only a Save clears it, so it has to be possible without any edits.
  const outOfDate = state?.calculations.some(isOutOfDate) ?? false;

  /** Take a fresh server state; reset the editor unless it holds unsaved edits. */
  const applyState = useCallback(
    (next, { resetForm }) => {
      setState(next);
      if (resetForm) reset(toFormValues(next.calculations));
    },
    [reset]
  );

  const load = useCallback(
    (resetForm) =>
      surveyService
        .getCalculations(surveyId)
        .then((next) => {
          applyState(next, { resetForm });
          setLoadError(null);
        })
        .catch(() =>
          setLoadError(t("calculations.error_loading", "Failed to load calculations"))
        ),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [surveyId, applyState]
  );

  useEffect(() => {
    load(true);
  }, [load]);

  // Poll while a job is waiting or running.
  useEffect(() => {
    if (!active) return undefined;
    const timer = setInterval(() => load(false), POLL_INTERVAL_MS);
    return () => clearInterval(timer);
  }, [active, load]);

  // Notify when a job finishes with every response computed (a cancelled job
  // leaves some uncomputed).
  useEffect(() => {
    const status = state?.status;
    if (!status) return;
    if (
      status === "none" &&
      isActive(prevStatus.current) &&
      state.uncomputedCount === 0
    ) {
      setComputeDone(true);
    }
    prevStatus.current = status;
  }, [state]);

  // Report unsaved edits (the tab switch asks before leaving), and warn on unload.
  useEffect(() => {
    onDirtyChange?.(isDirty);
    if (!isDirty) return undefined;
    const warn = (event) => {
      event.preventDefault();
      event.returnValue = "";
    };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [isDirty, onDirtyChange]);

  /**
   * A 409 because a job is already going, or there's nothing left to retry:
   * refresh, which shows the current banner.
   */
  const handleError = (error) => {
    if (
      error?.name === PROCESSED_ERRORS.JOB_ALREADY_ACTIVE.name ||
      error?.name === PROCESSED_ERRORS.NO_FAILURES.name
    ) {
      load(false);
    } else if (error?.name === PROCESSED_ERRORS.CALCULATIONS_CHANGED.name) {
      setConflict(true);
    }
  };

  const save = (values) => {
    setBusy("save");
    surveyService
      .saveCalculations(
        surveyId,
        values.calculations.map(({ code, label, expression }) => ({
          code,
          label,
          expression,
        })),
        state.revision
      )
      .then((next) => {
        setSample(null);
        applyState(next, { resetForm: true });
      })
      .catch(handleError)
      .finally(() => setBusy(null));
  };

  const onSave = handleSubmit((values) => {
    if (savedEmpty) {
      setFirstSave(values);
      return;
    }
    // Disabled while the jobs are checked, so a double-click can't save twice.
    setBusy("save");
    surveyService
      .getJobs(surveyId)
      .then((jobs) => hasJobAtStake(jobs, CALC_COMPUTE))
      .catch(() => true)
      .then((atStake) => {
        if (!atStake) return save(values);
        setBusy(null);
        setInvalidatingSave(values);
      });
  });

  const onConfirmInvalidatingSave = () => {
    save(invalidatingSave);
    setInvalidatingSave(null);
  };

  const onConfirmFirstSave = () => {
    save(firstSave);
    setFirstSave(null);
  };

  const onTest = () => {
    setBusy("test");
    surveyService
      .testCalculations(surveyId)
      .then((result) => setSample({ rows: result.sample, at: new Date() }))
      .catch(handleError)
      .finally(() => setBusy(null));
  };

  const onCompute = () => {
    setBusy("compute");
    surveyService
      .computeCalculations(surveyId)
      .then((next) => applyState(next, { resetForm: false }))
      .catch(handleError)
      .finally(() => setBusy(null));
  };

  const onCancelCompute = () => {
    setBusy("cancel");
    surveyService
      .cancelJob(surveyId, state.jobId)
      .catch(() => undefined)
      .then(() => load(false))
      .finally(() => setBusy(null));
  };

  const onRetry = () => {
    setBusy("retry");
    surveyService
      .retryJob(surveyId, CALC_COMPUTE, "")
      .then(() => load(false))
      .catch(handleError)
      .finally(() => setBusy(null));
  };

  const onReload = () => {
    setConflict(false);
    setSample(null);
    load(true);
  };

  if (loadError) {
    return (
      <div className={styles.canvas}>
        <div className={styles.column}>
          <Notice tone="error" icon={<CircleAlert size={16} />}>
            {loadError}
          </Notice>
        </div>
      </div>
    );
  }
  if (!state) {
    return (
      <div className={styles.loading}>
        <LoadingDots fullHeight />
      </div>
    );
  }

  const actionsDisabled = busy !== null;

  return (
    <div className={styles.canvas}>
      <div className={styles.column}>
        <section className={styles.section} aria-labelledby="calculations-heading">
          <div className={styles.sectionHead}>
            <div className={styles.sectionTitleWrap}>
              <h2 id="calculations-heading" className={styles.sectionTitle}>
                {t("calculations.section_title", "Calculations")}
              </h2>
              <InfoTip
                label={t("calculations.about_label", "About Calculations")}
                text={t(
                  "calculations.about",
                  "Each calculation is one expression that runs for every response. Its result becomes a new value you can test, compute and analyse."
                )}
              />
            </div>
            <button
              type="button"
              className={styles.ghostBtn}
              aria-haspopup="dialog"
              onClick={() => setHelpOpen(true)}
            >
              <Info size={16} aria-hidden="true" />
              {t("calculations.help.open", "How to write expressions")}
            </button>
          </div>
          <ExpressionHelp open={helpOpen} onClose={() => setHelpOpen(false)} />

          <form onSubmit={onSave} noValidate>
            {fields.length === 0 && (
              <p className={styles.emptyBox}>
                {t(
                  "calculations.empty_hint",
                  "No calculations yet. Add one to derive a new value — for example an age group or an NPS category."
                )}
              </p>
            )}

            <ol
              className={styles.list}
              aria-label={t("calculations.section_title", "Calculations")}
            >
              {fields.map((field, index) => (
                <CalculationRow
                  key={field.id}
                  index={index}
                  control={control}
                  errors={field.errors ?? []}
                  onRemove={() => remove(index)}
                  t={t}
                />
              ))}
            </ol>

            <div className={styles.footer}>
              <button
                type="button"
                className={styles.ghostBtn}
                disabled={fields.length >= MAX_CALCULATIONS}
                onClick={() =>
                  append({
                    code: newCalculationCode(),
                    label: "",
                    expression: "",
                    errors: [],
                  })
                }
              >
                <Plus size={16} aria-hidden="true" />
                {t("calculations.add", "Add calculation")}
              </button>
              <span className={styles.footerNote}>
                {t("calculations.count", "{{count}} of {{max}} calculations", {
                  count: fields.length,
                  max: MAX_CALCULATIONS,
                })}
              </span>
              <div className={styles.footerActions}>
                <RunButton
                  type="submit"
                  className={styles.runBtn}
                  busy={busy === "save"}
                  disabled={actionsDisabled || (!isDirty && !outOfDate)}
                >
                  {t("calculations.save", "Save")}
                </RunButton>
                <RunButton
                  className={styles.outlineBtn}
                  icon={<FlaskConical size={16} aria-hidden="true" />}
                  busy={busy === "test"}
                  onClick={onTest}
                  disabled={actionsDisabled || isDirty || savedEmpty}
                  title={t(
                    "calculations.test_tip",
                    "Runs your calculations on the 10 most recent responses so you can check the results. Your data isn't changed."
                  )}
                >
                  {t("calculations.test", "Test")}
                </RunButton>
                <RunButton
                  className={styles.outlineBtn}
                  icon={<Play size={16} aria-hidden="true" />}
                  busy={busy === "compute"}
                  onClick={onCompute}
                  disabled={actionsDisabled || active || isDirty || savedEmpty}
                  title={t(
                    "calculations.compute_tip",
                    "Applies your calculations to every response and saves the new values for analysis and exports."
                  )}
                >
                  {t("calculations.compute", "Compute")}
                </RunButton>
              </div>
            </div>
          </form>

          <div
            className={styles.statusRow}
            role="group"
            aria-label={t("calculations.status_group", "Calculation status")}
          >
            {conflict && (
              <Notice
                tone="warning"
                icon={<TriangleAlert size={16} />}
                actions={
                  <button
                    type="button"
                    className={styles.noticeBtn}
                    onClick={onReload}
                  >
                    {t("calculations.reload", "Reload")}
                  </button>
                }
              >
                {t("calculations.conflict", "Someone else changed the calculations.")}
              </Notice>
            )}

            {state.failedCount > 0 && (
              <Notice
                tone="warning"
                icon={<TriangleAlert size={16} />}
                actions={
                  <>
                    <button
                      type="button"
                      className={styles.noticeBtn}
                      onClick={() => setFailuresOpen(true)}
                    >
                      {t("jobs.view_failures", "View failures")}
                    </button>
                    <button
                      type="button"
                      className={styles.noticeBtn}
                      onClick={onRetry}
                      disabled={actionsDisabled || active}
                    >
                      {busy === "retry" && (
                        <span className={styles.spinner} aria-hidden="true" />
                      )}
                      {t("action_btn.retry", "Retry")}
                    </button>
                  </>
                }
              >
                {state.status === "completed_with_failures"
                  ? t(
                      "jobs.status_completed_with_failures",
                      "{{done}} {{count}} responses failed.",
                      {
                        done: t("calculations.failures_done", "Computed."),
                        count: state.failedCount,
                      }
                    )
                  : t("jobs.status_failures", "{{count}} responses failed.", {
                      count: state.failedCount,
                    })}
              </Notice>
            )}

            <StatusNotice
              state={state}
              onCancel={onCancelCompute}
              cancelling={busy === "cancel"}
              t={t}
            />
          </div>

          {failuresOpen && (
            <FailuresDialog
              onClose={() => setFailuresOpen(false)}
              surveyId={surveyId}
              kind={CALC_COMPUTE}
              subjectKey=""
            />
          )}
        </section>

        <section className={styles.section} aria-labelledby="calculations-test-heading">
          <h2 id="calculations-test-heading" className={styles.sectionTitle}>
            {t("calculations.test_title", "Test results")}
          </h2>
          <p className={styles.sectionNote}>
            {sample?.rows.length
              ? t(
                  "calculations.test_intro_done",
                  "Results on the {{count}} most recent responses, tested at {{time}}.",
                  { count: sample.rows.length, time: formatTime(sample.at, i18n.language) }
                )
              : t(
                  "calculations.test_intro",
                  "Check what each calculation returns before computing it for every response."
                )}
          </p>

          {sample && isDirty && (
            <Notice tone="warning" icon={<TriangleAlert size={16} />}>
              {t(
                "calculations.test_stale",
                "Calculations changed since this test. Run Test again to see current results."
              )}
            </Notice>
          )}

          {!sample && (
            <p className={styles.emptyBox}>
              {t(
                "calculations.test_empty",
                "Select Test to see the results of your calculations on the 10 most recent responses."
              )}
            </p>
          )}

          {sample && sample.rows.length === 0 && (
            <Notice tone="info" icon={<Info size={16} />}>
              {t(
                "calculations.sample_empty",
                "No completed responses to test on yet."
              )}
            </Notice>
          )}

          {sample && sample.rows.length > 0 && (
            <SampleTable
              calculations={state.calculations}
              rows={sample.rows}
              t={t}
            />
          )}
        </section>
      </div>

      <ConfirmActionModal
        open={firstSave !== null}
        title={t("calculations.first_save_title", "Good to know")}
        description={t(
          "calculations.design_warning",
          "Calculations need re-validating with every survey design change."
        )}
        cancelLabel={t("action_btn.cancel")}
        confirmLabel={t("calculations.save", "Save")}
        confirmColor="primary"
        onClose={() => setFirstSave(null)}
        onConfirm={onConfirmFirstSave}
      />

      <ConfirmActionModal
        open={invalidatingSave !== null}
        title={t("calculations.save_invalidates_title", "Delete computed results?")}
        description={t(
          "calculations.save_invalidates",
          "Saving cancels the running computation and deletes all computed results."
        )}
        cancelLabel={t("action_btn.cancel")}
        confirmLabel={t("calculations.save", "Save")}
        onClose={() => setInvalidatingSave(null)}
        onConfirm={onConfirmInvalidatingSave}
      />

      <Snackbar
        open={computeDone}
        autoHideDuration={4000}
        onClose={() => setComputeDone(false)}
        anchorOrigin={{ vertical: "bottom", horizontal: "center" }}
      >
        <Alert
          onClose={() => setComputeDone(false)}
          severity="success"
          sx={{ width: "100%" }}
        >
          {t("calculations.compute_success", "Computation finished.")}
        </Alert>
      </Snackbar>
    </div>
  );
}

/** The one notice for the current status. */
function StatusNotice({ state, onCancel, cancelling, t }) {
  const active = isActive(state.status);
  // No saved calculations: Compute is disabled, so don't prompt for it.
  if (state.calculations.length === 0 && !active) return null;
  // Each card asks for a Save first, so don't prompt for Compute yet.
  if (state.status === "none" && state.calculations.some(isOutOfDate)) return null;
  const cancel = (
    <button
      type="button"
      className={styles.noticeBtn}
      onClick={onCancel}
      disabled={cancelling}
    >
      {cancelling && <span className={styles.spinner} aria-hidden="true" />}
      {t("calculations.cancel_compute", "Cancel")}
    </button>
  );
  switch (state.status) {
    case "waiting":
      return (
        <Notice tone="info" icon={<Info size={16} />} actions={cancel}>
          {t("calculations.status_waiting", "Waiting to compute…")}
        </Notice>
      );
    case "running":
      return (
        <Notice tone="info" icon={<Info size={16} />} actions={cancel}>
          {t("calculations.status_running", "Computing… {{done}}/{{total}}", {
            done: state.progress?.done ?? 0,
            total: state.progress?.total ?? 0,
          })}
        </Notice>
      );
    case "failed":
      if (state.errorCode === "too_many_failures") {
        return (
          <Notice tone="error" icon={<CircleAlert size={16} />}>
            {t(
              "calculations.status_too_many_failures",
              "Computation stopped: too many responses failed. Results so far are kept."
            )}
          </Notice>
        );
      }
      return state.errorCode === "time_limit" ? (
        <Notice tone="warning" icon={<TriangleAlert size={16} />}>
          {t(
            "calculations.status_time_limit",
            "Computation stopped at its time limit. Results so far are kept. Click Compute to continue."
          )}
        </Notice>
      ) : (
        <Notice tone="error" icon={<CircleAlert size={16} />}>
          {t(
            "calculations.status_failed",
            "Computation failed. Click Compute to run it again."
          )}
        </Notice>
      );
    default:
      return state.uncomputedCount > 0 ? (
        <Notice tone="info" icon={<Info size={16} />}>
          {t(
            "calculations.status_uncomputed",
            "{{count}} responses not computed. Click Compute.",
            { count: state.uncomputedCount }
          )}
        </Notice>
      ) : null;
  }
}

/** One calculation: label, expression, remove, and its stored errors. */
function CalculationRow({ index, control, errors, onRemove, t }) {
  const scriptErrors = errors.filter((e) => e.name === "ScriptError");
  const outOfDate = isOutOfDate({ errors });
  const labelId = `calculation-label-${index}`;
  const expressionId = `calculation-expression-${index}`;

  return (
    <li
      className={`${styles.row} ${scriptErrors.length > 0 ? styles.rowInvalid : ""}`}
    >
      <span aria-hidden="true" className={styles.rowNum}>
        {index + 1}
      </span>
      <div className={styles.rowFields}>
        <Controller
          name={`calculations.${index}.label`}
          control={control}
          render={({ field, fieldState: { error } }) => (
            <div>
              <label className={styles.fieldLabel} htmlFor={labelId}>
                {t("calculations.label", "Label")}
              </label>
              <input
                {...field}
                id={labelId}
                type="text"
                autoComplete="off"
                aria-invalid={error ? "true" : "false"}
                aria-describedby={error ? `${labelId}-hint` : undefined}
                className={`${styles.input} ${error ? styles.inputInvalid : ""}`}
              />
              {error && (
                <p id={`${labelId}-hint`} className={`${styles.hint} ${styles.hintError}`}>
                  <span aria-hidden="true" className={styles.hintIcon}>
                    <CircleAlert size={14} />
                  </span>
                  <span>{t(error.message)}</span>
                </p>
              )}
            </div>
          )}
        />

        <Controller
          name={`calculations.${index}.expression`}
          control={control}
          render={({ field, fieldState: { error } }) => {
            const length = (field.value ?? "").length;
            const invalid = !!error || scriptErrors.length > 0;
            const counterClass =
              length > MAX_EXPRESSION_LENGTH
                ? styles.counterOver
                : length > MAX_EXPRESSION_LENGTH - 50
                  ? styles.counterNear
                  : "";
            return (
              <div>
                <div className={styles.fieldHead}>
                  <label className={styles.fieldLabel} htmlFor={expressionId}>
                    {t("calculations.expression", "Expression")}
                  </label>
                  <span aria-hidden="true" className={`${styles.counter} ${counterClass}`}>
                    {length} / {MAX_EXPRESSION_LENGTH}
                  </span>
                </div>
                <textarea
                  {...field}
                  id={expressionId}
                  rows={3}
                  dir="ltr"
                  spellCheck="false"
                  autoComplete="off"
                  maxLength={MAX_EXPRESSION_LENGTH}
                  aria-invalid={invalid ? "true" : "false"}
                  aria-describedby={error ? `${expressionId}-hint` : undefined}
                  className={`${styles.textarea} ${invalid ? styles.textareaInvalid : ""}`}
                />
                {error && (
                  <p
                    id={`${expressionId}-hint`}
                    className={`${styles.hint} ${styles.hintError}`}
                  >
                    <span aria-hidden="true" className={styles.hintIcon}>
                      <CircleAlert size={14} />
                    </span>
                    <span>{t(error.message)}</span>
                  </p>
                )}
                {scriptErrors.map((scriptError, i) => (
                  <ScriptErrorHint
                    key={i}
                    error={scriptError}
                    expression={field.value ?? ""}
                    t={t}
                  />
                ))}
              </div>
            );
          }}
        />

        {outOfDate && (
          <Notice tone="warning" icon={<TriangleAlert size={16} />}>
            {t(
              "calculations.error_OutOfDate",
              "The survey design changed. Review this calculation and click Save."
            )}
          </Notice>
        )}
      </div>
      <button
        type="button"
        className={styles.iconBtn}
        onClick={onRemove}
        aria-label={t("calculations.remove", "Remove calculation")}
        title={t("calculations.remove", "Remove calculation")}
      >
        <Trash2 size={18} aria-hidden="true" />
      </button>
    </li>
  );
}

/** A ScriptError: its message, plus the offending part of the stored expression. */
function ScriptErrorHint({ error, expression, t }) {
  const part = expression.slice(error.start, error.end);
  return (
    <p className={`${styles.hint} ${styles.hintError}`}>
      <span aria-hidden="true" className={styles.hintIcon}>
        <CircleAlert size={14} />
      </span>
      <span>
        {t("calculations.error_ScriptError", "Script error")}: {error.message}
        {part && (
          <>
            <br />
            <code dir="ltr" className={styles.snippet}>
              {part}
            </code>
          </>
        )}
      </span>
    </p>
  );
}

/** The Test result: one row per sample response, one column per calculation. */
function SampleTable({ calculations, rows, t }) {
  return (
    <div className={styles.tableWrap}>
      <table className={styles.table}>
        <caption className={styles.srOnly}>
          {t(
            "calculations.test_caption",
            "Calculation results for the {{count}} most recent responses",
            { count: rows.length }
          )}
        </caption>
        <thead className={styles.tableHead}>
          <tr>
            <th scope="col" className={styles.th}>
              {t("calculations.sample_response", "Response")}
            </th>
            {calculations.map((calculation, i) => (
              <th key={i} scope="col" className={styles.th}>
                <bdi>{calculation.label || calculation.code}</bdi>
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={row.responseId}>
              <th scope="row" className={styles.rowHead}>
                {row.index != null ? `#${row.index}` : "—"}
                {row.preview && (
                  <span className={styles.rowHeadNote}>
                    {t("responses.test_response")}
                  </span>
                )}
              </th>
              {calculations.map((calculation, i) => (
                <td key={i} className={styles.cell}>
                  <SampleValue {...sampleCell(calculation, row)} t={t} />
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/** One cell's value, in the state the Test left it in. */
function SampleValue({ state, value, message, t }) {
  switch (state) {
    case "value":
      return (
        <span dir="ltr" className={styles.value}>
          {value !== null && typeof value === "object"
            ? JSON.stringify(value)
            : String(value)}
        </span>
      );
    case "error":
      return (
        <span className={styles.cellError}>
          <span aria-hidden="true" className={styles.cellErrorIcon}>
            <CircleAlert size={14} />
          </span>
          <span>
            <span className={styles.cellErrorLabel}>
              {t("calculations.state_error", "Error")}:
            </span>{" "}
            {message}
          </span>
        </span>
      );
    case "invalid":
      return (
        <span className={styles.cellError}>
          <span aria-hidden="true" className={styles.cellErrorIcon}>
            <CircleAlert size={14} />
          </span>
          <span>{t("calculations.state_invalid", "Invalid")}</span>
        </span>
      );
    default:
      return (
        <span className={styles.noValue}>
          {t("calculations.state_no_value", "No value")}
        </span>
      );
  }
}

export default React.memo(CalculationsSurvey);
