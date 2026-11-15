"use client";

import { useEffect } from "react";
import {
  newerBuildIsPublished,
  newerPageIsServed,
  PAGE_LOOKS_BEFORE_LOADING_ANYWAY,
  somethingUnsavedOnScreen,
  watchTyping,
} from "@/lib/keep-current";

/** Loads the page again, once, when a newer deployment is published and nothing on screen would be lost. */
export function KeepCurrent() {
  useEffect(() => {
    watchTyping();
    let looking = false;
    let staleLooks = 0;
    let reloaded = false;

    async function look() {
      if (looking || reloaded || document.visibilityState !== "visible") return;
      looking = true;
      try {
        if (!(await newerBuildIsPublished())) return;
        if (!(await newerPageIsServed()) && ++staleLooks < PAGE_LOOKS_BEFORE_LOADING_ANYWAY) return;
        if (somethingUnsavedOnScreen()) return; // try again next time it comes to the front
        reloaded = true;
        window.location.reload();
      } finally {
        looking = false;
      }
    }

    const onShow = (e: PageTransitionEvent) => e.persisted && look();
    document.addEventListener("visibilitychange", look);
    window.addEventListener("focus", look);
    window.addEventListener("pageshow", onShow);
    void look();
    return () => {
      document.removeEventListener("visibilitychange", look);
      window.removeEventListener("focus", look);
      window.removeEventListener("pageshow", onShow);
    };
  }, []);
  return null;
}
