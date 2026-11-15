"use client";

import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { usePathname, useRouter } from "next/navigation";
import { buttonVariants } from "@/components/ui/button";
import { AUTO_START_PATHS, START_TOUR_EVENT, TOURS, tourSeenKey, type TourRole } from "@/lib/tour";
import { cn } from "@/lib/utils";

const GUTTER = 16; // px from the screen edge
const GAP = 12; // px between highlight and card
const PAD = 6; // px of breathing room around the highlighted element
const FIND_FOR_MS = 5000; // a step's element may still be loading

function seen(role: TourRole) {
  try {
    return localStorage.getItem(tourSeenKey(role)) === "done";
  } catch {
    return true; // storage blocked: don't show it on every visit
  }
}

function markSeen(role: TourRole) {
  try {
    localStorage.setItem(tourSeenKey(role), "done");
  } catch {}
}

function visible(el: Element) {
  return el.getClientRects().length > 0;
}

type Box = { top: number; left: number; width: number; height: number };

/**
 * A step-by-step spotlight tour for the signed-in role. Starts by itself on a
 * first visit, and again whenever something dispatches START_TOUR_EVENT.
 * It marks itself aria-modal, which also keeps KeepCurrent from reloading mid-tour.
 */
export function Tour({ role }: { role: TourRole }) {
  const steps = TOURS[role];
  const router = useRouter();
  const pathname = usePathname();
  const [index, setIndex] = useState<number | null>(null);
  const [target, setTarget] = useState<{ step: number; el: Element | null } | null>(null);
  const [box, setBox] = useState<Box | null>(null);
  const [card, setCard] = useState({ width: 0, height: 0 });
  const cardRef = useRef<HTMLDivElement>(null);
  const step = index === null ? null : steps[index];

  const finish = useCallback(() => {
    markSeen(role);
    setIndex(null);
    setTarget(null);
  }, [role]);

  const go = useCallback((i: number) => {
    setTarget(null);
    setIndex(i);
  }, []);

  // First visit: start by itself, on a landing page only.
  useEffect(() => {
    if (seen(role) || !AUTO_START_PATHS.includes(window.location.pathname)) return;
    const t = setTimeout(() => setIndex((i) => i ?? 0), 700);
    return () => clearTimeout(t);
  }, [role]);

  useEffect(() => {
    const start = () => go(0);
    window.addEventListener(START_TOUR_EVENT, start);
    return () => window.removeEventListener(START_TOUR_EVENT, start);
  }, [go]);

  // Go to the step's page, then wait for its element to appear.
  useEffect(() => {
    if (index === null || !step) return;
    if (step.path && pathname !== step.path) {
      router.push(step.path);
      return;
    }
    if (!step.target) {
      const t = setTimeout(() => setTarget({ step: index, el: null }), 0);
      return () => clearTimeout(t);
    }
    const selector = `[data-tour="${step.target}"]`;
    const started = performance.now();
    const timer = setInterval(() => {
      const el = [...document.querySelectorAll(selector)].find(visible) ?? null;
      if (!el && performance.now() - started < FIND_FOR_MS) return;
      clearInterval(timer);
      if (el) {
        const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
        el.scrollIntoView({ block: "center", inline: "center", behavior: still ? "auto" : "smooth" });
      }
      setTarget({ step: index, el });
    }, 80);
    return () => clearInterval(timer);
  }, [index, step, pathname, router]);

  // Follow the element as the page scrolls, resizes or finishes loading.
  const el = target && target.step === index ? target.el : null;
  useEffect(() => {
    if (!el) return;
    let frame = 0;
    const measure = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        const r = el.getBoundingClientRect();
        setBox({ top: r.top - PAD, left: r.left - PAD, width: r.width + PAD * 2, height: r.height + PAD * 2 });
      });
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    window.addEventListener("scroll", measure, { capture: true, passive: true });
    window.addEventListener("resize", measure);
    return () => {
      cancelAnimationFrame(frame);
      ro.disconnect();
      window.removeEventListener("scroll", measure, { capture: true });
      window.removeEventListener("resize", measure);
    };
  }, [el]);

  const ready = index !== null && target?.step === index;

  // Measure the card so it can sit beside the highlight without leaving the screen.
  useLayoutEffect(() => {
    if (!ready || !cardRef.current) return;
    const { offsetWidth: width, offsetHeight: height } = cardRef.current;
    setCard((c) => (c.width === width && c.height === height ? c : { width, height }));
    cardRef.current.focus({ preventScroll: true });
  }, [ready, index, box]);

  // Keyboard: Esc ends, arrows move, Tab stays inside the card.
  useEffect(() => {
    if (index === null) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") finish();
      else if (e.key === "ArrowRight") {
        if (index < steps.length - 1) go(index + 1);
        else finish();
      }
      else if (e.key === "ArrowLeft" && index > 0) go(index - 1);
      else if (e.key === "Tab" && cardRef.current) {
        const items = [...cardRef.current.querySelectorAll<HTMLElement>("button")];
        if (!items.length) return;
        const first = items[0], last = items[items.length - 1];
        if (e.shiftKey && (document.activeElement === first || document.activeElement === cardRef.current)) {
          e.preventDefault();
          last.focus();
        } else if (!e.shiftKey && document.activeElement === last) {
          e.preventDefault();
          first.focus();
        }
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [index, steps.length, go, finish]);

  if (index === null || !step || typeof document === "undefined") return null;

  const spot = el ? box : null;
  const last = index === steps.length - 1;
  const position = placeCard(spot, card);

  return createPortal(
    <div className="fixed inset-0 z-[60]" data-tour-overlay>
      {/* Catches clicks so the page underneath can't be changed mid-tour. */}
      <div className={cn("absolute inset-0", !spot && "bg-black/55 motion-safe:animate-in motion-safe:fade-in")} />
      {spot && (
        <div
          aria-hidden
          className="pointer-events-none absolute rounded-xl ring-2 ring-gold"
          style={{ ...spot, boxShadow: "0 0 0 9999px rgb(0 0 0 / 0.55)" }}
        />
      )}
      {ready && (
        <div
          ref={cardRef}
          role="dialog"
          aria-modal="true"
          aria-labelledby="tour-title"
          aria-describedby="tour-body"
          tabIndex={-1}
          className="absolute w-[min(22rem,calc(100vw-2rem))] rounded-2xl border bg-card p-5 text-card-foreground shadow-xl outline-none motion-safe:animate-in motion-safe:fade-in"
          style={position}
        >
          <p className="text-xs font-medium tracking-wide text-muted-foreground uppercase">
            {index === 0 ? "Quick tour" : `Step ${index} of ${steps.length - 1}`}
          </p>
          <h2 id="tour-title" className="mt-1 font-heading text-xl font-semibold">
            {step.title}
          </h2>
          <p id="tour-body" className="mt-2 text-sm leading-relaxed text-muted-foreground">
            {step.body}
          </p>
          <div className="mt-4 flex items-center gap-1.5" aria-hidden>
            {steps.map((_, i) => (
              <span key={i} className={cn("h-1.5 rounded-full bg-border transition-all", i === index ? "w-5 bg-primary" : "w-1.5")} />
            ))}
          </div>
          <div className="mt-4 flex items-center justify-between gap-2">
            {last ? (
              <span />
            ) : (
              <button type="button" onClick={finish} className={buttonVariants({ variant: "ghost", size: "sm" })}>
                {index === 0 ? "Not now" : "End tour"}
              </button>
            )}
            <div className="flex gap-2">
              {index > 0 && !last && (
                <button type="button" onClick={() => go(index - 1)} className={buttonVariants({ variant: "outline", size: "sm" })}>
                  Back
                </button>
              )}
              <button
                type="button"
                autoFocus
                onClick={() => (last ? finish() : go(index + 1))}
                className={buttonVariants({ size: "sm" })}
              >
                {index === 0 ? "Show me around" : last ? "Done" : "Next"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>,
    document.body,
  );
}

/** Below the highlight if it fits, else above, else pinned to the bottom; centred when nothing is highlighted. */
function placeCard(spot: Box | null, card: { width: number; height: number }): React.CSSProperties {
  const vw = window.innerWidth, vh = window.innerHeight;
  if (!spot) return { top: Math.max(GUTTER, (vh - card.height) / 2), left: Math.max(GUTTER, (vw - card.width) / 2) };
  const left = Math.min(Math.max(GUTTER, spot.left + spot.width / 2 - card.width / 2), vw - card.width - GUTTER);
  const below = spot.top + spot.height + GAP;
  if (below + card.height <= vh - GUTTER) return { top: below, left };
  const above = spot.top - GAP - card.height;
  if (above >= GUTTER) return { top: above, left };
  return { top: vh - card.height - GUTTER, left };
}

/** Restarts the tour; used on the guide page. */
export function StartTourButton({ className }: { className?: string }) {
  return (
    <button type="button" className={className ?? buttonVariants()} onClick={() => window.dispatchEvent(new Event(START_TOUR_EVENT))}>
      Take the tour
    </button>
  );
}
