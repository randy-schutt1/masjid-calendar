import { runCron } from "@/lib/notify/cron";

// Once a day (vercel.json): reminds masjids that haven't answered, and tells
// the organizers whom to call.
export const GET = (request: Request) => runCron(request, "queue_reminders");
