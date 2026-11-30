import { ConnectionWheel } from "@/components/landing/connection-wheel";

export function Hero() {
  return (
    <section id="top" className="relative flex min-h-[720px] flex-col items-center pt-10 text-center">
      <div className="hero-title-layer pointer-events-none absolute right-0 left-0 text-center select-none">
        <h1 className="hero-title">
          <span>Never</span>
          <span>
            E<span className="eat-a">A</span>T
          </span>
          <span>Alone</span>
        </h1>
      </div>
      <p className="rise relative mb-5 text-xs tracking-[.38em] text-[#E5B84B] uppercase">A table for every story</p>
      <ConnectionWheel />
      <p className="mt-8 text-xs text-white/50">Hover or tap the circle of connection</p>
      <p className="text-sm text-white/80">Gather. Taste. Belong.</p>
    </section>
  );
}
