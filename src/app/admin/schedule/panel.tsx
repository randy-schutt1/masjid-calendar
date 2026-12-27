import { Check } from "lucide-react";
import Link from "next/link";
import { CopyButton } from "@/components/copy-button";
import { kindLabel } from "@/components/kind-label";
import { buttonVariants } from "@/components/ui/button";
import { getSession } from "@/lib/auth";
import type { Availability } from "@/lib/availability";
import { rankCandidates } from "@/lib/candidates";
import type { Place as Spot } from "@/lib/maghrib";
import { getEvent, getEvents } from "@/lib/data";
import { directionsUrl } from "@/lib/directions";
import { siteOrigin } from "@/lib/notify/send";
import { slotMatches, slotStart, type RecurringSlot } from "@/lib/recurrence";
import { findProblems, needsSpeaker, personName, whoSpeaks } from "@/lib/schedule";
import { getSpeech } from "@/lib/speaking";
import { addDays, dateInZone, formatDate, formatTime, isIsoDate, timeInZone, todayInZone } from "@/lib/time";
import { cn } from "@/lib/utils";
import { BookList, CancelTalk, SaidYes, SwapList } from "./buttons";
import { PanelFrame } from "./panel-frame";

type Client = Awaited<ReturnType<typeof getSession>>["supabase"];
type Place = { id: string; name: string; address: string | null; city: string | null };
const day = (d: string) => formatDate(d, { weekday: "long", month: "long", day: "numeric" });
const short = (d: string) => formatDate(d, { weekday: "short", month: "short", day: "numeric" });
const link = "inline-flex min-h-11 items-center font-medium text-primary underline underline-offset-3";

function When({ date, from, to, masjid, maghrib }: { date: string; from: string; to: string; masjid: string; maghrib?: number | null }) {
  return <p className="mt-1 mb-4 text-muted-foreground">{day(date)}, {formatTime(from)} – {formatTime(to)}{maghrib != null && ` · ${maghrib ? "after Maghrib" : "Maghrib"}`}<br />{masjid}</p>;
}

/** Who could speak then: free times, dates away and other talks all counted. */
async function candidates(supabase: Client, at: { masjidId: string; startsAt: string; endsAt: string; talkId?: string; speakerId?: string | null }) {
  const date = dateInZone(new Date(at.startsAt));
  const [{ data: speakers }, { data: availability }, { data: away }, { data: chosen }, near] = await Promise.all([
    supabase.from("speakers").select("id, full_name, title").eq("active", true).order("full_name"),
    supabase.from("speaker_availability").select("*"),
    supabase.from("speaker_time_off").select("speaker_id, starts_on, ends_on").gte("ends_on", date).lte("starts_on", date),
    supabase.from("speaker_masjids").select("speaker_id, masjid_id"),
    getEvents({ from: addDays(date, -1), to: addDays(date, 1), includeDrafts: true }, supabase),
  ]);
  return rankCandidates({
    speakers: (speakers ?? []).filter((s) => s.id !== at.speakerId).map((s) => ({ id: s.id, name: personName(s) })),
    availability: (availability ?? []) as Availability[],
    away: away ?? [],
    chosen: chosen ?? [],
    busy: near
      .filter((e) => e.speaker_id && e.id !== at.talkId && new Date(e.starts_at) < new Date(at.endsAt) && new Date(e.ends_at) > new Date(at.startsAt))
      .map((e) => ({ speaker_id: e.speaker_id!, at: `${e.masjid?.name} at ${formatTime(e.starts_at)}` })),
    masjidId: at.masjidId,
    date,
    start: timeInZone(new Date(at.startsAt)),
    durationMin: Math.round((Date.parse(at.endsAt) - Date.parse(at.startsAt)) / 60_000),
  });
}

/** One talk or open date, with everything an organizer does to it. */
export async function Panel({ talkId, slotId, date, change, close, base }: { talkId?: string; slotId?: string; date?: string; change: boolean; close: string; base: string }) {
  const { supabase } = await getSession();
  if (talkId) return <TalkPanel supabase={supabase} id={talkId} change={change} close={close} base={base} />;
  if (slotId && isIsoDate(date)) return <OpenPanel supabase={supabase} slotId={slotId} date={date} close={close} base={base} />;
  return null;
}

const gone = (close: string, text: string) => <PanelFrame title="Not here any more" close={close}><p className="mt-2 text-muted-foreground">{text}</p></PanelFrame>;

async function OpenPanel({ supabase, slotId, date, close, base }: { supabase: Client; slotId: string; date: string; close: string; base: string }) {
  const [{ data }, { data: taken }, { data: settings }, { data: people }] = await Promise.all([
    supabase.from("recurring_slots").select("*, masjid:masjids(*, people:masjid_people(confirms))").eq("id", slotId).maybeSingle(),
    supabase.from("events").select("id").eq("slot_id", slotId).eq("slot_date", date).maybeSingle(),
    supabase.from("settings").select("tell_speakers, tell_leaders, tell_leaders_days").maybeSingle(),
    supabase.from("speaker_masjids").select("speaker_id, masjid_id"),
  ]);
  const slot = data as (RecurringSlot & { masjid: Place & Spot & { people: { confirms: boolean }[] } }) | null;
  if (taken) return gone(close, "That date already has a talk. Close this and open it from the list.");
  if (!slot || !slotMatches(slot, date)) return gone(close, "That weekly time was changed or removed.");
  const starts = slotStart(slot, date);
  const startsAt = starts.toISOString(), endsAt = new Date(starts.getTime() + slot.duration_min * 60_000).toISOString();
  const { free, notFree } = await candidates(supabase, { masjidId: slot.masjid_id, startsAt, endsAt });
  const willing = (people ?? []).filter((p) => p.masjid_id === slot.masjid_id).length;
  const map = directionsUrl(slot.masjid);
  return (
    <PanelFrame title={slot.label} close={close}>
      <When date={date} from={startsAt} to={endsAt} masjid={slot.masjid.name} maghrib={slot.after_maghrib} />
      <p className="mb-4 rounded-lg bg-open-slot px-3 py-2 text-sm text-open-slot-foreground">
        {willing === 0
          ? `No speaker yet, and nobody has chosen ${slot.masjid.name} to speak at, so nobody is told by email.`
          : `No speaker yet. ${settings?.tell_speakers ? `The app emails the ${willing === 1 ? "speaker" : `${willing} speakers`} who chose ${slot.masjid.name}, and the first to accept gets it.` : "Speakers can take it from their page."}`}
        {settings?.tell_leaders && slot.masjid.people.some((p) => p.confirms) && ` The masjid is told if it’s still open ${settings.tell_leaders_days} days before.`}
      </p>
      {date >= todayInZone() ? <BookList free={free} notFree={notFree} target={{ slot: slotId, date }} label={slot.label} base={base} /> : <p>That date has passed.</p>}
      <div className="mt-4 flex flex-wrap gap-x-5 border-t pt-2">
        <Link href={`/admin/talks/new?slot=${slotId}&date=${date}`} className={link}>Add with more details</Link>
        <Link href={`/admin/slots/${slotId}`} className={link}>Change this weekly time</Link>
        {map && <a href={map} rel="noreferrer" className={link}>Directions</a>}
      </div>
    </PanelFrame>
  );
}

async function TalkPanel({ supabase, id, change, close, base }: { supabase: Client; id: string; change: boolean; close: string; base: string }) {
  const e = await getEvent(id, supabase);
  if (!e) return gone(close, "That talk was deleted.");
  const date = dateInZone(new Date(e.starts_at));
  const today = todayInZone();
  const live = e.status !== "cancelled";
  const ahead = date >= today;
  const picking = live && ahead && (needsSpeaker(e) || change);
  const [around, { data: request }, { data: place }, speech, people, later] = await Promise.all([
    getEvents({ from: addDays(date, -14), to: addDays(date, 14), includeDrafts: true }, supabase),
    supabase.from("booking_requests").select("last_asked_at, reminders").eq("event_id", id).is("answer", null).maybeSingle(),
    supabase.from("masjids").select("contact_name, contact_phone, people:masjid_people(name, confirms)").eq("id", e.masjid_id).maybeSingle(),
    e.speech_id ? getSpeech(supabase, e.speech_id) : null,
    picking ? candidates(supabase, { masjidId: e.masjid_id, startsAt: e.starts_at, endsAt: e.ends_at, talkId: id, speakerId: e.speaker_id }) : null,
    change && e.speaker_id ? getEvents({ from: today, to: addDays(today, 56) }, supabase) : [],
  ]);
  const at = place as unknown as { contact_name: string | null; contact_phone: string | null; people: { name: string; confirms: boolean }[] } | null;
  const who = whoSpeaks(e);
  const map = directionsUrl(e.masjid);
  const confirmers = (at?.people ?? []).filter((p) => p.confirms).map((p) => p.name);
  const contact = confirmers.join(" or ") || e.masjid?.name || "the masjid";
  const done = e.status === "confirmed";
  const asked = request?.last_asked_at
    ? `${request.reminders ? "Last reminded" : "Asked"} ${short(dateInZone(new Date(request.last_asked_at)))}`
    : "Not asked by email yet: nobody there is set to confirm";
  const problems = live ? (findProblems(around).get(id) ?? []) : [];
  const step = (ok: boolean, text: React.ReactNode) => (
    <li className="flex gap-3">
      <span aria-hidden="true" className={cn("mt-0.5 flex size-5 shrink-0 items-center justify-center rounded-full border", ok && "border-primary bg-primary text-primary-foreground")}>{ok && <Check className="size-3.5" />}</span>
      <span className={cn(!ok && "text-muted-foreground")}>{text}</span>
    </li>
  );

  return (
    <PanelFrame title={e.title} close={close}>
      <When date={date} from={e.starts_at} to={e.ends_at} masjid={e.masjid?.name ?? ""} maghrib={e.after_maghrib} />
      {problems.map((p) => <p key={p} className="mb-3 rounded-lg bg-gold-soft px-3 py-2 text-sm text-accent-foreground">{p}.</p>)}
      {!live && <p className="mb-3 rounded-lg bg-muted px-3 py-2 text-sm">Cancelled.</p>}

      {picking && people ? (
        <div className="space-y-4">
          {needsSpeaker(e) ? (
            <p className="rounded-lg bg-open-slot px-3 py-2 text-sm text-open-slot-foreground">{done ? "The masjid already said yes to this date. It only needs a speaker." : e.status === "draft" ? "Only admins see this draft. It has no speaker yet." : "No speaker yet."}</p>
          ) : (
            <p>Now: <strong>{who}</strong>. <Link href={`${base}talk=${id}`} scroll={false} className="text-primary underline underline-offset-3">Keep them</Link></p>
          )}
          <BookList free={people.free} notFree={people.notFree} target={{ talk: id }} label={e.title} base={base} />
          <SwapList
            talk={id}
            base={base}
            others={later.filter((o) => o.speaker_id && o.speaker_id !== e.speaker_id).slice(0, 6).map((o) => ({ id: o.id, who: whoSpeaks(o)!, at: `${short(dateInZone(new Date(o.starts_at)))}, ${o.masjid?.name}` }))}
          />
        </div>
      ) : (
        <div className="space-y-4">
          <p className="text-lg font-semibold">{e.speaker ? <Link href={`/admin/speakers/${e.speaker.id}`} className="hover:underline">{who}</Link> : (who ?? "No speaker")}{!e.speaker && who && <span className="block text-sm font-normal text-muted-foreground">Booked by the masjid</span>}</p>
          {live && e.status !== "draft" && ahead && (
            <ol className="space-y-2 text-sm">
              {step(true, "Booked, and the date is held")}
              {step(done, done ? "The masjid said yes" : <>Waiting for {contact} to confirm<span className="block text-xs">{[asked, confirmers.length ? null : [at?.contact_name, at?.contact_phone].filter(Boolean).join(", ")].filter(Boolean).join(" · ")}</span></>)}
              {step(done, done ? "On everyone’s calendar, with reminders" : "Then it goes on everyone’s calendar")}
              {e.speaker && done && step(!!e.speaker_confirmed_at, e.speaker_confirmed_at ? "The speaker said they’ll be there" : "The speaker hasn’t said they’ll be there yet")}
            </ol>
          )}
          {e.status === "draft" && <p className="text-sm text-muted-foreground">A draft. Only admins see it, and nobody has been asked. Choose “Ask the masjid” under Edit details when it’s ready.</p>}
          {live && ahead && (
            <div className="flex flex-wrap gap-2">
              {e.status === "held" && <SaidYes id={id} />}
              {e.status === "held" && (confirmers.length ? <CopyButton text={siteOrigin()} label="Copy the app link" className="h-11 px-4 text-sm" /> : <Link href={`/admin/masjids/${e.masjid_id}`} className={buttonVariants({ variant: "outline", className: "h-11 px-4" })}>Add who confirms there</Link>)}
              <Link href={`${base}talk=${id}&change=1`} scroll={false} className={buttonVariants({ variant: "outline", className: "h-11 px-4" })}>Change or swap the speaker</Link>
            </div>
          )}
        </div>
      )}

      {e.speaker && !picking && (
        <dl className="mt-5 space-y-1 border-t pt-4 text-sm">
          <div className="flex gap-2"><dt className="text-muted-foreground">Topic:</dt><dd>{e.topic?.title ?? "Not chosen yet. The speaker picks it on their page"}</dd></div>
          <div className="flex gap-2"><dt className="text-muted-foreground">Speech:</dt><dd>{speech ? <a href={`/speeches/${speech.id}/file`} className="text-primary underline underline-offset-3">{speech.title}</a> : "None yet"}</dd></div>
        </dl>
      )}
      <p className="mt-4 text-sm text-muted-foreground">{[kindLabel(e.kind), e.series && `Part of ${e.series.title}`, e.language].filter(Boolean).join(" · ")}</p>
      {e.notes && <p className="mt-2 text-sm whitespace-pre-line">{e.notes}</p>}
      <div className="mt-4 flex flex-wrap gap-x-5 border-t pt-2">
        <Link href={`/admin/talks/${id}`} className={link}>Edit details</Link>
        {done && <a href={`/talks/${id}/event.ics`} className={link}>Add to calendar</a>}
        {map && <a href={map} rel="noreferrer" className={link}>Directions</a>}
        {/* Keyed, so a cancelled talk gets fresh buttons. */}
        <CancelTalk key={e.status} id={id} cancelled={!live} told={e.status !== "draft"} />
      </div>
    </PanelFrame>
  );
}
