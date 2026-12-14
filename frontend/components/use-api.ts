"use client";

import { useEffect, useState } from "react";
import { getJson } from "@/lib/api";

export type LoadState<T> =
  | { status: "loading"; data: null }
  | { status: "unavailable"; data: null }
  | { status: "ok"; data: T };

export function useApi<T>(path: string): LoadState<T> {
  const [state, setState] = useState<LoadState<T>>({ status: "loading", data: null });

  useEffect(() => {
    let cancelled = false;
    getJson<T>(path)
      .then((data) => {
        if (!cancelled) setState({ status: "ok", data });
      })
      .catch(() => {
        if (!cancelled) setState({ status: "unavailable", data: null });
      });
    return () => {
      cancelled = true;
    };
  }, [path]);

  return state;
}
