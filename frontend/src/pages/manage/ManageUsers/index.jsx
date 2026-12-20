import { useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowDown,
  ArrowUp,
  ChevronDown,
  Lock,
  Pencil,
  Search,
  Trash2,
  UserPlus,
} from "lucide-react";
import { useTranslation } from "react-i18next";
import { useDispatch } from "react-redux";
import { useNavigate } from "react-router-dom";
import {
  AccountPage,
  Avatar,
  Button,
  useGoBack,
  useToast,
} from "~/components/account";
import { NAMESPACES } from "~/hooks/useNamespaceLoader";
import { useService } from "~/hooks/use-service";
import { routes } from "~/routes";
import TokenService from "~/services/TokenService";
import { setLoading } from "~/state/edit/editState";
import RemoveUserDialog from "./RemoveUserDialog";
import UserFormDialog from "./UserFormDialog";
import { ROLE_OPTIONS, fullName } from "./users";
import styles from "./ManageUsers.module.css";

const COLUMNS = ["name", "role", "status"];

function ManageUsers() {
  const { t, i18n } = useTranslation(NAMESPACES.MANAGE);
  const userService = useService("user");
  const dispatch = useDispatch();
  const navigate = useNavigate();
  const goBack = useGoBack();
  const [toast, showToast] = useToast();
  const addButton = useRef(null);

  const [users, setUsers] = useState(null);
  const [query, setQuery] = useState("");
  const [roleFilter, setRoleFilter] = useState("all");
  // Until a column is picked: the signed-in user, then everyone by name.
  const [sort, setSort] = useState(null);
  // The user being edited, {} for a new one.
  const [formUser, setFormUser] = useState(null);
  const [removing, setRemoving] = useState(null);
  const [resendingId, setResendingId] = useState(null);

  const ownId = TokenService.getUser()?.id;

  // Failures are reported by the page wrapper; the list stays as it was.
  const loadUsers = () =>
    userService
      .getAllUsers()
      .then(setUsers)
      .catch(() => {});

  useEffect(() => {
    dispatch(setLoading(true));
    loadUsers().finally(() => dispatch(setLoading(false)));
  }, []);

  const rows = useMemo(() => {
    const rolesText = (user) =>
      user.roles.map((role) => t(`label.${role}`)).join(", ");
    const search = query.trim().toLowerCase();
    const compare = (a, b) => a.localeCompare(b, i18n.language);
    const byName = (a, b) => compare(a.name, b.name);
    const comparators = {
      name: byName,
      role: (a, b) => compare(a.rolesText, b.rolesText),
      status: (a, b) => Number(b.isConfirmed) - Number(a.isConfirmed),
    };

    return (users ?? [])
      .map((user) => ({
        ...user,
        name: fullName(user),
        rolesText: rolesText(user),
        isOwn: user.id === ownId,
      }))
      .filter(
        (user) =>
          (roleFilter === "all" || user.roles.includes(roleFilter)) &&
          `${user.name} ${user.email}`.toLowerCase().includes(search)
      )
      .sort((a, b) =>
        sort
          ? comparators[sort.column](a, b) * (sort.descending ? -1 : 1) ||
            byName(a, b)
          : Number(b.isOwn) - Number(a.isOwn) || byName(a, b)
      );
  }, [users, query, roleFilter, sort, ownId, t, i18n.language]);

  const sortBy = (column) =>
    setSort((current) => ({
      column,
      descending: current?.column === column && !current.descending,
    }));

  const resendInvitation = async (user) => {
    setResendingId(user.id);
    try {
      await userService.resendInvitation({ userId: user.id });
      showToast(t("users_manage.resent", { email: user.email }));
    } catch {
      // The list may be stale, e.g. the invitation was accepted meanwhile.
      loadUsers();
    } finally {
      setResendingId(null);
    }
  };

  const clearFilters = () => {
    setQuery("");
    setRoleFilter("all");
  };

  const total = users?.length ?? 0;

  return (
    <AccountPage
      title={t("users_manage.title")}
      subtitle={t("users_manage.subtitle")}
      width={1040}
      onBack={goBack}
      action={
        <Button
          ref={addButton}
          variant="primary"
          aria-haspopup="dialog"
          onClick={() => setFormUser({})}
        >
          <UserPlus size={16} aria-hidden="true" />
          {t("users_manage.add_user")}
        </Button>
      }
    >
      <section className={styles.card} aria-labelledby="users-members">
        <div className={styles.toolbar}>
          <h2 id="users-members" className={styles.cardTitle}>
            {t("users_manage.members")}{" "}
            <span role="status" className={styles.count}>
              {users &&
                `· ${
                  rows.length === total
                    ? t("users_manage.count", { count: total })
                    : t("users_manage.count_filtered", {
                        shown: rows.length,
                        count: total,
                      })
                }`}
            </span>
          </h2>
          <label className={`${styles.filter} ${styles.searchFilter}`}>
            {t("users_manage.search")}
            <span className={styles.control}>
              <Search
                size={16}
                aria-hidden="true"
                className={styles.searchIcon}
              />
              <input
                type="search"
                className={`${styles.input} ${styles.searchInput}`}
                placeholder={t("users_manage.search_placeholder")}
                value={query}
                onChange={(event) => setQuery(event.target.value)}
              />
            </span>
          </label>
          <label className={`${styles.filter} ${styles.roleFilter}`}>
            {t("users_manage.role")}
            <span className={styles.control}>
              <select
                className={`${styles.input} ${styles.select}`}
                value={roleFilter}
                onChange={(event) => setRoleFilter(event.target.value)}
              >
                <option value="all">{t("users_manage.all_roles")}</option>
                {ROLE_OPTIONS.map((role) => (
                  <option key={role} value={role}>
                    {t(`label.${role}`)}
                  </option>
                ))}
              </select>
              <ChevronDown
                size={16}
                aria-hidden="true"
                className={styles.chevron}
              />
            </span>
          </label>
        </div>

        {rows.length > 0 && (
          <div className={styles.tableScroll}>
            <table className={styles.table} aria-labelledby="users-members">
              <thead>
                <tr>
                  {COLUMNS.map((column) => (
                    <SortableHeader
                      key={column}
                      label={t(`users_manage.${column}`)}
                      direction={
                        sort?.column === column
                          ? sort.descending
                            ? "descending"
                            : "ascending"
                          : undefined
                      }
                      onClick={() => sortBy(column)}
                    />
                  ))}
                  <th scope="col" className={styles.actionsCell}>
                    {t("users_manage.actions")}
                  </th>
                </tr>
              </thead>
              <tbody>
                {rows.map((user) => (
                  <UserRow
                    key={user.id}
                    user={user}
                    resending={resendingId === user.id}
                    onResend={() => resendInvitation(user)}
                    // Your own details are edited in your profile.
                    onEdit={() =>
                      user.isOwn ? navigate(routes.profile) : setFormUser(user)
                    }
                    onRemove={() => setRemoving(user)}
                  />
                ))}
              </tbody>
            </table>
          </div>
        )}

        {users && rows.length === 0 && (
          <div className={styles.empty}>
            <p className={styles.emptyTitle}>
              {query.trim()
                ? t("users_manage.no_match", { query: query.trim() })
                : t("users_manage.no_role_match")}
            </p>
            <p className={styles.emptyText}>{t("users_manage.no_match_hint")}</p>
            <Button onClick={clearFilters}>
              {t("users_manage.clear_filters")}
            </Button>
          </div>
        )}
      </section>

      {formUser && (
        <UserFormDialog
          user={formUser.id ? formUser : null}
          onSaved={(message) => {
            setFormUser(null);
            showToast(message);
            loadUsers();
          }}
          onClose={() => setFormUser(null)}
        />
      )}

      {removing && (
        <RemoveUserDialog
          user={removing}
          onRemoved={(message) => {
            setRemoving(null);
            showToast(message);
            // The row that had the focus is gone with its user.
            loadUsers().then(() => addButton.current?.focus());
          }}
          onClose={() => setRemoving(null)}
        />
      )}

      {toast}
    </AccountPage>
  );
}

function SortableHeader({ label, direction, onClick }) {
  const Arrow = direction === "descending" ? ArrowDown : ArrowUp;
  return (
    <th scope="col" aria-sort={direction}>
      <button type="button" className={styles.sortBtn} onClick={onClick}>
        {label}
        <Arrow
          size={13}
          aria-hidden="true"
          className={direction ? undefined : styles.sortIdle}
        />
      </button>
    </th>
  );
}

function UserRow({ user, resending, onResend, onEdit, onRemove }) {
  const { t } = useTranslation(NAMESPACES.MANAGE);
  const { name, isOwn, isConfirmed } = user;

  return (
    <tr>
      <th scope="row">
        <span className={styles.person}>
          <Avatar
            firstName={user.firstName}
            lastName={user.lastName}
            size={36}
            fontSize={12.5}
          />
          <span className={styles.personText}>
            <span className={styles.personName}>
              <bdi>{name}</bdi>
              {isOwn && (
                <span className={styles.you}>{t("users_manage.you")}</span>
              )}
            </span>
            <span className={styles.personEmail}>
              <bdi>{user.email}</bdi>
            </span>
          </span>
        </span>
      </th>
      <td>
        <span className={styles.role}>{user.rolesText}</span>
        {isOwn && (
          <span className={styles.roleNote}>
            <Lock size={12} aria-hidden="true" />
            {t("users_manage.own_role")}
          </span>
        )}
      </td>
      <td>
        <span
          className={`${styles.status} ${isConfirmed ? "" : styles.statusInvited}`}
        >
          <span aria-hidden="true" className={styles.statusDot} />
          {t(isConfirmed ? "users_manage.active" : "users_manage.invited")}
        </span>
      </td>
      <td className={styles.actionsCell}>
        {!isConfirmed && (
          <button
            type="button"
            className={`${styles.rowBtn} ${styles.resendBtn}`}
            aria-label={t("users_manage.resend_to", { name })}
            disabled={resending}
            onClick={onResend}
          >
            {t("users_manage.resend")}
          </button>
        )}
        <button
          type="button"
          className={`${styles.rowBtn} ${styles.editBtn}`}
          aria-label={
            isOwn
              ? t("users_manage.edit_own")
              : t("users_manage.edit_named", { name })
          }
          aria-haspopup={isOwn ? undefined : "dialog"}
          onClick={onEdit}
        >
          <Pencil size={15} aria-hidden="true" />
          {t("users_manage.edit")}
        </button>
        {isOwn ? (
          <span aria-hidden="true" className={styles.removeGap} />
        ) : (
          <button
            type="button"
            className={`${styles.rowBtn} ${styles.removeBtn}`}
            aria-label={t("users_manage.remove_named", { name })}
            title={t("users_manage.remove_user")}
            aria-haspopup="dialog"
            onClick={onRemove}
          >
            <Trash2 size={18} aria-hidden="true" />
          </button>
        )}
      </td>
    </tr>
  );
}

export default ManageUsers;
