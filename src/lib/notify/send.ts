import "server-only";
import { publicClient } from "@/lib/data";
import { renderEmail, type Mail } from "./emails";

/** The live site's address: emails and copied links must not point at a preview. */
export function siteOrigin(): string {
  const host = process.env.VERCEL_PROJECT_PRODUCTION_URL;
  return host ? `https://${host}` : `http://localhost:${process.env.PORT || 3038}`;
}

/** Whether booking emails are set up. Without them organizers pass links on by hand. */
export function emailReady(): boolean {
  return Boolean(process.env.RESEND_API_KEY && process.env.EMAIL_FROM && process.env.CRON_SECRET);
}

/**
 * Sends the emails the database has queued. Called after every change to a
 * booking (with `after`, so nobody waits for it) and once a day. It never
 * throws: a booking must not fail because an email did. What fails stays queued.
 */
export async function deliverNotifications(): Promise<number> {
  // Previews share the live database; only the live site sends its mail.
  if (!emailReady() || process.env.VERCEL_ENV === "preview") return 0;
  const db = publicClient();
  const secret = process.env.CRON_SECRET!;
  const { data, error } = await db.rpc("claim_outbox", { p_secret: secret });
  if (error) {
    console.error("Could not read queued emails:", error.message);
    return 0;
  }
  let sent = 0;
  for (const mail of (data ?? []) as Mail[]) {
    const problem = await send(mail);
    if (problem) console.error(`Email ${mail.id} (${mail.kind}) not sent: ${problem}`);
    else sent++;
    await db.rpc("finish_outbox", { p_secret: secret, p_id: mail.id, p_error: problem });
  }
  return sent;
}

async function send(mail: Mail): Promise<string | null> {
  const content = renderEmail(mail, siteOrigin(), process.env.NEXT_PUBLIC_SITE_NAME || "Masjid Calendar");
  if (!content) return `unknown kind ${mail.kind}`;
  try {
    const res = await fetch(process.env.RESEND_API_URL || "https://api.resend.com/emails", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${process.env.RESEND_API_KEY}`,
        "Content-Type": "application/json",
        // A retry after an unclear failure must not send the same email twice.
        "Idempotency-Key": mail.id,
      },
      body: JSON.stringify({ from: process.env.EMAIL_FROM, to: [mail.to_email], ...content }),
      signal: AbortSignal.timeout(10_000),
    });
    return res.ok ? null : `${res.status} ${(await res.text()).slice(0, 300)}`;
  } catch (e) {
    return e instanceof Error ? e.message : "network error";
  }
}
