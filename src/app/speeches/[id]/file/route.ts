import { connection } from "next/server";
import { getSession } from "@/lib/auth";
import { isUuid } from "@/lib/params";
import { getSpeech } from "@/lib/speaking";
import { SPEECH_TYPES, type SpeechType } from "@/lib/speech-file";

// A stored speech, for whoever may read it (the database decides). Always a
// download, never shown in the page: people upload these.
export async function GET(_request: Request, ctx: RouteContext<"/speeches/[id]/file">) {
  await connection();
  const { id } = await ctx.params;
  const { supabase } = await getSession();
  const speech = isUuid(id) ? await getSpeech(supabase, id) : null;
  const { data } = speech ? await supabase.rpc("speech_content", { p_speech: id }) : { data: null };
  if (!speech || !data) {
    return new Response("Speech not found.", { status: 404, headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store" } });
  }
  const ascii = speech.file_name.replace(/[^\x20-\x7e]|["\\]/g, "_");
  return new Response(Buffer.from(data as string, "base64"), {
    headers: {
      "Content-Type": SPEECH_TYPES[speech.file_type as SpeechType],
      "Content-Disposition": `attachment; filename="${ascii}"; filename*=UTF-8''${encodeURIComponent(speech.file_name).replace(/['()*]/g, (c) => "%" + c.charCodeAt(0).toString(16).toUpperCase())}`,
      "X-Content-Type-Options": "nosniff",
      "Cache-Control": "private, no-store",
    },
  });
}
