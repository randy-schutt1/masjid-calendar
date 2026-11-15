import { createServerClient } from "@supabase/ssr";
import { cookies } from "next/headers";
import { DB_SCHEMA } from "./schema";

/**
 * Supabase client for Server Components, Server Actions and Route Handlers,
 * acting as the visitor.
 *
 * Only signing in and out write the session cookies (`writeCookies: true`).
 * Everywhere else the session is kept fresh by src/proxy.ts, which runs before
 * every /admin request. Writing cookies from a Server Action makes Next render
 * the page again inside that action, which (Next 16.4 dev) throws an
 * InvariantError about mismatched cookie stores.
 */
export async function createClient({ writeCookies = false }: { writeCookies?: boolean } = {}) {
  const cookieStore = await cookies();
  return createServerClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!, {
    db: { schema: DB_SCHEMA },
    cookies: {
      getAll: () => cookieStore.getAll(),
      setAll: (toSet) => {
        if (!writeCookies) return;
        toSet.forEach(({ name, value, options }) => cookieStore.set(name, value, options));
      },
    },
  });
}
