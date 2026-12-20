import { useId, useState } from "react";
import { Divider, Menu, MenuItem } from "@mui/material";
import { ChevronDown, LogOut, User, Users } from "lucide-react";
import { useTranslation } from "react-i18next";
import { useDispatch } from "react-redux";
import { useNavigate } from "react-router-dom";
import { Avatar } from "~/components/account";
import { isSuperAdmin } from "~/constants/roles";
import { NAMESPACES } from "~/hooks/useNamespaceLoader";
import { useService } from "~/hooks/use-service";
import { routes } from "~/routes";
import TokenService from "~/services/TokenService";
import { setLoading } from "~/state/edit/editState";
import { isSessionRtl } from "~/utils/common";
import styles from "./AccountMenu.module.css";

const paperSx = {
  width: 280,
  mt: 1,
  border: "1px solid #dfe2ef",
  borderRadius: "12px",
  boxShadow: "0 16px 36px rgba(20, 24, 52, 0.2)",
};

const itemSx = {
  gap: "12px",
  // MUI drops the minimum height from the sm breakpoint up.
  minHeight: { xs: 44, sm: 44 },
  padding: "6px 10px",
  borderRadius: "8px",
  font: "400 14px/19px Rubik, sans-serif",
  color: "#1b2150",
  "&:hover": { backgroundColor: "#f3f4fa" },
  "&.Mui-focusVisible": {
    backgroundColor: "#f3f4fa",
    boxShadow: "inset 0 0 0 2px #3a46d8",
  },
  "& svg": { flex: "none", color: "#4c5474" },
};

/**
 * Who is signed in, and the way to their profile, to the users they manage and
 * out. Only super admins manage users, so only they see that entry.
 */
export function AccountMenu() {
  const { t } = useTranslation(NAMESPACES.MANAGE);
  const authService = useService("auth");
  const dispatch = useDispatch();
  const navigate = useNavigate();
  const [anchor, setAnchor] = useState(null);
  const id = useId();

  const user = TokenService.getUser();
  const name = `${user?.firstName ?? ""} ${user?.lastName ?? ""}`.trim();
  const open = Boolean(anchor);
  const close = () => setAnchor(null);
  // The theme is always left to right, so the menu's side is picked here.
  const side = isSessionRtl() ? "left" : "right";

  const goTo = (route) => {
    close();
    navigate(route);
  };

  const logout = () => {
    close();
    dispatch(setLoading(true));
    authService
      .logout()
      .catch(() => {})
      .finally(() => {
        dispatch(setLoading(false));
        navigate(routes.login);
      });
  };

  return (
    <>
      <button
        type="button"
        id={`${id}-button`}
        className={`${styles.button} ${open ? styles.buttonOpen : ""}`}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={open ? `${id}-menu` : undefined}
        aria-label={t("account.menu", { name })}
        onClick={(event) => setAnchor(event.currentTarget)}
      >
        <Avatar
          firstName={user?.firstName}
          lastName={user?.lastName}
          size={28}
          fontSize={11}
        />
        <ChevronDown size={14} aria-hidden="true" className={styles.chevron} />
      </button>

      <Menu
        id={`${id}-menu`}
        anchorEl={anchor}
        open={open}
        onClose={close}
        anchorOrigin={{ vertical: "bottom", horizontal: side }}
        transformOrigin={{ vertical: "top", horizontal: side }}
        slotProps={{ paper: { sx: paperSx } }}
        MenuListProps={{
          "aria-labelledby": `${id}-button`,
          sx: { p: "6px" },
          subheader: (
            <li role="presentation" className={styles.person}>
              <Avatar
                firstName={user?.firstName}
                lastName={user?.lastName}
                size={36}
                fontSize={13}
              />
              <span className={styles.personText}>
                <span className={styles.personHead}>
                  <bdi className={styles.personName}>{name}</bdi>
                  <span
                    className={`${styles.role} ${
                      isSuperAdmin() ? styles.roleSuper : ""
                    }`}
                  >
                    {user?.roles?.map((role) => t(`label.${role}`)).join(", ")}
                  </span>
                </span>
                <bdi className={styles.personEmail} title={user?.email}>
                  {user?.email}
                </bdi>
              </span>
            </li>
          ),
        }}
      >
        <MenuItem sx={itemSx} onClick={() => goTo(routes.profile)}>
          <User size={18} aria-hidden="true" />
          {t("profile.title")}
        </MenuItem>
        {isSuperAdmin() && (
          <MenuItem sx={itemSx} onClick={() => goTo(routes.manageUsers)}>
            <Users size={18} aria-hidden="true" />
            {t("users_manage.title")}
          </MenuItem>
        )}
        <Divider sx={{ my: "4px !important", mx: "4px", borderColor: "#eceef6" }} />
        <MenuItem sx={itemSx} onClick={logout}>
          <LogOut size={18} aria-hidden="true" />
          {t("profile.logout")}
        </MenuItem>
      </Menu>
    </>
  );
}
