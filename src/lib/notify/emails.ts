// The words of each booking email. Pure, so tests can read them.
import { buildInvitation } from "../ical";
import { dateInZone, formatDate, formatTime } from "../time";

export type Mail = {
  id: string;
  kind: string;
  /** contact: confirms for the masjid. person: only hears its news. Both sign in to their masjid's own page. */
  audience: "contact" | "person" | "organizer" | "speaker";
  to_email: string;
  payload: {
    title: string;
    starts_at: string;
    ends_at: string;
    event_id: string;
    masjid: string | null;
    speaker: string | null;
    was?: string;
    taken_by?: string;
    contact?: string;
    /** What someone wrote with it: the speaker's note on a request, or the answer to it. */
    note?: string | null;
    /** Who invited them, or the address someone new signed in with. */
    by?: string | null;
    reason?: string | null;
    /** Mail about several open dates; starts_at is then the first. */
    dates?: { starts_at: string; ends_at: string; label: string; masjid: string }[];
    /** Speakers with talks coming up and no email. token opens their /register page. */
    missing?: { speaker_id: string; speaker: string; token: string; talks: number; starts_at: string; masjid: string | null }[];
  };
  /** A calendar invitation to attach, describing the talk as it stood then. */
  invite?: { method: "REQUEST" | "CANCEL"; sequence: number; talk: Mail["payload"] & { location?: string } } | null;
};

const day = (iso: string) => formatDate(dateInZone(new Date(iso)), { weekday: "long", month: "long", day: "numeric" });
const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

type Link = { label: string; url: string };

export function renderEmail(mail: Mail, origin: string, siteName: string): { subject: string; text: string; html: string } | null {
  const p = mail.payload;
  if (mail.kind === "app_link" || mail.kind === "speaker_invited" || mail.kind === "joined") return renderInvited(mail, origin, siteName);
  const when = `${day(p.starts_at)}, ${formatTime(p.starts_at)} to ${formatTime(p.ends_at)}`;
  const date = formatDate(dateInZone(new Date(p.starts_at)), { weekday: "short", month: "short", day: "numeric" });
  const who = p.speaker ?? "A speaker to be announced";
  const masjid = p.masjid ?? "the masjid";
  const talk = { label: "See the talk", url: `${origin}/talks/${p.event_id}` };
  const schedule = { label: "Open the schedule", url: `${origin}/admin` };
  const theirMasjid = { label: "See your dates", url: `${origin}/my-masjid` };
  const signIn = `Sign in with this address, ${mail.to_email}. There’s no password.`;
  const organizer = mail.audience === "organizer";
  const mine = { label: "Open your page", url: `${origin}/me` };
  const dates = p.dates ?? [];
  // The first dozen; the page has the rest.
  const list = (withMasjid: boolean) => [
    ...dates.slice(0, 12).map((d) => `${day(d.starts_at)}, ${formatTime(d.starts_at)} to ${formatTime(d.ends_at)}: ${d.label}${withMasjid ? ` at ${d.masjid}` : ""}`),
    ...(dates.length > 12 ? [`And ${dates.length - 12} more.`] : []),
  ];

  let subject: string, lines: (string | Link)[], link: Link | null;
  switch (mail.kind) {
    case "ask":
    case "remind":
      subject = `${mail.kind === "remind" ? "Reminder: is" : "Is"} ${date} free at ${masjid}?`;
      lines = [
        `${who} would like to speak at ${masjid} on ${when} (${p.title}).`,
        ...(p.was ? [`This was planned for ${day(p.was)} and has been moved.`] : []),
        "Please confirm the date, or tell us if you already have someone.",
        signIn,
      ];
      link = { ...theirMasjid, label: "Answer" };
      break;
    case "withdrawn":
      subject = `No longer needed: ${date} at ${masjid}`;
      lines = [`${who} is no longer booked at ${masjid} on ${when} (${p.title}). The date is open again.`];
      link = theirMasjid;
      break;
    case "speaker_changed":
      subject = `New speaker for ${date} at ${masjid}`;
      lines = [`The speaker at ${masjid} on ${when} (${p.title}) is now: ${p.speaker ?? "to be announced"}.`];
      link = theirMasjid;
      break;
    case "asked":
      subject = `On hold: ${p.speaker ?? p.title}, ${date} at ${masjid}`;
      lines = [`${who} is down for ${masjid} on ${when} (${p.title}). It is on hold until the masjid confirms.`];
      link = organizer ? schedule : talk;
      break;
    case "booked":
      subject = `Booked: ${p.speaker ?? p.title}, ${date} at ${masjid}`;
      lines = [`${who} is booked at ${masjid} on ${when} (${p.title}).`];
      link = talk;
      break;
    case "confirmed":
      subject = `Confirmed: ${p.speaker ?? p.title}, ${date} at ${masjid}`;
      lines = [`The date is confirmed: ${who} at ${masjid} on ${when} (${p.title}).`];
      link = talk;
      break;
    case "taken":
      subject = `Not available: ${date} at ${masjid}`;
      lines = [`${masjid} already has ${p.taken_by} on ${when}, so ${p.speaker ?? "our speaker"} is not booked for that date.`];
      link = organizer ? schedule : { label: "Open the calendar", url: `${origin}/calendar` };
      break;
    case "masjid_booked":
      subject = `${masjid} filled ${date}`;
      lines = [`${masjid} booked ${p.speaker} themselves for ${when}. The date is now closed in the calendar.`];
      link = talk;
      break;
    case "no_answer":
      subject = `Please call: no answer from ${masjid} about ${date}`;
      lines = [
        `${masjid} hasn’t confirmed ${who} for ${when} (${p.title}).`,
        p.contact ? `Their contact: ${p.contact}.` : "They have no contact person or phone number saved.",
      ];
      link = schedule;
      break;
    case "invite":
      subject = `On your calendar: ${p.speaker ?? p.title}, ${date} at ${masjid}`;
      lines = [`${who} is confirmed at ${masjid} on ${when} (${p.title}).`];
      link = talk;
      break;
    case "invite_changed":
      subject = `Changed: ${p.speaker ?? p.title}, ${date} at ${masjid}`;
      lines = [`This talk has changed. It is now ${who} at ${masjid} on ${when} (${p.title}).`];
      link = talk;
      break;
    case "uninvite":
      subject = `Off your calendar: ${date} at ${masjid}`;
      lines = [`${who} at ${masjid} on ${when} (${p.title}) is no longer confirmed for you, so it comes off your calendar. If it gets a new date, you’ll hear once that is confirmed.`];
      link = null;
      break;
    case "tomorrow":
    case "soon":
      subject = `${mail.kind === "soon" ? "In an hour" : "Tomorrow"}: ${p.speaker ?? p.title} at ${masjid}, ${formatTime(p.starts_at)}`;
      lines = [`A reminder: ${who} is at ${masjid} on ${when} (${p.title}).`];
      link = talk;
      break;
    case "open_dates":
      if (!dates.length) return null;
      subject = dates.length === 1 ? `Speaker needed: ${date} at ${dates[0].masjid}` : `Speakers needed: ${dates.length} dates at your masjids`;
      lines = [dates.length === 1 ? "One of your masjids needs a speaker:" : "Your masjids need speakers:", ...list(true), "The first speaker to accept gets the date."];
      link = { label: dates.length === 1 ? "Take this date" : "See the dates", url: mine.url };
      break;
    case "open_week":
      if (!dates.length) return null;
      subject = `${masjid} has no speaker yet for ${dates.length === 1 ? date : `${dates.length} dates`}`;
      lines = ["We’re still looking for a speaker for:", ...list(false), "Already have someone? Tell us, and we’ll stop looking.", signIn];
      link = { label: "We have someone", url: theirMasjid.url };
      break;
    case "gave_back":
      subject = `Can’t make it: ${who}, ${date} at ${masjid}`;
      lines = [`${who} can’t speak at ${masjid} on ${when} (${p.title}).`, ...(p.reason ? [`Their reason: ${p.reason}`] : []), "The date is open again."];
      link = schedule;
      break;
    case "date_request":
      subject = `${who} asks to speak on ${date} at ${masjid}`;
      lines = [`${who} would like to speak at ${masjid} on ${when} (${p.title}).`, ...(p.note ? [`Their note: ${p.note}`] : []), "Approve it, suggest another date, or say no."];
      link = { ...schedule, label: "Answer" };
      break;
    case "request_countered":
      subject = `Another date suggested: ${date} at ${masjid}`;
      lines = [`You asked to speak on ${day(p.was ?? p.starts_at)}. The admins suggest ${masjid} on ${when} instead.`, ...(p.reason ? [`Their note: ${p.reason}`] : [])];
      link = { ...mine, label: "Accept or decline" };
      break;
    case "request_declined":
      subject = `Not possible: ${date} at ${masjid}`;
      lines = [`You asked to speak at ${masjid} on ${when}. The admins can’t make that date work.`, ...(p.reason ? [`Their note: ${p.reason}`] : [])];
      link = mine;
      break;
    case "suggestion_declined":
      subject = `${who} can’t do ${date} at ${masjid}`;
      lines = [`${who} said no to the date you suggested: ${masjid} on ${when}.`];
      link = schedule;
      break;
    case "missing_email": {
      const missing = p.missing ?? [];
      if (!missing.length) return null;
      subject = `No email saved for ${missing.length > 2 ? `${missing.length} speakers` : missing.map((m) => m.speaker).join(" and ")}`;
      lines = [
        "Without an email, a speaker gets no calendar invitations or reminders. Add it if you have it, or send them their own link to register.",
        ...missing.flatMap((m) => [
          `${m.speaker}: ${m.talks === 1 ? "1 talk" : `${m.talks} talks, the next`} on ${day(m.starts_at)}, ${formatTime(m.starts_at)}${m.masjid ? ` at ${m.masjid}` : ""}.`,
          { label: `Add ${m.speaker}’s email`, url: `${origin}/admin/speakers/${m.speaker_id}` },
          { label: `Link to send to ${m.speaker}`, url: `${origin}/register/${m.token}` },
        ]),
        "Send each link only to that speaker. You’ll hear again in a week if an email is still missing.",
      ];
      link = null;
      break;
    }
    default:
      return null;
  }

  if (mail.invite?.method === "REQUEST") lines.push("The attached invitation puts it on your calendar. You don’t need to answer it.");

  // A masjid's people can open only their own page.
  if (link && (mail.audience === "person" || mail.audience === "contact") && !link.url.startsWith(theirMasjid.url)) link = theirMasjid;

  return { subject: subject.replace(/[\r\n]+/g, " "), ...body(lines, link, siteName) };
}

/** The app link itself, and the news that a masjid invited a speaker. These are not about a talk. */
function renderInvited(mail: Mail, origin: string, siteName: string) {
  const p = mail.payload;
  const oneLine = (s: string) => s.replace(/[\r\n]+/g, " ");
  if (mail.kind === "speaker_invited") {
    const lines = [`${p.by} at ${p.masjid} invited ${p.speaker} to the calendar as a speaker. If that’s not right, open their page and untick Active.`];
    return { subject: oneLine(`${p.masjid} invited a speaker: ${p.speaker}`), ...body(lines, { label: "Open the speakers", url: `${origin}/admin/speakers` }, siteName) };
  }
  if (mail.kind === "joined") {
    const lines = [
      `${p.speaker} signed in with ${p.by} and can now use the calendar as a speaker.`,
      "If they’re already on the calendar under another name, join the two so they see their talks. You can also make them a masjid leader or an admin, or take their access away.",
    ];
    return { subject: oneLine(`New on the calendar: ${p.speaker}`), ...body(lines, { label: "See who’s new", url: `${origin}/admin/people` }, siteName) };
  }
  const what = {
    organizer: "You can run the schedule: book speakers, and see which dates still need one.",
    speaker: "You can see your talks, choose the masjids you’ll speak at, take dates that need a speaker, and add your topics and speeches.",
    person: `You can see who is speaking at ${p.masjid}, and which dates still need a speaker.`,
    contact: "",
  }[mail.audience];
  const lines = [
    p.by ? `${p.by} invited you to ${siteName}, the shared schedule of talks at our masjids.` : `You’ve been added to ${siteName}, the shared schedule of talks at our masjids.`,
    what,
    `Sign in with this address, ${mail.to_email}. There’s no password: use Continue with Google, or have a sign-in link emailed to you.`,
  ].filter(Boolean);
  return { subject: oneLine(`Your link to ${siteName}`), ...body(lines, { label: "Open the calendar", url: origin }, siteName) };
}

function body(lines: (string | Link)[], link: Link | null, siteName: string) {
  const text = [...lines.map((l) => (typeof l === "string" ? l : `${l.label}: ${l.url}`)), ...(link ? [`${link.label}: ${link.url}`] : []), siteName].join("\n\n");
  const html = [
    '<div style="font-family:system-ui,sans-serif;font-size:16px;line-height:1.5;max-width:34rem">',
    ...lines.map((l) => (typeof l === "string" ? `<p>${esc(l)}</p>` : `<p>${esc(l.label)}:<br><a href="${esc(l.url)}">${esc(l.url)}</a></p>`)),
    link
      ? `<p><a href="${esc(link.url)}" style="display:inline-block;padding:12px 20px;border-radius:8px;background:#1f5f55;color:#ffffff;text-decoration:none">${esc(link.label)}</a></p>`
      : "",
    `<p style="color:#666666;font-size:13px">${esc(siteName)}</p></div>`,
  ].join("");
  return { text, html };
}

/** The invitation file for a mail that carries one. `from` is EMAIL_FROM: calendars trust an organizer who is also the sender. */
export function renderInvite(mail: Mail, origin: string, siteName: string, from: string): string | null {
  if (!mail.invite) return null;
  const { method, sequence, talk } = mail.invite;
  return buildInvitation(
    {
      uid: `${talk.event_id}@${new URL(origin).host}`,
      start: new Date(talk.starts_at),
      end: new Date(talk.ends_at),
      summary: talk.speaker ? `${talk.title} — ${talk.speaker}` : talk.title,
      ...(talk.location && { location: talk.location }),
      // A masjid's people can't open a talk's page, only their own.
      ...(mail.audience !== "person" && mail.audience !== "contact" && { description: `${origin}/talks/${talk.event_id}` }),
    },
    { method, sequence, guest: mail.to_email, organizer: { name: siteName, email: from.match(/<([^<>]+)>/)?.[1] ?? from.trim() } },
  );
}
