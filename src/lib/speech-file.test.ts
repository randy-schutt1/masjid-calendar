import { describe, expect, it } from "vitest";
import { checkSpeechFile, cleanFileName, MAX_SPEECH_BYTES } from "./speech-file";

const bytes = (s: string) => new TextEncoder().encode(s);

describe("speech files", () => {
  it("takes PDF, Word and text", () => {
    expect(checkSpeechFile("a.PDF", bytes("%PDF-1.7"))).toEqual({ type: "pdf" });
    expect(checkSpeechFile("a.docx", bytes("PK\x03\x04"))).toEqual({ type: "docx" });
    expect(checkSpeechFile("a.txt", bytes("بسم الله"))).toEqual({ type: "txt" });
  });
  it("refuses other types, disguises, empty and oversized files", () => {
    for (const [name, b] of [["a.html", bytes("<p>")], ["a.constructor", bytes("x")], ["pdf", bytes("")], ["a.pdf", bytes("MZ")], ["a.txt", bytes("a\0b")], ["a.txt", new Uint8Array(MAX_SPEECH_BYTES + 1).fill(65)]] as const)
      expect(checkSpeechFile(name, b)).toHaveProperty("error");
  });
  it("cleans names but keeps the extension", () => {
    expect(cleanFileName('C:\\docs\\my "talk"\r\n.pdf')).toBe("my talk.pdf");
    expect(cleanFileName("x".repeat(400) + ".pdf")).toHaveLength(154);
  });
});
