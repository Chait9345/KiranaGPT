import { useEffect, useRef } from "react";

/** The Android back button closes a full-screen dialog instead of leaving the page. */
export function useBackToClose(open: boolean, close: () => void) {
  const latest = useRef(close);
  useEffect(() => {
    latest.current = close;
  });

  useEffect(() => {
    if (!open) return;
    const mark = crypto.randomUUID();
    // Keeps the router's own history data, so going back restores this same page.
    window.history.pushState({ ...window.history.state, dialog: mark }, "");
    let wentBack = false;
    const onPopState = () => {
      wentBack = true;
      latest.current();
    };
    window.addEventListener("popstate", onPopState);
    return () => {
      window.removeEventListener("popstate", onPopState);
      if (!wentBack && window.history.state?.dialog === mark) window.history.back();
    };
  }, [open]);
}
