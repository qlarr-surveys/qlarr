import React, { useCallback, useEffect, useState } from "react";
import { Copy, Trash2 } from "lucide-react";
import { useSelector } from "react-redux";
import { Trans, useTranslation } from "react-i18next";
import { NAMESPACES } from "~/hooks/useNamespaceLoader";
import { useService } from "~/hooks/use-service";
import { isSurveyAdmin } from "~/constants/roles";
import {
  FieldHead,
  fieldStyles as fields,
  SettingRow,
} from "~/components/manage/SettingsFields";
import styles from "./SurveyWebhooks.module.css";

const EVENTS = [
  { value: "response.submitted", label: "webhooks.event_submitted" },
  { value: "response.deleted", label: "webhooks.event_deleted" },
];

/** The Webhooks card: list, add and remove the survey's webhooks. */
function SurveyWebhooks() {
  const { t } = useTranslation(NAMESPACES.MANAGE);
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
                      .map((e) => {
                        const label = EVENTS.find((x) => x.value === e)?.label;
                        return label ? t(label) : e;
                      })
                      .join(", ")}
                    {" · "}
                    {hook.apiKeyName
                      ? t("webhooks.added_by_key", { name: hook.apiKeyName })
                      : t("webhooks.added_in_settings")}
                  </span>
                </div>
                {canEdit && (
                  <button
                    type="button"
                    aria-label={t("webhooks.remove")}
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
          <FieldHead label={t("webhooks.add_label")} htmlFor="webhook-url" />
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
              {t("webhooks.add")}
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
                {t(e.label)}
              </label>
            ))}
          </div>
          {secret && (
            <div className={styles.secret}>
              <span>
                <Trans
                  t={t}
                  i18nKey="webhooks.secret"
                  components={{ code: <code /> }}
                />
              </span>
              <div className={styles.secretValue}>
                <code>{secret}</code>
                <button
                  type="button"
                  aria-label={t("webhooks.copy_secret")}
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
