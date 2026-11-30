/** Run a router change after the App Router has finished starting. Never reload the page. */
export function whenRouterReady(run: () => void, attempts = 8) {
  if (typeof window === "undefined") return;
  const tryRun = (left: number) => {
    requestAnimationFrame(() => {
      try {
        run();
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        if (message.includes("before initialization") && left > 1) {
          tryRun(left - 1);
          return;
        }
        // A failed navigation can be tried again from the click. Do not throw, or Next reloads the tab.
      }
    });
  };
  tryRun(attempts);
}
