// Everyone who can sign in, once each, with everything they are here.

export type Access = {
  email: string;
  name: string;
  signedIn: boolean;
  organizer: "organizer" | "admin" | null;
  speaker: { id: string } | null;
  /** Let themselves in, and no organizer has looked yet. */
  isNew: boolean;
  masjids: { id: string; name: string; confirms: boolean }[];
};

export type AccessRows = {
  organizers: { email: string; role: "organizer" | "admin"; display_name: string | null }[];
  invites: { email: string; role: "organizer" | "admin" }[];
  /** Active speakers; one without an email can't sign in and is left out. */
  speakers: { id: string; full_name: string; title: string | null; email: string | null; user_id: string | null; joined_at?: string | null }[];
  people: { name: string; email: string; confirms: boolean; signed_in_at?: string | null; masjid: { id: string; name: string } | null }[];
};

export function everyone({ organizers, invites, speakers, people }: AccessRows): Access[] {
  const all = new Map<string, Access>();
  const at = (address: string) => {
    const email = address.trim().toLowerCase();
    const found = all.get(email) ?? { email, name: "", signedIn: false, organizer: null, speaker: null, isNew: false, masjids: [] };
    all.set(email, found);
    return found;
  };
  for (const s of speakers) {
    if (!s.email?.trim()) continue;
    const p = at(s.email);
    p.name ||= [s.title, s.full_name].filter(Boolean).join(" ");
    p.speaker ??= { id: s.id };
    p.signedIn ||= !!s.user_id;
    p.isNew ||= !!s.joined_at;
  }
  for (const m of people) {
    const p = at(m.email);
    p.name ||= m.name;
    if (m.masjid) p.masjids.push({ ...m.masjid, confirms: m.confirms });
    p.signedIn ||= !!m.signed_in_at;
  }
  for (const i of invites) at(i.email).organizer = i.role;
  for (const o of organizers) {
    const p = at(o.email);
    p.name ||= o.display_name ?? "";
    p.organizer = o.role;
    p.signedIn = true;
  }
  return [...all.values()].sort((a, b) => (a.name || a.email).localeCompare(b.name || b.email));
}
