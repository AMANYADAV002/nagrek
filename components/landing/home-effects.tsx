"use client";

import { useEffect } from "react";

const colours = ["#8f2948", "#6ea99c", "#efd19c", "#c98250", "#c15b70"];

/** Particles, pointer glow, shooting stars, and the dish-card drift. Client-only so the markup matches the server. */
export function HomeEffects() {
  useEffect(() => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const root = document.querySelector("[data-dining-root]");
    if (!root) return;

    const layer = document.createElement("div");
    layer.className = "ambient-particles";
    layer.setAttribute("aria-hidden", "true");
    root.appendChild(layer);

    for (let i = 0; i < 28; i += 1) {
      const dot = document.createElement("span");
      const size = 1 + Math.random() * 3.5;
      dot.className = "ambient-particle";
      dot.style.left = `${Math.random() * 100}%`;
      dot.style.top = `${Math.random() * 100}%`;
      dot.style.width = `${size}px`;
      dot.style.height = `${size}px`;
      dot.style.setProperty("--particle-color", colours[i % colours.length]);
      dot.style.setProperty("--particle-delay", `${Math.random() * 8}s`);
      dot.style.setProperty("--particle-duration", `${7 + Math.random() * 9}s`);
      dot.style.setProperty("--particle-drift-x", `${-35 + Math.random() * 70}px`);
      dot.style.setProperty("--particle-drift-y", `${-45 + Math.random() * 90}px`);
      layer.appendChild(dot);
    }

    const glow = document.createElement("div");
    glow.className = "pointer-glow";
    glow.setAttribute("aria-hidden", "true");
    document.body.appendChild(glow);
    let x = -300;
    let y = -300;
    let tx = x;
    let ty = y;
    let frame = 0;
    const onMove = (event: PointerEvent) => {
      tx = event.clientX;
      ty = event.clientY;
    };
    const move = () => {
      x += (tx - x) * 0.08;
      y += (ty - y) * 0.08;
      glow.style.transform = `translate3d(${x}px, ${y}px, 0) translate(-50%, -50%)`;
      frame = window.requestAnimationFrame(move);
    };
    window.addEventListener("pointermove", onMove, { passive: true });
    frame = window.requestAnimationFrame(move);

    const onScroll = () => {
      const drift = window.scrollY * 0.025;
      document.querySelectorAll<HTMLElement>(".food-card").forEach((card, index) => {
        card.style.setProperty("--scroll-y", `${index % 2 ? drift : -drift}px`);
      });
    };
    window.addEventListener("scroll", onScroll, { passive: true });

    let starTimer = 0;
    const launch = () => {
      const star = document.createElement("span");
      star.className = "shooting-star";
      star.style.left = `${8 + Math.random() * 82}%`;
      star.style.top = `${8 + Math.random() * 62}%`;
      star.style.setProperty("--star-angle", `${-25 + Math.random() * 18}deg`);
      root.appendChild(star);
      window.setTimeout(() => star.remove(), 1450);
      starTimer = window.setTimeout(launch, 6500 + Math.random() * 7500);
    };
    const firstStar = window.setTimeout(launch, 2600);

    return () => {
      window.cancelAnimationFrame(frame);
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("scroll", onScroll);
      window.clearTimeout(starTimer);
      window.clearTimeout(firstStar);
      layer.remove();
      glow.remove();
    };
  }, []);

  return null;
}
