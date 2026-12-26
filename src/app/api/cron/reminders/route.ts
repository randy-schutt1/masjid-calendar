import { runCron } from "@/lib/notify/cron";

// Once a day (vercel.json): reminds masjids that haven't answered, and tells
// the organizers whom to call. Also tells masjids about dates close by that
// still have no speaker.
export const GET = (request: Request) => runCron(request, "queue_reminders", "queue_open_week");
