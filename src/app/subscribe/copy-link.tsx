"use client";

import { useState } from "react";
import { buttonVariants } from "@/components/ui/button";

export function CopyLink({ url }: { url: string }) {
  const [copied, setCopied] = useState(false);
  const webcal = url.replace(/^https?:/, "webcal:");
  return (
    <div className="flex gap-2">
      <a href={webcal} className={buttonVariants({ size: "sm" })}>
        Subscribe
      </a>
      <button
        type="button"
        className={buttonVariants({ variant: "outline", size: "sm" })}
        onClick={async () => {
          await navigator.clipboard.writeText(url);
          setCopied(true);
          setTimeout(() => setCopied(false), 2000);
        }}
      >
        {copied ? "Copied" : "Copy link"}
      </button>
    </div>
  );
}
