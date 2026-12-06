import React from "react";
import { useTranslation } from "react-i18next";
import { Chip, Typography } from "@mui/material";
import { NAMESPACES } from "~/hooks/useNamespaceLoader";

/**
 * One calculated value, in one of its states:
 * - `value`: the result as text (objects and arrays as JSON);
 * - `empty`: a muted dash (no value);
 * - `not_computed`: a grey chip.
 */
function CalculationValue({ state, value }) {
  const { t } = useTranslation(NAMESPACES.MANAGE);

  switch (state) {
    case "value":
      return (
        <Typography
          variant="body2"
          sx={{ wordBreak: "break-word", whiteSpace: "pre-wrap" }}
        >
          {value !== null && typeof value === "object"
            ? JSON.stringify(value)
            : String(value)}
        </Typography>
      );
    case "not_computed":
      return (
        <Chip
          size="small"
          label={t("calculations.state_not_computed", "Not computed")}
        />
      );
    default:
      return (
        <Typography variant="body2" color="text.disabled">
          —
        </Typography>
      );
  }
}

export default React.memo(CalculationValue);
