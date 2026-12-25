import { describe, expect, it } from "vitest";
import { renderEmail, type Mail } from "./emails";

const base: Mail = {
  id: "1", kind: "ask", audience: "contact", to_email: "c@masjid.test", token: "t".repeat(64),
  payload: { title: "Jumu'ah", starts_at: "2027-01-08T18:15:00Z", ends_at: "2027-01-08T19:00:00Z", event_id: "e1", masjid: "Masjid An-Noor", speaker: "Imam Abdullah" },
};
const render = (m: Partial<Mail>, payload = {}) => renderEmail({ ...base, ...m, payload: { ...base.payload, ...payload } }, "https://cal.test", "Masjid Calendar");

describe("booking emails", () => {
  it("asks the masjid in local time, with their private link", () => {
    const m = render({})!;
    expect(m.subject).toBe("Is Fri, Jan 8 free at Masjid An-Noor?");
    expect(m.text).toContain("Friday, January 8, 1:15 PM to 2:00 PM");
    expect(m.text).toContain(`https://cal.test/reply/${"t".repeat(64)}`);
  });
  it("never puts the masjid's link in mail to anyone else", () => {
    for (const audience of ["organizer", "speaker"] as const)
      for (const kind of ["asked", "booked", "confirmed", "taken", "masjid_booked", "no_answer"])
        expect(render({ kind, audience, token: null })!.html).not.toContain("/reply/");
  });
  it("sends a masjid's people no link they would have to sign in for", () => {
    for (const kind of ["asked", "booked", "confirmed", "taken", "masjid_booked", "no_answer", "withdrawn"])
      expect(render({ kind, audience: "person", token: null })!.html).not.toContain("https://");
  });
  it("won't ask without a link to answer from", () => expect(render({ token: null })).toBeNull());
  it("says who the masjid has instead", () => expect(render({ kind: "taken", audience: "organizer", token: null }, { taken_by: "Br. Bilal" })!.text).toContain("already has Br. Bilal"));
  it("escapes names", () => expect(render({}, { speaker: '<img src=x onerror="a">' })!.html).not.toContain("<img"));
  it("keeps a subject on one line", () => expect(render({}, { masjid: "A\r\nBcc: x@y.z" })!.subject).not.toMatch(/[\r\n]/));
});
