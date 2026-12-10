// A request for /talks//event.ics (the talk id left out) is redirected by the
// framework to /talks/event.ics, which would otherwise be read as a talk page
// whose id is "event.ics" and answer 200. Answer it like every other
// file address that has no talk: 404, plain text, nothing else.
export function GET() {
  return new Response("Talk not found.", {
    status: 404,
    headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store" },
  });
}
