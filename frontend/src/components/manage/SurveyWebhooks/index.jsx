import React, { useCallback, useEffect, useState } from "react";
import { Copy, Trash2 } from "lucide-react";
import { useSelector } from "react-redux";
import { useService } from "~/hooks/use-service";
import { isSurveyAdmin } from "~/constants/roles";
import {
  FieldHead,
  fieldStyles as fields,
  SettingRow,
} from "~/components/manage/SettingsFields";
import styles from "./SurveyWebhooks.module.css";

// Throwaway prototype: English-only strings.
const EVENTS = [
  { value: "response.submitted", label: "Submitted" },
  { value: "response.deleted", label: "Deleted" },
];

/** The Webhooks card: list, add and remove the survey's webhooks. */
function SurveyWebhooks() {
  const survey = useSelector((state) => state.editState.survey);
  const surveyService = useService("survey");
  const [webhooks, setWebhooks] = useState([]);
  const [url, setUrl] = useState("");
  const [events, setEvents] = useState(EVENTS.map((e) => e.value));
  const [secret, setSecret] = useState(null);
  const [saving, setSaving] = useState(false);
  const canEdit = isSurveyAdmin();

  const load = useCallback(() => {
    surveyService.listWebhooks(survey.id).then(setWebhooks).catch(() => {});
  }, [survey.id]);

  useEffect(load, [load]);

  const toggleEvent = (value) =>
    setEvents((current) =>
      current.includes(value)
        ? current.filter((e) => e !== value)
        : [...current, value]
    );

  const add = () => {
    setSaving(true);
    surveyService
      .addWebhook(survey.id, { url: url.trim(), events })
      .then((created) => {
        setSecret(created.secret);
        setUrl("");
        load();
      })
      .catch(() => {})
      .finally(() => setSaving(false));
  };

  const remove = (id) => {
    surveyService
      .deleteWebhook(survey.id, id)
      .then(load)
      .catch(() => {});
  };

  return (
    <>
      {webhooks.length > 0 && (
        <SettingRow>
          <ul className={styles.list}>
            {webhooks.map((hook) => (
              <li key={hook.id} className={styles.item}>
                <div className={styles.itemText}>
                  <span className={styles.url}>{hook.url}</span>
                  <span className={styles.meta}>
                    {hook.events
                      .map((e) => EVENTS.find((x) => x.value === e)?.label ?? e)
                      .join(", ")}
                    {" · "}
                    {hook.apiKeyName
                      ? `added by API key "${hook.apiKeyName}"`
                      : "added in settings"}
                  </span>
                </div>
                {canEdit && (
                  <button
                    type="button"
                    aria-label="Remove webhook"
                    className={styles.iconButton}
                    onClick={() => remove(hook.id)}
                  >
                    <Trash2 aria-hidden="true" size={16} />
                  </button>
                )}
              </li>
            ))}
          </ul>
        </SettingRow>
      )}

      {canEdit && (
        <SettingRow>
          <FieldHead label="Add webhook" htmlFor="webhook-url" />
          <div className={styles.addRow}>
            <input
              id="webhook-url"
              type="url"
              className={fields.input}
              placeholder="https://example.com/hook"
              value={url}
              onChange={(e) => setUrl(e.target.value)}
            />
            <button
              type="button"
              className={fields.primaryButton}
              disabled={saving || !url.trim() || events.length === 0}
              onClick={add}
            >
              Add
            </button>
          </div>
          <div className={styles.events}>
            {EVENTS.map((e) => (
              <label key={e.value} className={styles.event}>
                <input
                  type="checkbox"
                  checked={events.includes(e.value)}
                  onChange={() => toggleEvent(e.value)}
                />
                {e.label}
              </label>
            ))}
          </div>
          {secret && (
            <div className={styles.secret}>
              <span>
                Signing secret (shown once). Verify the{" "}
                <code>X-Qlarr-Signature</code> header with it:
              </span>
              <div className={styles.secretValue}>
                <code>{secret}</code>
                <button
                  type="button"
                  aria-label="Copy secret"
                  className={styles.iconButton}
                  onClick={() => navigator.clipboard.writeText(secret)}
                >
                  <Copy aria-hidden="true" size={14} />
                </button>
              </div>
            </div>
          )}
        </SettingRow>
      )}
    </>
  );
}

export default React.memo(SurveyWebhooks);
