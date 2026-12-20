import { useId, useMemo, useState } from "react";
import * as Yup from "yup";
import { yupResolver } from "@hookform/resolvers/yup";
import { useForm, useWatch } from "react-hook-form";
import { Check, Circle } from "lucide-react";
import { useTranslation } from "react-i18next";
import {
  AccountDialog,
  Button,
  DialogActions,
  Field,
  unhandledErrorText,
} from "~/components/account";
import { NAMESPACES } from "~/hooks/useNamespaceLoader";
import { useService } from "~/hooks/use-service";
import { PROCESSED_ERRORS } from "~/utils/errorsProcessor";
import styles from "./Profile.module.css";

// The same requirements as the reset-password page.
const RULES = [
  { key: "rule_length", isMet: (value) => value.length >= 8 },
  { key: "rule_lowercase", isMet: (value) => /[a-z]/.test(value) },
  { key: "rule_uppercase", isMet: (value) => /[A-Z]/.test(value) },
  { key: "rule_number", isMet: (value) => /\d/.test(value) },
];

function ChangePasswordDialog({ onChanged, onClose }) {
  const { t } = useTranslation(NAMESPACES.MANAGE);
  const userService = useService("user");
  const [visible, setVisible] = useState(false);
  const rulesId = useId();

  const schema = useMemo(
    () =>
      Yup.object().shape({
        password: Yup.string().required(t("profile.enter_current_password")),
        newPassword: Yup.string().test(
          "rules",
          t("profile.rules_unmet"),
          (value = "") => RULES.every((rule) => rule.isMet(value))
        ),
        confirmation: Yup.string().oneOf(
          [Yup.ref("newPassword")],
          t("profile.passwords_differ")
        ),
      }),
    [t]
  );

  const {
    control,
    register,
    handleSubmit,
    setError,
    formState: { errors, isSubmitting },
  } = useForm({
    resolver: yupResolver(schema),
    defaultValues: { password: "", newPassword: "", confirmation: "" },
  });

  const newPassword = useWatch({ control, name: "newPassword" });

  const submit = handleSubmit(async ({ password, newPassword }) => {
    try {
      await userService.updateUserProfile({ password, newPassword });
      onChanged();
    } catch (error) {
      if (error.name === PROCESSED_ERRORS.WRONG_CREDENTIALS.name) {
        setError(
          "password",
          { message: t("error.incorrect_password") },
          { shouldFocus: true }
        );
      } else {
        setError("root", { message: unhandledErrorText(t, error) });
      }
    }
  });

  const type = visible ? "text" : "password";

  return (
    <AccountDialog
      width={460}
      title={t("profile.change_password")}
      text={t("profile.password_intro")}
      onClose={onClose}
    >
      <form noValidate onSubmit={submit}>
        <div className={styles.fields}>
          <Field
            autoFocus
            type={type}
            dir="ltr"
            autoComplete="current-password"
            label={t("label.current_password")}
            error={errors.password?.message}
            {...register("password")}
          />
          <Field
            type={type}
            dir="ltr"
            autoComplete="new-password"
            label={t("profile.new_password")}
            describedBy={rulesId}
            error={errors.newPassword?.message}
            {...register("newPassword")}
          >
            <ul
              id={rulesId}
              aria-label={t("profile.rules_label")}
              className={styles.rules}
            >
              {RULES.map(({ key, isMet }) => {
                const met = isMet(newPassword);
                return (
                  <li
                    key={key}
                    className={`${styles.rule} ${met ? styles.ruleMet : ""}`}
                  >
                    {met ? (
                      <Check size={15} strokeWidth={2.5} aria-hidden="true" />
                    ) : (
                      <Circle size={15} aria-hidden="true" />
                    )}
                    {t(`profile.${key}`)}
                    <span className={styles.srOnly}>
                      {t(met ? "profile.rule_met" : "profile.rule_not_met")}
                    </span>
                  </li>
                );
              })}
            </ul>
          </Field>
          <Field
            type={type}
            dir="ltr"
            autoComplete="new-password"
            label={t("profile.confirm_new_password")}
            error={errors.confirmation?.message}
            {...register("confirmation")}
          />
          <label className={styles.showPasswords}>
            <input
              type="checkbox"
              checked={visible}
              onChange={(event) => setVisible(event.target.checked)}
            />
            {t("profile.show_passwords")}
          </label>
        </div>
        <DialogActions error={errors.root?.message}>
          <Button onClick={onClose}>{t("action_btn.cancel")}</Button>
          <Button type="submit" variant="primary" loading={isSubmitting}>
            {t("profile.change_password")}
          </Button>
        </DialogActions>
      </form>
    </AccountDialog>
  );
}

export default ChangePasswordDialog;
