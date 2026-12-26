import { runCron } from "@/lib/notify/cron";

// Every five minutes (vercel.json): reminds people of a talk a day before and
// an hour before, tells speakers which dates need someone, tells
// admins which speakers have no email, and sends any mail still queued.
export const GET = (request: Request) => runCron(request, "queue_talk_reminders", "queue_open_dates", "queue_missing_emails");
