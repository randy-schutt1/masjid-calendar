"use client";

import { useTransition } from "react";
import { toast } from "sonner";
import { sendAppLink } from "@/app/admin/actions";
import { CopyButton } from "@/components/copy-button";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

/** Emails one person the app link, or copies it where email isn't set up. It is the same link for everyone. */
export function AppLink({ email, name, url, canEmail, className }: { email: string; name: string; url: string; canEmail: boolean; className?: string }) {
  const [pending, start] = useTransition();
  if (!canEmail) return <CopyButton text={url} label="Copy the app link" className={className} />;
  return (
    <Button
      type="button"
      variant="outline"
      size="sm"
      className={cn(className)}
      disabled={pending}
      aria-label={`Send ${name} the app link`}
      onClick={() =>
        start(async () => {
          const res = await sendAppLink(email);
          if (res.ok) toast.success(`${name} has been sent the app link.`);
          else toast.error(res.error ?? "Could not send it.");
        })
      }
    >
      {pending ? "Sending…" : "Send the app link"}
    </Button>
  );
}
