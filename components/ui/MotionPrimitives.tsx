"use client";

import { useRef } from "react";
import { AnimatePresence, motion, useMotionValue, useReducedMotion, type Variants } from "framer-motion";
import { cn } from "@/lib/utils";

const spring = { type: "spring" as const, stiffness: 420, damping: 28 };

type ButtonProps = React.ComponentProps<"button">;

/** Press sinks, hover lifts. Motion stays on transform. */
export function MagneticButton({ className, children, ...props }: ButtonProps) {
  const reduce = useReducedMotion();
  return (
    <motion.span
      whileHover={reduce ? undefined : { scale: 1.03, y: -2 }}
      whileTap={reduce ? undefined : { scale: 0.95 }}
      transition={spring}
      className="inline-flex"
    >
      <button type="button" className={cn("inline-flex items-center justify-center gap-2 rounded-full", className)} {...props}>
        {children}
      </button>
    </motion.span>
  );
}

/** Primary call to action with a light sweep. The sweep is a translated opacity band. */
export function PulseButton({ className, children, ...props }: ButtonProps) {
  const reduce = useReducedMotion();
  return (
    <motion.span
      whileHover={reduce ? undefined : { scale: 1.03, y: -2 }}
      whileTap={reduce ? undefined : { scale: 0.95 }}
      transition={spring}
      className="inline-flex"
    >
      <button
        type="button"
        className={cn(
          "relative inline-flex items-center justify-center gap-2 overflow-hidden rounded-full bg-brand font-bold text-ink glow",
          className,
        )}
        {...props}
      >
        {!reduce && (
          <motion.span
            aria-hidden
            className="pointer-events-none absolute inset-y-0 w-1/3 bg-gradient-to-r from-transparent via-white/55 to-transparent"
            initial={{ x: "-130%" }}
            animate={{ x: "320%" }}
            transition={{ duration: 1.6, repeat: Infinity, repeatDelay: 1.4, ease: "linear" }}
          />
        )}
        <span className="relative inline-flex items-center gap-2">{children}</span>
      </button>
    </motion.span>
  );
}

/** Glass card that tilts a few degrees toward the pointer and lights a soft edge. */
export function InteractiveCard({ className, children }: { className?: string; children: React.ReactNode }) {
  const reduce = useReducedMotion();
  const frame = useRef<HTMLDivElement>(null);
  const rotateX = useMotionValue(0);
  const rotateY = useMotionValue(0);
  const glow = useMotionValue(0);

  function follow(event: React.MouseEvent<HTMLDivElement>) {
    if (reduce || !frame.current) return;
    const box = frame.current.getBoundingClientRect();
    const px = (event.clientX - box.left) / box.width;
    const py = (event.clientY - box.top) / box.height;
    rotateY.set((px - 0.5) * 7);
    rotateX.set((0.5 - py) * 7);
    glow.set(1);
    frame.current.style.setProperty("--mx", `${px * 100}%`);
    frame.current.style.setProperty("--my", `${py * 100}%`);
  }

  function rest() {
    rotateX.set(0);
    rotateY.set(0);
    glow.set(0);
  }

  return (
    <div className="[perspective:900px]">
      <motion.div
        ref={frame}
        onMouseMove={follow}
        onMouseLeave={rest}
        style={{ rotateX, rotateY }}
        className={cn("glass relative overflow-hidden rounded-2xl", className)}
      >
        <motion.span
          aria-hidden
          style={{ opacity: glow }}
          className="pointer-events-none absolute inset-0 bg-[radial-gradient(14rem_circle_at_var(--mx,50%)_var(--my,0%),rgba(255,126,95,0.22),transparent_62%)]"
        />
        <div className="relative">{children}</div>
      </motion.div>
    </div>
  );
}

const listVariants: Variants = {
  hidden: {},
  show: { transition: { staggerChildren: 0.07 } },
};

const itemVariants: Variants = {
  hidden: { opacity: 0, y: 18 },
  show: { opacity: 1, y: 0, transition: { duration: 0.45, ease: [0.22, 1, 0.36, 1] } },
};

export function StaggerList({ className, children }: { className?: string; children: React.ReactNode }) {
  const reduce = useReducedMotion();
  if (reduce) return <div className={className}>{children}</div>;
  return (
    <motion.div className={className} initial="hidden" animate="show" variants={listVariants}>
      {children}
    </motion.div>
  );
}

export function StaggerItem({ className, children }: { className?: string; children: React.ReactNode }) {
  const reduce = useReducedMotion();
  if (reduce) return <div className={className}>{children}</div>;
  return (
    <motion.div className={className} variants={itemVariants}>
      {children}
    </motion.div>
  );
}

/** Spring sheet. Enter and leave use translateY and opacity only. */
export function BottomSheet({
  open,
  title,
  onClose,
  children,
}: {
  open: boolean;
  title: string;
  onClose: () => void;
  children: React.ReactNode;
}) {
  const reduce = useReducedMotion();
  return (
    <AnimatePresence>
      {open && (
        <>
          <motion.button
            type="button"
            aria-label="Close"
            className="fixed inset-0 z-50 bg-black/60"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={onClose}
          />
          <motion.div
            role="dialog"
            aria-modal="true"
            aria-label={title}
            className="glass-strong fixed inset-x-0 bottom-0 z-50 max-h-[80dvh] overflow-auto rounded-t-3xl p-5 pb-8"
            initial={reduce ? { opacity: 0 } : { y: "100%" }}
            animate={reduce ? { opacity: 1 } : { y: 0 }}
            exit={reduce ? { opacity: 0 } : { y: "100%" }}
            transition={reduce ? { duration: 0.15 } : { type: "spring", stiffness: 380, damping: 36 }}
          >
            <div className="mx-auto mb-4 h-1 w-10 rounded-full bg-white/20" aria-hidden />
            <h2 className="font-heading text-xl">{title}</h2>
            <div className="mt-4">{children}</div>
          </motion.div>
        </>
      )}
    </AnimatePresence>
  );
}
