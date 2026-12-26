import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import { REGISTER_PAGE } from "@/lib/register-page";

// Keeps the organizer's Supabase session fresh and sends signed-out visitors
// to sign in: nothing in the calendar is public. Public pages never need a session.
export async function proxy(request: NextRequest) {
  const path = request.nextUrl.pathname;
  // Tells ViewerGate which page this is: a masjid's people have only their own.
  request.headers.set("x-path", path);
  let response = NextResponse.next({ request });
  const supabase = createServerClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!, {
    cookies: {
      getAll: () => request.cookies.getAll(),
      setAll: (toSet) => {
        toSet.forEach(({ name, value }) => request.cookies.set(name, value));
        response = NextResponse.next({ request });
        toSet.forEach(({ name, value, options }) => response.cookies.set(name, value, options));
      },
    },
  });

  const { data } = await supabase.auth.getClaims();
  // The whole calendar is private; only signing in itself is open, and the
  // private link a speaker without an email registers from.
  const open = path === "/login" || path.startsWith("/auth/") || REGISTER_PAGE.test(path);
  if (!data?.claims && !open) {
    const url = request.nextUrl.clone();
    url.pathname = "/login";
    // The calendar file of a talk never carries a return address: after signing
    // in, the person opens the talk and uses the button again.
    const isFile = /^\/talks\/[^/]+\/event\.ics$/.test(path);
    url.search = path === "/" || isFile ? "" : `?next=${encodeURIComponent(path + request.nextUrl.search)}`;
    return NextResponse.redirect(url);
  }
  return response;
}

export const config = {
  // Every page. Skipped: build assets, /version.json (the freshness check must
  // work signed out) and /api/ical (calendar apps use a private feed link)
  // and /api/cron (checks its own secret).
  matcher: ["/((?!_next/|__nextjs|favicon.ico|version.json|api/ical|api/cron/|.*\\.(?:png|jpg|svg|ico|webmanifest|txt)$).*)"],
};
