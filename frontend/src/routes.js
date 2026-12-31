export const MANAGE_SURVEY_LANDING_PAGES = {
  DESIGN: "design-survey",
  RESPONSES: "responses",
  SETTINGS: "edit-survey",
  HISTORY: "design-history",
};

// DESIGN_SURVEY_MODE lives in @qlarr/design-core (so the shared module never
// imports routing); used here by the mode helpers below.
import { DESIGN_SURVEY_MODE } from "@qlarr/design-core/constants/designMode";

export const inDesign = (mode) => {
  return DESIGN_SURVEY_MODE.DESIGN == mode;
};

export const contentEditable = (mode) => {
  return DESIGN_SURVEY_MODE.DESIGN == mode || DESIGN_SURVEY_MODE.LANGUAGES == mode;
};

export const PREVIEW_MODE = {
  ONLINE: "online",
  ONLINE_PHONE: "online-phone",
  OFFLINE: "offline",
};

export const routes = {
  designSurvey: `/${MANAGE_SURVEY_LANDING_PAGES.DESIGN}/:surveyId`,
  editSurvey: `/${MANAGE_SURVEY_LANDING_PAGES.SETTINGS}/:surveyId`,
  designHistory: `/${MANAGE_SURVEY_LANDING_PAGES.HISTORY}/:surveyId`,
  responses: `/${MANAGE_SURVEY_LANDING_PAGES.RESPONSES}/:surveyId`,
  runSurvey: "/run-survey/:surveyId",
  resumeSurvey: "/run-survey/:surveyId/:responseId",
  iframePreviewSurvey: "/preview-survey/:surveyId",
  resumeIframePreviewSurvey: "/preview-survey/:surveyId/:responseId",
  preview: "/preview/:surveyId",
  resumePreview: "/preview/:surveyId/:responseId",
  login: "/login",
  confirmNewUser: "/confirm-new-user/:token",
  forgotPassword: "/forgot-password",
  resetPassword: "/reset-password",
  dashboard: "/",
  manageUsers: "/manage-users",
  apiKeys: "/api-keys",
  addUser: "/add-user",
  editUser: "/edit-user/:userId",
  profile: "/profile",
  unauthorized: "/unauthorized",
  page404: "*",
};
