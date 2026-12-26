import { revalidatePath } from "next/cache";
import { connection } from "next/server";
import { z } from "zod";
import { getSpeakerSession } from "@/lib/auth";
import { checkSpeechFile, cleanFileName, MAX_SPEECH_BYTES } from "@/lib/speech-file";

const fail = (error: string, status = 400) => Response.json({ error }, { status, headers: { "Cache-Control": "no-store" } });

// Stores a speech for the signed-in speaker: a file, or pasted text. A route
// rather than a Server Action, which stops at 1 MB.
export async function POST(request: Request) {
  await connection();
  // Server Actions check this by themselves; a route has to.
  const origin = request.headers.get("origin");
  if (origin && new URL(origin).host !== request.headers.get("host")) return fail("Not allowed.", 403);
  const { supabase, speaker } = await getSpeakerSession();
  if (!speaker) return fail("Sign in as a speaker first.", 401);
  if (Number(request.headers.get("content-length") ?? 0) > MAX_SPEECH_BYTES + 100_000) return fail("That file is over 4 MB. Save it as a smaller PDF, or paste the text.", 413);

  let form: FormData;
  try {
    form = await request.formData();
  } catch {
    return fail("Could not read that file.");
  }
  const file = form.get("file"), text = String(form.get("text") ?? "").trim();
  const upload = file instanceof File && file.size > 0 ? file : null;
  if (!upload && !text) return fail("Choose a file or paste your speech.");
  const typed = String(form.get("title") ?? "").trim();
  const name = upload ? cleanFileName(upload.name) : `${cleanFileName(typed) || "Speech"}.txt`;
  const bytes = upload ? new Uint8Array(await upload.arrayBuffer()) : new TextEncoder().encode(text);
  const kind = checkSpeechFile(name, bytes);
  if ("error" in kind) return fail(kind.error);
  const title = (typed || name.replace(/\.[^.]+$/, "")).slice(0, 200);
  const ids = z.object({ event: z.guid().nullable(), topic: z.guid().nullable() }).safeParse({ event: form.get("event") || null, topic: form.get("topic") || null });
  if (!ids.success) return fail("Unknown talk or topic.");

  const { data, error } = await supabase.rpc("save_speech", {
    p_title: title,
    p_file_name: name,
    p_file_type: kind.type,
    p_content: Buffer.from(bytes).toString("base64"),
    p_shared: form.get("shared") === "on",
    p_topic: ids.data.topic,
    p_event: ids.data.event,
  });
  if (error) return fail(["22023", "42501"].includes(error.code) ? error.message : "Could not save that speech.");
  revalidatePath("/", "layout");
  return Response.json({ id: data }, { headers: { "Cache-Control": "no-store" } });
}
