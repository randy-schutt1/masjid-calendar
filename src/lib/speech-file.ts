// Which files count as a speech. Pure, so the form, the upload and the tests share it.

/** Vercel accepts requests up to 4.5 MB; the database stops at the same 4 MB. */
export const MAX_SPEECH_BYTES = 4_000_000;

export const SPEECH_TYPES = {
  pdf: "application/pdf",
  doc: "application/msword",
  docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  txt: "text/plain; charset=utf-8",
} as const;
export type SpeechType = keyof typeof SPEECH_TYPES;
export const SPEECH_ACCEPT = ".pdf,.doc,.docx,.txt";

const startsWith = (b: Uint8Array, sig: number[]) => sig.every((v, i) => b[i] === v);

/** The type of an uploaded file, by its name and its first bytes; or what is wrong with it. */
export function checkSpeechFile(name: string, bytes: Uint8Array): { type: SpeechType } | { error: string } {
  const ext = name.split(".").pop()?.toLowerCase() ?? "";
  if (!Object.hasOwn(SPEECH_TYPES, ext)) return { error: "Choose a PDF, Word or text file." };
  if (bytes.length === 0) return { error: "That file is empty." };
  if (bytes.length > MAX_SPEECH_BYTES) return { error: "That file is over 4 MB. Save it as a smaller PDF, or paste the text." };
  const type = ext as SpeechType;
  const ok = {
    pdf: startsWith(bytes, [0x25, 0x50, 0x44, 0x46]), // %PDF
    docx: startsWith(bytes, [0x50, 0x4b, 0x03, 0x04]), // a zip
    doc: startsWith(bytes, [0xd0, 0xcf, 0x11, 0xe0]), // an Office 97 file
    txt: !bytes.includes(0),
  }[type];
  return ok ? { type } : { error: `That doesn’t look like a ${type === "txt" ? "text" : type.toUpperCase()} file. Save it again and retry.` };
}

/** A file name safe to store and to send back in a header. */
export function cleanFileName(name: string): string {
  const base = name.replace(/^.*[\\/]/, "").replace(/[\p{C}"<>:|?*]/gu, "").trim();
  const dot = base.lastIndexOf(".");
  return dot > 0 ? base.slice(0, dot).slice(0, 150) + base.slice(dot) : base.slice(0, 150);
}

export const fileSize = (n: number) => (n >= 1_000_000 ? `${(n / 1_000_000).toFixed(1)} MB` : `${Math.max(1, Math.round(n / 1000))} KB`);
