import { runCron } from "@/lib/notify/cron";

// Every five minutes (vercel.json): reminds people of a talk a day before and
// an hour before, and sends any mail still queued.
export const GET = (request: Request) => runCron(request, "queue_talk_reminders");
