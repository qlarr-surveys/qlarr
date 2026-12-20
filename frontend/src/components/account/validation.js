import * as Yup from "yup";

// Same rule as the backend's isValidEmail.
export const EMAIL_PATTERN = /^[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}$/;

/** The name rule of the backend's isValidName: 1 to 50 characters, trimmed. */
export const nameSchema = (required, tooLong) =>
  Yup.string().trim().required(required).max(50, tooLong);

/**
 * The text for an error that belongs to no field. Nothing for the errors the
 * page wrapper already shows in its own dialog.
 */
export const unhandledErrorText = (t, error) =>
  !error?.name || error.handleGlobally
    ? undefined
    : t(`processed_errors.${error.name}`);
