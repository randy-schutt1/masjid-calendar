import { describe, expect, it } from "vitest";
import { renderEmail, renderInvite, type Mail } from "./emails";

const base: Mail = {
  id: "1", kind: "ask", audience: "contact", to_email: "c@masjid.test",
  payload: { title: "Jumu'ah", starts_at: "2027-01-08T18:15:00Z", ends_at: "2027-01-08T19:00:00Z", event_id: "e1", masjid: "Masjid An-Noor", speaker: "Imam Abdullah" },
};
const render = (m: Partial<Mail>, payload = {}) => renderEmail({ ...base, ...m, payload: { ...base.payload, ...payload } }, "https://cal.test", "Masjid Calendar");

describe("booking emails", () => {
  it("asks the masjid in local time, with the app link", () => {
    const m = render({})!;
    expect(m.subject).toBe("Is Fri, Jan 8 free at Masjid An-Noor?");
    expect(m.text).toContain("Friday, January 8, 1:15 PM to 2:00 PM");
    expect(m.text).toContain("Answer: https://cal.test/my-masjid");
    expect(m.text).toContain("Sign in with this address, c@masjid.test");
  });
  it("sends a masjid's people only to the page they can open", () => {
    for (const audience of ["person", "contact"] as const)
      for (const kind of ["asked", "booked", "confirmed", "taken", "masjid_booked", "no_answer", "withdrawn", "invite", "tomorrow"])
        expect(render({ kind, audience })!.html.match(/https:[^"]*/g)).toEqual(["https://cal.test/my-masjid"]);
  });
  it("sends the app link, saying what it opens", () => {
    const m = render({ kind: "app_link", audience: "person" }, { by: null })!;
    expect(m.subject).toBe("Your link to Masjid Calendar");
    expect(m.text).toContain("who is speaking at Masjid An-Noor");
    expect(m.text).toContain("Open the calendar: https://cal.test");
    expect(render({ kind: "app_link", audience: "speaker" }, { by: "lead@x.test" })!.text).toContain("lead@x.test invited you");
  });
  it("tells organizers who a masjid invited", () => expect(render({ kind: "speaker_invited", audience: "organizer" }, { by: "lead@x.test" })!.text).toContain("lead@x.test at Masjid An-Noor invited Imam Abdullah"));
  it("says who the masjid has instead", () => expect(render({ kind: "taken", audience: "organizer" }, { taken_by: "Br. Bilal" })!.text).toContain("already has Br. Bilal"));
  it("escapes names", () => expect(render({}, { speaker: '<img src=x onerror="a">' })!.html).not.toContain("<img"));
  it("keeps a subject on one line", () => expect(render({}, { masjid: "A\r\nBcc: x@y.z" })!.subject).not.toMatch(/[\r\n]/));
});

describe("open dates and requests", () => {
  const d = (starts_at: string, ends_at: string, masjid = "Masjid An-Noor") => ({ starts_at, ends_at, label: "Jumu'ah", masjid });
  const one = [d("2027-01-08T18:15:00Z", "2027-01-08T19:00:00Z")];
  it("tells a speaker about one date, or several in one email", () => {
    const m = render({ kind: "open_dates", audience: "speaker" }, { dates: one })!;
    expect(m.subject).toBe("Speaker needed: Fri, Jan 8 at Masjid An-Noor");
    expect(m.text).toContain("Friday, January 8, 1:15 PM to 2:00 PM: Jumu'ah at Masjid An-Noor");
    expect(m.text).toContain("https://cal.test/me");
    const many = render({ kind: "open_dates", audience: "speaker" }, { dates: Array(14).fill(one[0]) })!;
    expect(many.subject).toContain("14 dates");
    expect(many.text).toContain("And 2 more.");
  });
  it("gives the masjid the app link", () => {
    expect(render({ kind: "open_week" }, { dates: one })!.text).toContain("https://cal.test/my-masjid");
  });
  it("passes on what people wrote, escaped", () => {
    expect(render({ kind: "gave_back", audience: "organizer" }, { reason: "<b>ill</b>" })!.html).toContain("&lt;b&gt;ill");
    expect(render({ kind: "date_request", audience: "organizer" }, { note: "After Fajr" })!.text).toContain("After Fajr");
    expect(render({ kind: "request_declined", audience: "speaker" }, { note: "mine", reason: "Eid" })!.text).toContain("Their note: Eid");
  });
  it("names the date asked for and the one suggested", () => {
    const m = render({ kind: "request_countered", audience: "speaker" }, { was: "2027-01-06T18:15:00Z" })!;
    expect(m.text).toContain("Wednesday, January 6");
    expect(m.text).toContain("Friday, January 8");
  });
});

describe("calendar invitations", () => {
  const invite = { method: "REQUEST" as const, sequence: 2, talk: { ...base.payload, location: "Masjid An-Noor, 1 Main St" } };
  const file = (m: Partial<Mail>) => renderInvite({ ...base, kind: "confirmed", invite, ...m }, "https://cal.test", "Masjid Calendar", "Masjid Calendar <cal@masjid.test>")?.replace(/\r\n /g, "");
  it("is a request from the sender to this one person", () => {
    const ics = file({ audience: "speaker" })!;
    for (const line of ["METHOD:REQUEST", "UID:e1@cal.test", "SEQUENCE:2", "DTSTART:20270108T181500Z", "STATUS:CONFIRMED", "LOCATION:Masjid An-Noor\\, 1 Main St", 'ORGANIZER;CN="Masjid Calendar":mailto:cal@masjid.test'])
      expect(ics).toContain(`${line}\r\n`);
    expect(ics.match(/^ATTENDEE.*$/gm)).toEqual(["ATTENDEE;ROLE=REQ-PARTICIPANT;PARTSTAT=NEEDS-ACTION;RSVP=FALSE:mailto:c@masjid.test"]);
    expect(ics.match(/^TRIGGER.*$/gm)).toEqual(["TRIGGER:-P1D", "TRIGGER:-PT1H"]);
  });
  it("cancels under the same UID, without alarms", () => {
    const ics = file({ audience: "speaker", kind: "uninvite", invite: { ...invite, method: "CANCEL", sequence: 3 } })!;
    for (const line of ["METHOD:CANCEL", "UID:e1@cal.test", "SEQUENCE:3", "STATUS:CANCELLED"]) expect(ics).toContain(`${line}\r\n`);
    expect(ics).not.toContain("VALARM");
  });
  it("names no page in a masjid's own calendar entries", () => {
    for (const audience of ["person", "contact"] as const) expect(file({ audience })).not.toContain("https://");
  });
  it("is left out when there is none", () => expect(file({ invite: null })).toBeUndefined());
});

describe("missing emails", () => {
  const missing = [
    { speaker_id: "s1", speaker: "Samir", token: "a".repeat(64), talks: 2, starts_at: "2027-01-08T18:15:00Z", masjid: "Masjid An-Noor" },
    { speaker_id: "s2", speaker: "Umar <b>", token: "b".repeat(64), talks: 1, starts_at: "2027-01-09T18:15:00Z", masjid: null },
  ];
  const mail = (m = missing) => render({ kind: "missing_email", audience: "organizer" }, { missing: m });
  it("names each speaker, with where to add the email and the link to pass on", () => {
    const m = mail()!;
    expect(m.subject).toBe("No email saved for Samir and Umar <b>");
    expect(m.text).toContain("Samir: 2 talks, the next on Friday, January 8, 1:15 PM at Masjid An-Noor.");
    expect(m.text).toContain("https://cal.test/admin/speakers/s1");
    expect(m.text).toContain(`https://cal.test/register/${"a".repeat(64)}`);
    expect(m.html).toContain(`<a href="https://cal.test/register/${"b".repeat(64)}">`);
    expect(m.html).not.toContain("<b>");
  });
  it("counts a longer list", () => expect(mail([...missing, missing[0]])!.subject).toBe("No email saved for 3 speakers"));
  it("is not sent about nobody", () => expect(mail([])).toBeNull());
});
