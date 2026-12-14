/** Drops the previous lookup so a newer search or route is the only one that updates the screen. */
export function replaceAbort(current: AbortController | null): AbortController {
  current?.abort();
  return new AbortController();
}

/** Resolves with the value only if this request is still the current one. */
export function whenCurrent<T>(signal: AbortSignal, work: Promise<T>): Promise<T | undefined> {
  if (signal.aborted) return Promise.resolve(undefined);
  return new Promise((resolve, reject) => {
    const drop = () => resolve(undefined);
    signal.addEventListener("abort", drop, { once: true });
    work.then(
      (value) => {
        signal.removeEventListener("abort", drop);
        resolve(signal.aborted ? undefined : value);
      },
      (error: unknown) => {
        signal.removeEventListener("abort", drop);
        if (signal.aborted) resolve(undefined);
        else reject(error);
      },
    );
  });
}
