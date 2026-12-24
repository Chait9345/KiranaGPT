"use client";

import { useEffect } from "react";

/**
 * Goes back to the page the owner wanted once the internet really works. Phones
 * announce "online" a little too early, so this asks the server first and keeps
 * asking.
 */
export function ReloadWhenOnline() {
  useEffect(() => {
    let stopped = false;
    const check = () => {
      fetch(window.location.href, { method: "HEAD", cache: "no-store" })
        .then(() => { if (!stopped) window.location.reload(); })
        .catch(() => {});
    };
    const timer = window.setInterval(check, 3000);
    window.addEventListener("online", check);
    return () => {
      stopped = true;
      window.clearInterval(timer);
      window.removeEventListener("online", check);
    };
  }, []);
  return null;
}
