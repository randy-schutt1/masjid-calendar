import { describe, expect, it } from "vitest";
import { everyone } from "./people";

const masjid = { id: "m1", name: "Masjid An-Noor" };

describe("everyone who can sign in", () => {
  it("lists one person once, with all they are", () => {
    const list = everyone({
      organizers: [{ email: "a@x.test", role: "admin", display_name: null }],
      invites: [{ email: "a@x.test", role: "organizer" }],
      speakers: [{ id: "s1", full_name: "Abdullah", title: "Imam", email: " A@x.test ", user_id: null }],
      people: [{ name: "Br. A", email: "a@x.test", confirms: true, signed_in_at: null, masjid }],
    });
    expect(list).toEqual([{ email: "a@x.test", name: "Imam Abdullah", signedIn: true, organizer: "admin", speaker: { id: "s1" }, isNew: false, masjids: [{ ...masjid, confirms: true }] }]);
  });
  it("shows who hasn't signed in, and leaves out speakers without an email", () => {
    const list = everyone({
      organizers: [],
      invites: [{ email: "new@x.test", role: "organizer" }],
      speakers: [{ id: "s1", full_name: "No Mail", title: null, email: null, user_id: null }],
      people: [{ name: "Br. B", email: "b@x.test", confirms: false, signed_in_at: "2026-12-26T00:00:00Z", masjid }],
    });
    expect(list.map((p) => [p.email, p.signedIn])).toEqual([["b@x.test", true], ["new@x.test", false]]);
  });
});
