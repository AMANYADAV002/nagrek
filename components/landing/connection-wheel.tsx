"use client";

import { useRef, type ReactNode } from "react";

function Glyph({ children }: { children: ReactNode }) {
  return (
    <svg viewBox="0 0 24 24" className="orbit-glyph size-7" fill="none" stroke="currentColor" strokeWidth="1.7" aria-hidden>
      {children}
    </svg>
  );
}

const icons = [
  {
    label: "Instagram",
    className: "top-0 left-1/2 -translate-x-1/2 -translate-y-1/2",
    icon: (
      <>
        <rect x="4" y="4" width="16" height="16" rx="4" />
        <circle cx="12" cy="12" r="3.4" />
        <circle cx="17.4" cy="6.6" r="0.8" fill="currentColor" stroke="none" />
      </>
    ),
  },
  {
    label: "Twitter",
    className: "top-1/2 right-0 translate-x-1/2 -translate-y-1/2",
    icon: <path d="M20 7.2c-.6.3-1.2.4-1.9.5a3.1 3.1 0 0 0 1.4-1.7 6.2 6.2 0 0 1-2 .8 3.1 3.1 0 0 0-5.3 2.8A8.8 8.8 0 0 1 5 6.3a3.1 3.1 0 0 0 1 4.1 3 3 0 0 1-1.4-.4v.1a3.1 3.1 0 0 0 2.5 3 3 3 0 0 1-1.4.1 3.1 3.1 0 0 0 2.9 2.2A6.2 6.2 0 0 1 4 16.6 8.8 8.8 0 0 0 8.8 18c5.7 0 8.8-4.7 8.8-8.8v-.4A6.3 6.3 0 0 0 20 7.2z" />,
  },
  {
    label: "Facebook",
    className: "bottom-0 left-1/2 -translate-x-1/2 translate-y-1/2",
    icon: <path d="M14 8h3V4h-3a5 5 0 0 0-5 5v3H6v4h3v8h4v-8h3l1-4h-4V9a1 1 0 0 1 1-1z" />,
  },
  {
    label: "LinkedIn",
    className: "top-1/2 left-0 -translate-x-1/2 -translate-y-1/2",
    icon: (
      <>
        <path d="M6 9h4v12H6zM8 4.5a2 2 0 1 1 0 4 2 2 0 0 1 0-4z" />
        <path d="M12 9h3.8v1.7A4.2 4.2 0 0 1 20 14.6V21h-4v-6a1.8 1.8 0 0 0-3.6 0v6H12z" />
      </>
    ),
  },
  {
    label: "TikTok",
    className: "bottom-[18%] left-[12%]",
    icon: (
      <>
        <path d="M9 18a4 4 0 1 0 4-4V6h3.2A4.8 4.8 0 0 0 21 10.6" />
        <circle cx="9" cy="18" r="2.2" />
      </>
    ),
  },
];

/** Orbit buttons dart away, then spring back. The centre opens the first table. */
export function ConnectionWheel() {
  const timers = useRef(new Map<HTMLButtonElement, number>());

  function escape(button: HTMLButtonElement) {
    if (button.classList.contains("escape")) return;
    const angle = Math.random() * Math.PI * 2;
    const distance = 180 + Math.random() * 120;
    button.style.setProperty("--escape-x", `${Math.cos(angle) * distance}px`);
    button.style.setProperty("--escape-y", `${Math.sin(angle) * distance}px`);
    button.style.setProperty("--escape-spin", `${540 + Math.random() * 240}deg`);
    button.classList.remove("snap-back");
    void button.offsetWidth;
    button.classList.add("escape");
    const previous = timers.current.get(button);
    if (previous) window.clearTimeout(previous);
    const timer = window.setTimeout(() => {
      button.classList.remove("escape");
      button.classList.add("snap-back");
      window.setTimeout(() => button.classList.remove("snap-back"), 220);
    }, 800);
    timers.current.set(button, timer);
  }

  return (
    <div className="hero-wheel rise relative mt-16 aspect-square w-[min(92vw,520px)]">
      <div className="absolute inset-0 rounded-full border border-[#E5B84B]/35 shadow-[0_0_55px_rgba(0,212,255,0.12)]" />
      <div className="absolute inset-6 rounded-full border border-dashed border-[#00D4FF]/70" />
      <div className="absolute inset-14 rounded-full border border-[#FF006E]/35" />
      <div className="wheel absolute inset-0">
        {icons.map(({ label, className, icon }) => (
          <button
            key={label}
            type="button"
            aria-label={label}
            onMouseEnter={(event) => escape(event.currentTarget)}
            onClick={(event) => escape(event.currentTarget)}
            onTouchStart={(event) => escape(event.currentTarget)}
            className={`orbit-icon absolute grid size-16 place-items-center rounded-full border-[3px] border-[#00D4FF]/80 bg-[#120910]/90 text-[#E5B84B] ${className}`}
          >
            <Glyph>{icon}</Glyph>
          </button>
        ))}
      </div>
      <a id="start-experience-link" href="#first-bite" className="gold-shimmer">
        <span className="relative z-10 text-[11px] tracking-[.25em] uppercase">Enter</span>
        <strong className="relative z-10 font-heading text-2xl">START</strong>
      </a>
    </div>
  );
}
