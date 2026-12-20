import { useEffect, useMemo, useState } from "react";
import * as Yup from "yup";
import { yupResolver } from "@hookform/resolvers/yup";
import { useForm } from "react-hook-form";
import { Info, Lock, Mail } from "lucide-react";
import { Trans, useTranslation } from "react-i18next";
import { useNavigate } from "react-router-dom";
import {
  AccountDialog,
  AccountPage,
  Avatar,
  Button,
  DialogActions,
  Field,
  nameSchema,
  unhandledErrorText,
  useGoBack,
  useToast,
} from "~/components/account";
import { NAMESPACES } from "~/hooks/useNamespaceLoader";
import { useService } from "~/hooks/use-service";
import { routes } from "~/routes";
import TokenService from "~/services/TokenService";
import ChangeEmailDialog from "./ChangeEmailDialog";
import ChangePasswordDialog from "./ChangePasswordDialog";
import styles from "./Profile.module.css";

const DIALOG = {
  LEAVE: "leave",
  EMAIL: "email",
  EMAIL_CODE: "email_code",
  PASSWORD: "password",
};

const namesOf = (user) => ({
  firstName: user?.firstName ?? "",
  lastName: user?.lastName ?? "",
});

function Profile() {
  const { t } = useTranslation(NAMESPACES.MANAGE);
  const authService = useService("auth");
  const userService = useService("user");
  const navigate = useNavigate();
  const goBack = useGoBack();
  const [toast, showToast] = useToast();

  // The session already knows the user, so the page has something to show
  // while the current details load.
  const [user, setUser] = useState(() => TokenService.getUser());
  const [dialog, setDialog] = useState(null);
  // An email change that waits for its code. The server doesn't report it, so
  // it is known only until the page closes.
  const [pendingEmail, setPendingEmail] = useState(null);

  const schema = useMemo(
    () =>
      Yup.object().shape({
        firstName: nameSchema(
          t("profile.enter_first_name"),
          t("error.first_name_too_long")
        ),
        lastName: nameSchema(
          t("profile.enter_last_name"),
          t("error.last_name_too_long")
        ),
      }),
    [t]
  );

  const {
    register,
    handleSubmit,
    reset,
    setError,
    setFocus,
    formState: { errors, isDirty, isSubmitting },
  } = useForm({ resolver: yupResolver(schema), defaultValues: namesOf(user) });

  const userId = user?.id;
  useEffect(() => {
    if (!userId) return;
    userService
      .getUser({ userId })
      .then((current) => {
        setUser(current);
        // Whatever was typed in the meantime stays.
        reset(namesOf(current), { keepDirtyValues: true });
      })
      // The session's details stay on screen; the page wrapper reports it.
      .catch(() => {});
    // userService is a new object on every render.
  }, [userId, reset]);

  const saveNames = handleSubmit(async (names) => {
    try {
      const saved = await userService.updateUserProfile(names);
      setUser(saved);
      reset(namesOf(saved));
      // The account menu reads the name from the session.
      TokenService.setSession({ ...TokenService.getUser(), ...namesOf(saved) });
      showToast(t("profile.saved"));
    } catch (error) {
      setError("root", { message: unhandledErrorText(t, error) });
    }
  });

  const discardNames = () => {
    // Before the reset: after it, the form doesn't know its fields until the
    // next render.
    setFocus("firstName");
    reset();
  };

  const closeDialog = () => setDialog(null);

  // Changing the email or the password ends every session of the user.
  const logout = () =>
    authService
      .logout()
      .catch(() => {})
      .finally(() => navigate(routes.login));

  return (
    <AccountPage
      title={t("profile.title")}
      subtitle={t("profile.subtitle")}
      width={760}
      onBack={() => (isDirty ? setDialog(DIALOG.LEAVE) : goBack())}
    >
      <section className={styles.card} aria-labelledby="profile-personal">
        <div className={styles.personalHead}>
          <Avatar
            firstName={user?.firstName}
            lastName={user?.lastName}
            size={52}
            fontSize={18}
          />
          <div className={styles.personalHeadText}>
            <h2 id="profile-personal" className={styles.cardTitle}>
              {t("profile.personal_title")}
            </h2>
            <p className={styles.cardNote}>{t("profile.personal_note")}</p>
          </div>
        </div>

        <form noValidate onSubmit={saveNames}>
          <div className={styles.names}>
            <Field
              label={t("label.first_name")}
              autoComplete="given-name"
              aria-required="true"
              dir="auto"
              error={errors.firstName?.message}
              {...register("firstName")}
            />
            <Field
              label={t("label.last_name")}
              autoComplete="family-name"
              aria-required="true"
              dir="auto"
              error={errors.lastName?.message}
              {...register("lastName")}
            />
          </div>
          {errors.root?.message && (
            <p role="alert" className={styles.formError}>
              {errors.root.message}
            </p>
          )}
          <div className={styles.cardActions}>
            <span role="status" className={styles.unsaved}>
              {isDirty && (
                <>
                  <span aria-hidden="true" className={styles.unsavedDot} />
                  {t("profile.unsaved")}
                </>
              )}
            </span>
            <Button disabled={!isDirty || isSubmitting} onClick={discardNames}>
              {t("profile.discard")}
            </Button>
            <Button
              type="submit"
              variant="primary"
              disabled={!isDirty}
              loading={isSubmitting}
            >
              {t("profile.save")}
            </Button>
          </div>
        </form>
      </section>

      <section className={styles.card} aria-labelledby="profile-security">
        <h2 id="profile-security" className={styles.cardTitle}>
          {t("profile.security_title")}
        </h2>
        <p className={styles.cardNote}>{t("profile.security_note")}</p>

        <div className={styles.securityRow}>
          <Mail size={20} aria-hidden="true" className={styles.rowIcon} />
          <div className={styles.rowText}>
            <p className={styles.rowLabel}>{t("label.email")}</p>
            <p className={styles.rowValue}>
              <bdi>{user?.email}</bdi>
            </p>
            <p className={styles.rowNote}>{t("profile.email_note")}</p>
          </div>
          <Button
            aria-haspopup="dialog"
            onClick={() => setDialog(DIALOG.EMAIL)}
          >
            {t("profile.change_email")}
          </Button>
          {pendingEmail && (
            <div className={styles.pending}>
              <Info
                size={16}
                aria-hidden="true"
                className={styles.pendingIcon}
              />
              <span className={styles.pendingText}>
                <Trans
                  t={t}
                  i18nKey="profile.pending"
                  values={{ email: pendingEmail }}
                  components={{ b: <strong dir="ltr" /> }}
                />
              </span>
              <button
                type="button"
                aria-haspopup="dialog"
                className={styles.pendingBtn}
                onClick={() => setDialog(DIALOG.EMAIL_CODE)}
              >
                {t("profile.enter_code")}
              </button>
            </div>
          )}
        </div>

        <div className={styles.securityRow}>
          <Lock size={20} aria-hidden="true" className={styles.rowIcon} />
          <div className={styles.rowText}>
            <p className={styles.rowLabel}>{t("label.password")}</p>
            <p aria-hidden="true" className={styles.rowDots}>
              ••••••••••
            </p>
          </div>
          <Button
            aria-haspopup="dialog"
            onClick={() => setDialog(DIALOG.PASSWORD)}
          >
            {t("profile.change_password")}
          </Button>
        </div>
      </section>

      {dialog === DIALOG.LEAVE && (
        <AccountDialog
          alert
          width={420}
          title={t("profile.leave_title")}
          text={t("profile.leave_text")}
          onClose={closeDialog}
        >
          <DialogActions>
            <Button autoFocus onClick={closeDialog}>
              {t("profile.keep_editing")}
            </Button>
            <Button variant="primary" onClick={goBack}>
              {t("profile.discard_and_leave")}
            </Button>
          </DialogActions>
        </AccountDialog>
      )}

      {(dialog === DIALOG.EMAIL || dialog === DIALOG.EMAIL_CODE) && (
        <ChangeEmailDialog
          currentEmail={user?.email}
          pendingEmail={pendingEmail}
          startWithCode={dialog === DIALOG.EMAIL_CODE}
          onCodeSent={setPendingEmail}
          onChanged={() => {
            closeDialog();
            setPendingEmail(null);
            showToast(t("email.email_changed"));
            logout();
          }}
          onClose={closeDialog}
        />
      )}

      {dialog === DIALOG.PASSWORD && (
        <ChangePasswordDialog
          onChanged={() => {
            closeDialog();
            showToast(t("profile.password_changed"));
            logout();
          }}
          onClose={closeDialog}
        />
      )}

      {toast}
    </AccountPage>
  );
}

export default Profile;
