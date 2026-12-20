import { useId, useMemo } from "react";
import * as Yup from "yup";
import { yupResolver } from "@hookform/resolvers/yup";
import { useController, useForm } from "react-hook-form";
import { useTranslation } from "react-i18next";
import {
  AccountDialog,
  Button,
  DialogActions,
  EMAIL_PATTERN,
  Field,
  nameSchema,
  unhandledErrorText,
} from "~/components/account";
import { ROLES } from "~/constants/roles";
import { NAMESPACES } from "~/hooks/useNamespaceLoader";
import { useService } from "~/hooks/use-service";
import { PROCESSED_ERRORS } from "~/utils/errorsProcessor";
import { ROLE_OPTIONS, fullName, toggleRole } from "./users";
import styles from "./ManageUsers.module.css";

const sameRoles = (a, b) =>
  a.length === b.length && a.every((role) => b.includes(role));

/** Adds a user, or edits `user`. `onSaved` gets the message to show. */
function UserFormDialog({ user, onSaved, onClose }) {
  const { t } = useTranslation(NAMESPACES.MANAGE);
  const userService = useService("user");

  const schema = useMemo(
    () =>
      Yup.object().shape({
        firstName: nameSchema(
          t("users_manage.enter_first_name"),
          t("error.first_name_too_long")
        ),
        lastName: nameSchema(
          t("users_manage.enter_last_name"),
          t("error.last_name_too_long")
        ),
        email: Yup.string()
          .trim()
          .required(t("users_manage.enter_email"))
          .matches(EMAIL_PATTERN, t("account.email_format")),
        roles: Yup.array().min(1, t("error.at_least_one_role")),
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
    defaultValues: {
      firstName: user?.firstName ?? "",
      lastName: user?.lastName ?? "",
      email: user?.email ?? "",
      roles: user?.roles ?? [ROLES.SURVEY_ADMIN],
    },
  });

  const submit = handleSubmit(async ({ firstName, lastName, email, roles }) => {
    const name = fullName({ firstName, lastName });
    try {
      if (!user) {
        await userService.createUser({ firstName, lastName, email, roles });
        onSaved(t("users_manage.added", { name, email }));
      } else if (
        firstName === user.firstName &&
        lastName === user.lastName &&
        sameRoles(roles, user.roles)
      ) {
        onClose();
      } else {
        await userService.updateUser({
          userId: user.id,
          data: { firstName, lastName, roles },
        });
        onSaved(t("users_manage.saved", { name }));
      }
    } catch (error) {
      if (error.name === PROCESSED_ERRORS.DUPLICATE_EMAIL.name) {
        setError(
          "email",
          { message: t("processed_errors.duplicate_email") },
          { shouldFocus: true }
        );
      } else {
        setError("root", { message: unhandledErrorText(t, error) });
      }
    }
  });

  return (
    <AccountDialog
      width={540}
      title={t(user ? "users_manage.edit_user" : "users_manage.add_user")}
      text={t(user ? "users_manage.edit_intro" : "users_manage.add_intro")}
      onClose={onClose}
    >
      <form noValidate autoComplete="off" onSubmit={submit}>
        <div className={styles.formGrid}>
          <Field
            autoFocus
            dir="auto"
            autoComplete="off"
            aria-required="true"
            label={t("label.first_name")}
            error={errors.firstName?.message}
            {...register("firstName")}
          />
          <Field
            dir="auto"
            autoComplete="off"
            aria-required="true"
            label={t("label.last_name")}
            error={errors.lastName?.message}
            {...register("lastName")}
          />
          <div className={styles.formWide}>
            <Field
              type="email"
              dir="ltr"
              autoComplete="off"
              placeholder="name@example.com"
              aria-required="true"
              label={t("label.email")}
              // The server can't change the email of another user.
              readOnly={Boolean(user)}
              hint={
                user &&
                t(
                  user.isConfirmed
                    ? "users_manage.email_locked"
                    : "users_manage.email_locked_invited"
                )
              }
              error={errors.email?.message}
              {...register("email")}
            />
          </div>
        </div>
        <RoleCards control={control} error={errors.roles?.message} />
        <DialogActions error={errors.root?.message}>
          <Button onClick={onClose}>{t("action_btn.cancel")}</Button>
          <Button type="submit" variant="primary" loading={isSubmitting}>
            {t(user ? "users_manage.save" : "users_manage.add_user")}
          </Button>
        </DialogActions>
      </form>
    </AccountDialog>
  );
}

function RoleCards({ control, error }) {
  const { t } = useTranslation(NAMESPACES.MANAGE);
  const { field } = useController({ control, name: "roles" });
  const id = useId();

  return (
    <fieldset
      className={styles.roles}
      aria-describedby={`${id}-hint${error ? ` ${id}-error` : ""}`}
    >
      <legend className={styles.rolesLegend}>{t("users_manage.role")}</legend>
      <p id={`${id}-hint`} className={styles.rolesHint}>
        {t("users_manage.roles_hint")}
      </p>
      {ROLE_OPTIONS.map((role) => {
        const checked = field.value.includes(role);
        return (
          <label
            key={role}
            className={`${styles.roleCard} ${
              checked ? styles.roleCardChecked : ""
            }`}
          >
            <input
              type="checkbox"
              checked={checked}
              aria-describedby={`${id}-${role}`}
              onChange={() => field.onChange(toggleRole(field.value, role))}
            />
            <span className={styles.roleCardText}>
              <span className={styles.roleCardTitle}>{t(`label.${role}`)}</span>
              <span id={`${id}-${role}`} className={styles.roleCardNote}>
                {t(`users_manage.role_description.${role}`)}
              </span>
            </span>
          </label>
        );
      })}
      {error && (
        <p id={`${id}-error`} role="alert" className={styles.rolesError}>
          {error}
        </p>
      )}
    </fieldset>
  );
}

export default UserFormDialog;
