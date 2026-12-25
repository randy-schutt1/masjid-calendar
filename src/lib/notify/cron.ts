import "server-only";
import { timingSafeEqual } from "node:crypto";
import { publicClient } from "@/lib/data";
import { deliverNotifications } from "./send";

/** A scheduled job: queue what is due, then send it. Vercel sends CRON_SECRET as the bearer token. */
export async function runCron(request: Request, job: "queue_reminders" | "queue_talk_reminders"): Promise<Response> {
  const secret = process.env.CRON_SECRET;
  const given = Buffer.from(request.headers.get("authorization") ?? "");
  const wanted = Buffer.from(`Bearer ${secret}`);
  if (!secret || given.length !== wanted.length || !timingSafeEqual(given, wanted)) return new Response("Not allowed.", { status: 401 });
  const { data: queued, error } = await publicClient().rpc(job, { p_secret: secret });
  if (error) return Response.json({ error: error.message }, { status: 500 });
  return Response.json({ queued, sent: await deliverNotifications() });
}
