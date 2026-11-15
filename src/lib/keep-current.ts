// Keeps an open copy of the app on the published build with nothing for the
// visitor to do. Adapted from apps/quran-class-mastery/src/lib/keep-current.ts.
//
// Nothing of the app is kept in the browser (no service worker), so every
// opening loads from the server. What is left is a copy that stays open: an
// iPhone Home Screen app is hardly ever closed, only sent to the back, and a
// page that is brought back is not loaded again. So each time the app comes to
// the front it asks which build is published and, when it is another one and
// nothing on screen would be lost, loads the page again — once.

export const RUNNING_BUILD: string | undefined = process.env.NEXT_PUBLIC_BUILD || undefined;

/** True when the server publishes a build other than the one running. False when it cannot be reached. */
export async function newerBuildIsPublished(): Promise<boolean> {
  if (!RUNNING_BUILD) return false;
  try {
    const res = await fetch("/version.json", { cache: "no-store" });
    if (!res.ok) return false;
    const published: unknown = ((await res.json()) as { build?: unknown }).build;
    return typeof published === "string" && published !== RUNNING_BUILD;
  } catch {
    return false;
  }
}

/**
 * For a few seconds after a deployment the host can announce the new build
 * while still answering with the old page. Before loading again, fetch the
 * page afresh and check it no longer names this copy's scripts.
 */
export async function newerPageIsServed(): Promise<boolean> {
  try {
    const running = [...document.scripts]
      .map((s) => s.getAttribute("src"))
      .filter((src): src is string => !!src && src.includes("/_next/static/"));
    if (running.length === 0) return true;
    const res = await fetch(`${window.location.pathname}${window.location.search}`, { cache: "no-store", headers: { accept: "text/html" } });
    if (!res.ok) return false;
    const page = await res.text();
    return running.some((src) => !page.includes(src));
  } catch {
    return false;
  }
}

export const PAGE_LOOKS_BEFORE_LOADING_ANYWAY = 3;

const TEXT_TYPES = ["text", "search", "number", "date", "time", "datetime-local", "email", "url", "tel", "password"];
let typedInto: HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement | null = null;
let watching = false;

/** Remembers the last field typed into; React keeps defaults in step with values, so it can't be read off the page later. */
export function watchTyping(): void {
  if (watching || typeof document === "undefined") return;
  watching = true;
  const remember = (event: Event) => {
    const f = event.target;
    if (f instanceof HTMLTextAreaElement || f instanceof HTMLSelectElement || (f instanceof HTMLInputElement && TEXT_TYPES.includes(f.type))) {
      typedInto = f;
    }
  };
  document.addEventListener("input", remember, true);
  document.addEventListener("change", remember, true);
}

/** Whether reloading now would cost anything: an open dialog, or a form with edits on screen. */
export function somethingUnsavedOnScreen(): boolean {
  if (document.querySelector('dialog[open], [aria-modal="true"], [data-dirty="true"]')) return true;
  return !!typedInto && typedInto.isConnected && typedInto.closest("form") !== null;
}
