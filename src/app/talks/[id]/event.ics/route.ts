import { connection, NextResponse, type NextRequest } from "next/server";
import { getEvent } from "@/lib/data";
import { buildEvent, talkToIcal } from "@/lib/ical";
import { isUuid } from "@/lib/params";
import { createClient } from "@/lib/supabase/server";
import { dateInZone } from "@/lib/time";

// One confirmed talk as an .ics file, for the "Add to calendar" button.
// It follows the talk page's rules exactly: src/proxy.ts sends signed-out
// visitors to sign in, and the talk is read as the signed-in visitor, so the
// database's own read rules decide who gets anything. Nothing here identifies
// the person: the address holds only the talk's id.
export async function GET(request: NextRequest, ctx: RouteContext<"/talks/[id]/event.ics">) {
  await connection();
  try {
    const { id } = await ctx.params;
    if (!isUuid(id)) return notFound();

    // The proxy only checks the session token's signature. Ask the sign-in
    // service too, so a session that has been ended (signed out elsewhere,
    // access removed) gets no file even while its token is still unexpired.
    const { data } = await (await createClient()).auth.getUser();
    if (!data.user) return signIn(request);

    const e = await getEvent(id);
    if (!e || e.status !== "confirmed") return notFound();

    return new Response(buildEvent(talkToIcal(e, new URL(request.url).origin)), {
      headers: {
        "Content-Type": "text/calendar; charset=utf-8",
        "Content-Disposition": `attachment; filename="talk-${dateInZone(new Date(e.starts_at))}.ics"`,
        "Cache-Control": "private, no-store",
      },
    });
  } catch {
    // Any failure answers the same as "no such talk": nothing internal is shown.
    return notFound();
  }
}

function notFound() {
  return new Response("Talk not found.", {
    status: 404,
    headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store" },
  });
}

// An ended or missing session counts as signed out. No return address is sent
// along: after signing in, the person opens the talk and uses the button again.
function signIn(request: NextRequest) {
  const res = NextResponse.redirect(new URL("/login", request.url));
  res.headers.set("Cache-Control", "no-store");
  return res;
}
