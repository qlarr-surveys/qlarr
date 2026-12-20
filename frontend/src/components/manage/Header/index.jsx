import { useNavigate } from "react-router-dom";
import { Box } from "@mui/material";
import TokenService from "~/services/TokenService";
import styles from "./Header.module.css";
import { LanguageSelector } from "../LanguageSelector";
import { useDispatch } from "react-redux";
import { onEditErrorSeen } from "~/state/edit/editState";
import { isSessionRtl } from "~/utils/common";
import { SurveyHeader } from "../SurveyHeader";
import { AccountMenu } from "./AccountMenu";

export const Header = ({ headerOptions }) => {
  const nav = useNavigate();
  const dispatch = useDispatch();
  const isRtl = isSessionRtl();

  if (headerOptions.showSurveyHeader) {
    return (
      <SurveyHeader
        showPreview={headerOptions.showPreview}
        showSaveState={headerOptions.showSaveState}
      />
    );
  }

  return (
    <Box className={styles.header}>
      <Box
        onClick={() => {
          dispatch(onEditErrorSeen());
          nav("/");
        }}
        gap="12px"
        className={isRtl ? styles.imageContainerRtl : styles.imageContainer}
      >
        <img src="/qlarr.png" style={{ height: "40px" }} />
      </Box>

      <Box className={isRtl ? styles.userInfoRtl : styles.userInfo}>
        <LanguageSelector />
        {headerOptions.showUserMenu !== false &&
          TokenService.isAuthenticated() && <AccountMenu />}
      </Box>
    </Box>
  );
};
