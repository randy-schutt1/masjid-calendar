import "server-only";
import { timingSafeEqual } from "node:crypto";
import { publicClient } from "@/lib/data";
import { deliverNotifications } from "./send";

type Job = "queue_reminders" | "queue_talk_reminders" | "queue_open_dates" | "queue_open_week" | "queue_missing_emails";

/** Scheduled jobs: queue what is due, then send it. Vercel sends CRON_SECRET as the bearer token. */
export async function runCron(request: Request, ...jobs: Job[]): Promise<Response> {
  const secret = process.env.CRON_SECRET;
  const given = Buffer.from(request.headers.get("authorization") ?? "");
  const wanted = Buffer.from(`Bearer ${secret}`);
  if (!secret || given.length !== wanted.length || !timingSafeEqual(given, wanted)) return new Response("Not allowed.", { status: 401 });
  const db = publicClient();
  const results = await Promise.all(jobs.map((job) => db.rpc(job, { p_secret: secret })));
  // One job failing must not hold back the others' mail.
  const sent = await deliverNotifications();
  const errors = results.flatMap((r) => (r.error ? [r.error.message] : []));
  const queued = results.reduce((n, r) => n + Number(r.data ?? 0), 0);
  return errors.length ? Response.json({ error: errors.join("; "), queued, sent }, { status: 500 }) : Response.json({ queued, sent });
}
