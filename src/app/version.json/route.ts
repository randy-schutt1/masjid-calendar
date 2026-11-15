import { connection } from "next/server";

// The build this server is running. Never cached anywhere, so an open app
// always learns about a new deployment the next time it comes to the front.
export async function GET() {
  await connection();
  return Response.json(
    { build: process.env.NEXT_PUBLIC_BUILD ?? null },
    { headers: { "Cache-Control": "no-store, max-age=0", "CDN-Cache-Control": "no-store", "Vercel-CDN-Cache-Control": "no-store" } },
  );
}
