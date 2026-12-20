import { useMemo, useState } from "react";
import * as Yup from "yup";
import { yupResolver } from "@hookform/resolvers/yup";
import { useForm } from "react-hook-form";
import { Trans, useTranslation } from "react-i18next";
import {
  AccountDialog,
  Button,
  DialogActions,
  EMAIL_PATTERN,
  Field,
  unhandledErrorText,
} from "~/components/account";
import { NAMESPACES } from "~/hooks/useNamespaceLoader";
import { useService } from "~/hooks/use-service";
import { PROCESSED_ERRORS } from "~/utils/errorsProcessor";
import styles from "./Profile.module.css";

const WIDTH = 460;

const sameEmail = (a, b) =>
  a?.trim().toLowerCase() === b?.trim().toLowerCase();

/**
 * Changing the sign-in email, in two steps: the new address with the current
 * password, then the 6-digit code the server mails to that address.
 */
function ChangeEmailDialog({
  currentEmail,
  pendingEmail,
  startWithCode,
  onCodeSent,
  onChanged,
  onClose,
}) {
  const userService = useService("user");
  const [onCodeStep, setOnCodeStep] = useState(startWithCode);
  // What the code was requested with, to request another one. Kept only while
  // the dialog is open: reopened later, a new code needs the password again.
  const [request, setRequest] = useState(null);

  const sendCode = async ({ email, password }) => {
    await userService.updateUserProfile({ email, password });
    setRequest({ email, password });
    onCodeSent(email);
    setOnCodeStep(true);
  };

  return onCodeStep ? (
    <CodeStep
      email={pendingEmail}
      onResend={
        request ? () => sendCode(request) : async () => setOnCodeStep(false)
      }
      onConfirm={(pin) => userService.confirmEmail({ pin })}
      onChanged={onChanged}
      onClose={onClose}
    />
  ) : (
    <AddressStep
      currentEmail={currentEmail}
      initialEmail={pendingEmail ?? ""}
      onSubmit={sendCode}
      onClose={onClose}
    />
  );
}

function AddressStep({ currentEmail, initialEmail, onSubmit, onClose }) {
  const { t } = useTranslation(NAMESPACES.MANAGE);

  const schema = useMemo(
    () =>
      Yup.object().shape({
        email: Yup.string()
          .trim()
          .required(t("profile.enter_new_email"))
          .matches(EMAIL_PATTERN, t("account.email_format"))
          .test(
            "new-address",
            t("profile.same_email"),
            (value) => !sameEmail(value, currentEmail)
          ),
        password: Yup.string().required(t("profile.enter_current_password")),
      }),
    [t, currentEmail]
  );

  const {
    register,
    handleSubmit,
    setError,
    formState: { errors, isSubmitting },
  } = useForm({
    resolver: yupResolver(schema),
    defaultValues: { email: initialEmail, password: "" },
  });

  const submit = handleSubmit(async (values) => {
    try {
      await onSubmit(values);
    } catch (error) {
      if (error.name === PROCESSED_ERRORS.DUPLICATE_EMAIL.name) {
        setError(
          "email",
          { message: t("processed_errors.duplicate_email") },
          { shouldFocus: true }
        );
      } else if (error.name === PROCESSED_ERRORS.WRONG_CREDENTIALS.name) {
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

  return (
    <AccountDialog
      width={WIDTH}
      title={t("profile.change_email")}
      text={
        <Trans
          t={t}
          i18nKey="profile.email_intro"
          values={{ email: currentEmail }}
          components={{ b: <strong dir="ltr" /> }}
        />
      }
      onClose={onClose}
    >
      <form noValidate onSubmit={submit}>
        <div className={styles.fields}>
          <Field
            autoFocus
            type="email"
            dir="ltr"
            autoComplete="email"
            label={t("profile.new_email")}
            error={errors.email?.message}
            {...register("email")}
          />
          <Field
            type="password"
            dir="ltr"
            autoComplete="current-password"
            label={t("label.current_password")}
            error={errors.password?.message}
            {...register("password")}
          />
        </div>
        <DialogActions error={errors.root?.message}>
          <Button onClick={onClose}>{t("action_btn.cancel")}</Button>
          <Button type="submit" variant="primary" loading={isSubmitting}>
            {t("profile.send_code")}
          </Button>
        </DialogActions>
      </form>
    </AccountDialog>
  );
}

function CodeStep({ email, onResend, onConfirm, onChanged, onClose }) {
  const { t } = useTranslation(NAMESPACES.MANAGE);
  const [resending, setResending] = useState(false);
  const [resent, setResent] = useState(false);

  const schema = useMemo(
    () =>
      Yup.object().shape({
        pin: Yup.string()
          .trim()
          .matches(/^\d{6}$/, t("profile.code_format")),
      }),
    [t]
  );

  const {
    register,
    handleSubmit,
    reset,
    setError,
    setFocus,
    formState: { errors, isSubmitting },
  } = useForm({ resolver: yupResolver(schema), defaultValues: { pin: "" } });

  const submit = handleSubmit(async ({ pin }) => {
    try {
      await onConfirm(pin);
      onChanged();
    } catch (error) {
      if (error.name === PROCESSED_ERRORS.WRONG_PIN.name) {
        setError(
          "pin",
          { message: t("processed_errors.code_invalid") },
          { shouldFocus: true }
        );
      } else {
        setError("root", { message: unhandledErrorText(t, error) });
      }
    }
  });

  const resend = async () => {
    setResending(true);
    setResent(false);
    try {
      await onResend();
      // The earlier code no longer works. Focus goes first: after a reset the
      // form doesn't know its fields until the next render.
      setFocus("pin");
      reset();
      setResent(true);
    } catch (error) {
      setError("root", { message: unhandledErrorText(t, error) });
    } finally {
      setResending(false);
    }
  };

  return (
    <AccountDialog
      width={WIDTH}
      title={t("profile.code_title")}
      text={
        <Trans
          t={t}
          i18nKey="profile.code_intro"
          values={{ email }}
          components={{ b: <strong dir="ltr" /> }}
        />
      }
      onClose={onClose}
    >
      <form noValidate onSubmit={submit}>
        <div className={styles.fields}>
          <Field
            autoFocus
            dir="ltr"
            inputMode="numeric"
            autoComplete="one-time-code"
            maxLength={6}
            label={t("profile.code_label")}
            error={errors.pin?.message}
            {...register("pin")}
          />
          <p className={styles.resend}>
            {t("email.dont_have_code")}
            <button
              type="button"
              className={styles.linkBtn}
              disabled={resending}
              onClick={resend}
            >
              {t("email.resend_code")}
            </button>
            <span role="status">{resent && t("profile.code_resent")}</span>
          </p>
        </div>
        <DialogActions error={errors.root?.message}>
          <Button onClick={onClose}>{t("action_btn.cancel")}</Button>
          <Button type="submit" variant="primary" loading={isSubmitting}>
            {t("profile.confirm_email")}
          </Button>
        </DialogActions>
      </form>
    </AccountDialog>
  );
}

export default ChangeEmailDialog;
