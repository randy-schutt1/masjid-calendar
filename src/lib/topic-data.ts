import "server-only";
import { getEvents, type TalkEvent } from "./data";
import type { TopicTalk } from "./topics";
import { dateInZone, type IsoDate } from "./time";

type Client = Parameters<typeof getEvents>[1];

/** What a callout says about the other talk. */
export type RepeatNote = {
  id: string;
  title: string;
  date: IsoDate;
  starts_at: string;
  masjid: string | null;
  speaker: string | null;
  topic: string | null;
  match?: "same" | "similar";
  daysApart?: number;
};

export type NotedTalk = TopicTalk & { note: RepeatNote; event: TalkEvent };

export function toTopicTalk(e: TalkEvent): NotedTalk {
  const date = dateInZone(new Date(e.starts_at));
  return {
    id: e.id,
    date,
    masjid_id: e.masjid_id,
    speaker_id: e.speaker_id,
    topic_id: e.topic_id,
    topic_title: e.topic?.title ?? null,
    status: e.status,
    event: e,
    note: {
      id: e.id,
      title: e.title,
      date,
      starts_at: e.starts_at,
      masjid: e.masjid?.name ?? null,
      speaker: e.speaker ? [e.speaker.title, e.speaker.full_name].filter(Boolean).join(" ") : (e.outside_speaker ?? null),
      topic: e.topic?.title ?? null,
    },
  };
}

export async function loadTopicTalks(client: Client, from: IsoDate, to: IsoDate, { includeDrafts = false } = {}): Promise<NotedTalk[]> {
  const events = await getEvents({ from, to, includeDrafts }, client);
  return events.map(toTopicTalk);
}
