import { timingSafeEqual } from "node:crypto";
import { publicClient } from "@/lib/data";
import { deliverNotifications } from "@/lib/notify/send";

// Once a day (vercel.json): reminds masjids that haven't answered, tells the
// organizers whom to call, and sends anything still queued. Vercel sends
// CRON_SECRET as the bearer token.
export async function GET(request: Request) {
  const secret = process.env.CRON_SECRET;
  const given = Buffer.from(request.headers.get("authorization") ?? "");
  const wanted = Buffer.from(`Bearer ${secret}`);
  if (!secret || given.length !== wanted.length || !timingSafeEqual(given, wanted)) return new Response("Not allowed.", { status: 401 });
  const { data: queued, error } = await publicClient().rpc("queue_reminders", { p_secret: secret });
  if (error) return Response.json({ error: error.message }, { status: 500 });
  return Response.json({ queued, sent: await deliverNotifications() });
}
