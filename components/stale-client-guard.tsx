"use client";

import { useEffect } from "react";

function textOf(reason: unknown) {
  if (reason instanceof Error) return reason.message;
  return typeof reason === "string" ? reason : "";
}

/** These client crashes used to call location.reload(), which loaded the page again and fired the same crash. */
function isRecoverableClientCrash(message: string) {
  return (
    (message.includes("Server Action") && message.includes("was not found")) ||
    message.includes("Router action dispatched before initialization") ||
    message.includes("enqueueModel") ||
    message.includes("AuthRetryableFetchError") ||
    message.includes("Failed to fetch")
  );
}

/**
 * A stale tab or a router that is not ready yet can reject. Swallow that so the
 * page stays put. Reloading here made the signed-in site refresh without stopping.
 */
export function StaleClientGuard() {
  useEffect(() => {
    const onRejection = (event: PromiseRejectionEvent) => {
      if (!isRecoverableClientCrash(textOf(event.reason))) return;
      event.preventDefault();
    };
    const onError = (event: ErrorEvent) => {
      if (!isRecoverableClientCrash(String(event.message))) return;
      event.preventDefault();
    };
    window.addEventListener("unhandledrejection", onRejection);
    window.addEventListener("error", onError);
    return () => {
      window.removeEventListener("unhandledrejection", onRejection);
      window.removeEventListener("error", onError);
    };
  }, []);
  return null;
}
