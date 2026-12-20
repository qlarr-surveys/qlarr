import { ROLES } from "~/constants/roles";

/** Every role, in the order the filter and the form list them. */
export const ROLE_OPTIONS = [
  ROLES.SURVEY_ADMIN,
  ROLES.SUPER_ADMIN,
  ROLES.ANALYST,
  ROLES.SURVEYOR,
];

// These already include what the other roles can do, so they stand alone.
const EXCLUSIVE_ROLES = [ROLES.SUPER_ADMIN, ROLES.SURVEY_ADMIN];

/** The roles after `role` is switched on or off. */
export const toggleRole = (roles, role) => {
  if (roles.includes(role)) return roles.filter((other) => other !== role);
  if (EXCLUSIVE_ROLES.includes(role)) return [role];
  return [...roles.filter((other) => !EXCLUSIVE_ROLES.includes(other)), role];
};

export const fullName = ({ firstName, lastName }) =>
  `${firstName} ${lastName}`.trim();
