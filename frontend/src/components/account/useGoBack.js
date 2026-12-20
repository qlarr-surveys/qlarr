import { useCallback } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { routes } from "~/routes";

/** Back to the page the user came from, or the dashboard on a direct visit. */
export function useGoBack() {
  const navigate = useNavigate();
  // "default" is the key of the entry the app was loaded on.
  const isFirstPage = useLocation().key === "default";

  return useCallback(() => {
    if (isFirstPage) {
      navigate(routes.dashboard);
    } else {
      navigate(-1);
    }
  }, [navigate, isFirstPage]);
}
