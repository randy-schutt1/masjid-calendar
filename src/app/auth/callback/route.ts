import { NextResponse, type NextRequest } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { NEXT_COOKIE } from "@/lib/login-cookie";

// The email link and Google sign-in land here with a one-time code; trade it for a session.
export async function GET(request: NextRequest) {
  const url = request.nextUrl;
  const code = url.searchParams.get("code");
  const next = url.searchParams.get("next") ?? request.cookies.get(NEXT_COOKIE)?.value ?? "/admin";
  const safeNext = next.startsWith("/") && !next.startsWith("//") ? next : "/admin";
  if (code) {
    const supabase = await createClient({ writeCookies: true });
    const { error } = await supabase.auth.exchangeCodeForSession(code);
    if (!error) {
      const [{ data: isOrganizer }, { data: speakerId }, { data: hasMasjid }] = await Promise.all([
        supabase.rpc("claim_invite"),
        supabase.rpc("claim_speaker"),
        supabase.rpc("claim_masjids"),
      ]);
      // Everyone starts on their own page: only organizers on the organizer screens.
      const own = isOrganizer ? null : speakerId ? "/me" : hasMasjid ? "/my-masjid" : null;
      const target = own && safeNext.startsWith("/admin") ? own : safeNext;
      const res = NextResponse.redirect(new URL(target, url.origin));
      res.cookies.delete(NEXT_COOKIE);
      return res;
    }
  }
  return NextResponse.redirect(new URL("/login?error=link", url.origin));
}
