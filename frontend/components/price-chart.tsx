"use client";

import { useEffect, useRef } from "react";

type Bar = {
  time: string;
  open: string;
  high: string;
  low: string;
  close: string;
};

export function PriceChart({ bars }: { bars: Bar[] }) {
  const node = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const host = node.current;
    if (!host || bars.length === 0) return;
    let chart: { remove: () => void } | undefined;
    let cancelled = false;
    void import("lightweight-charts").then(({ createChart }) => {
      if (cancelled || !node.current) return;
      const instance = createChart(node.current, {
        width: node.current.clientWidth || 640,
        height: 320,
        layout: { background: { color: "#141816" }, textColor: "#e4e0d4" },
        grid: { vertLines: { color: "#2c332c" }, horzLines: { color: "#2c332c" } },
        rightPriceScale: { borderColor: "#2c332c" },
        timeScale: { borderColor: "#2c332c" },
      });
      const series = instance.addCandlestickSeries({
        upColor: "#7f9778",
        downColor: "#b85c4a",
        borderVisible: false,
        wickUpColor: "#7f9778",
        wickDownColor: "#b85c4a",
      });
      series.setData(
        bars.map((bar) => ({
          time: bar.time,
          open: Number(bar.open),
          high: Number(bar.high),
          low: Number(bar.low),
          close: Number(bar.close),
        })),
      );
      instance.timeScale().fitContent();
      chart = instance;
    });
    return () => {
      cancelled = true;
      chart?.remove();
    };
  }, [bars]);

  if (bars.length === 0) return null;
  return <div ref={node} className="mt-4 h-80 w-full border border-[#2c332c]" />;
}
