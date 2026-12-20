import { useState } from "react";
import { useTranslation } from "react-i18next";
import {
  AccountDialog,
  Button,
  DialogActions,
  unhandledErrorText,
} from "~/components/account";
import { NAMESPACES } from "~/hooks/useNamespaceLoader";
import { useService } from "~/hooks/use-service";
import { fullName } from "./users";

/** Asks before removing `user`. `onRemoved` gets the message to show. */
function RemoveUserDialog({ user, onRemoved, onClose }) {
  const { t } = useTranslation(NAMESPACES.MANAGE);
  const userService = useService("user");
  const [isRemoving, setIsRemoving] = useState(false);
  const [error, setError] = useState(null);

  const name = fullName(user);
  const isInvited = !user.isConfirmed;

  const remove = async () => {
    setIsRemoving(true);
    setError(null);
    try {
      await userService.deleteUser({ userId: user.id });
      onRemoved(
        t(isInvited ? "users_manage.invite_cancelled" : "users_manage.removed", {
          name,
        })
      );
    } catch (error) {
      setError(unhandledErrorText(t, error));
      setIsRemoving(false);
    }
  };

  return (
    <AccountDialog
      alert
      width={440}
      title={t("users_manage.remove_title", { name })}
      text={t(
        isInvited
          ? "users_manage.remove_invited_text"
          : "users_manage.remove_text"
      )}
      onClose={onClose}
    >
      <DialogActions error={error}>
        <Button autoFocus onClick={onClose}>
          {t("action_btn.cancel")}
        </Button>
        <Button variant="danger" loading={isRemoving} onClick={remove}>
          {t(
            isInvited ? "users_manage.cancel_invite" : "users_manage.remove_user"
          )}
        </Button>
      </DialogActions>
    </AccountDialog>
  );
}

export default RemoveUserDialog;
