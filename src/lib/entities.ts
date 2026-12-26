// Field definitions for the simple organizer forms (masjids, speakers, topics,
// series, recurring slots). Talks and Islamic dates have their own screens.
import { z } from "zod";
import { AFTER_MAGHRIB } from "./maghrib";

export type FieldType = "text" | "textarea" | "color" | "checkbox" | "select" | "number" | "time" | "date" | "tags" | "url" | "tel" | "email";
export type RefTable = "masjids" | "speakers" | "topics";

export type Field = {
  name: string;
  label: string;
  type: FieldType;
  required?: boolean;
  options?: { value: string; label: string }[];
  ref?: RefTable; // select whose options come from a table
  hint?: string;
  placeholder?: string;
  default?: string | number | boolean;
  wide?: boolean;
};

export type EntityKey = "masjids" | "speakers" | "topics" | "series" | "slots";

const WEEKDAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"].map((l, i) => ({ value: String(i), label: l }));
export const KIND_OPTIONS = [
  { value: "khutbah", label: "Khutbah" },
  { value: "halaqa", label: "Halaqa" },
  { value: "lecture", label: "Lecture" },
  { value: "class", label: "Class" },
  { value: "special", label: "Special event" },
];

const text = (max = 200) => z.string().trim().max(max).transform((v) => v || null);
const req = (max = 200) => z.string().trim().min(1, "Required").max(max);
const optUuid = z.string().transform((v) => v || null).pipe(z.guid().nullable());
const bool = z.union([z.literal("on"), z.literal("true"), z.literal(""), z.undefined()]).transform((v) => v === "on" || v === "true");
const date = z.string().transform((v) => v || null).pipe(z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable());

export const ENTITIES: Record<EntityKey, { table: string; singular: string; plural: string; titleField: string; order: string; fields: Field[]; schema: z.ZodType<Record<string, unknown>>; publicPath?: (id: string) => string }> = {
  masjids: {
    table: "masjids",
    singular: "Masjid",
    plural: "Masjids",
    titleField: "name",
    order: "name",
    publicPath: (id) => `/masjids/${id}`,
    fields: [
      { name: "name", label: "Name", type: "text", required: true, wide: true },
      { name: "address", label: "Street address", type: "text" },
      { name: "city", label: "City", type: "text" },
      { name: "contact_name", label: "Contact person", type: "text" },
      { name: "contact_phone", label: "Contact phone", type: "tel" },
      { name: "website", label: "Website", type: "url", placeholder: "https://" },
      { name: "maghrib_after_adhan", label: "Maghrib prayer, minutes after the adhan", type: "number", required: true, default: 10, hint: "The adhan is at sunset. Talks that follow Maghrib move with this." },
      { name: "color", label: "Calendar color", type: "color", default: "#0f766e" },
      { name: "notes", label: "Notes (shown publicly)", type: "textarea", wide: true },
      { name: "active", label: "Active", type: "checkbox", default: true, hint: "Inactive masjids are hidden from the public lists." },
    ],
    schema: z.object({
      name: req(),
      address: text(),
      city: text(100),
      contact_name: text(100),
      contact_phone: text(40),
      website: text(300),
      maghrib_after_adhan: z.coerce.number().int().min(0).max(60),
      color: z.string().regex(/^#[0-9a-fA-F]{6}$/, "Pick a color"),
      notes: text(2000),
      active: bool,
    }),
  },
  speakers: {
    table: "speakers",
    singular: "Speaker",
    plural: "Speakers",
    titleField: "full_name",
    order: "full_name",
    publicPath: (id) => `/speakers/${id}`,
    fields: [
      { name: "full_name", label: "Full name", type: "text", required: true },
      {
        name: "title",
        label: "Title",
        type: "select",
        options: ["Imam", "Shaykh", "Ustadh", "Ustadha", "Dr.", "Br.", "Sr."].map((t) => ({ value: t, label: t })),
      },
      { name: "languages", label: "Languages", type: "tags", placeholder: "English, Arabic", hint: "Separate with commas." },
      { name: "photo_url", label: "Photo URL", type: "url", placeholder: "https://" },
      { name: "phone", label: "Phone (admins only)", type: "tel" },
      { name: "email", label: "Email (admins only)", type: "email", hint: "The speaker signs in with this address to add their availability and choose topics. Changing it signs out the old address." },
      { name: "bio", label: "Short bio", type: "textarea", wide: true },
      { name: "active", label: "Active", type: "checkbox", default: true },
    ],
    schema: z.object({
      full_name: req(),
      title: text(40),
      languages: z.string().transform((v) => v.split(",").map((s) => s.trim()).filter(Boolean)),
      photo_url: text(500),
      phone: text(40),
      email: text(200),
      bio: text(3000),
      active: bool,
    }),
  },
  topics: {
    table: "topics",
    singular: "Topic",
    plural: "Topics",
    titleField: "title",
    order: "title",
    fields: [
      { name: "title", label: "Topic", type: "text", required: true, wide: true },
      {
        name: "category",
        label: "Category",
        type: "select",
        options: ["Tafsir", "Hadith", "Seerah", "Fiqh", "Aqeedah", "Tazkiyah", "Arabic", "Family", "Youth", "Community", "Other"].map((t) => ({ value: t, label: t })),
      },
      { name: "description", label: "Description", type: "textarea", wide: true },
    ],
    schema: z.object({ title: req(), category: text(60), description: text(2000) }),
  },
  series: {
    table: "series",
    singular: "Series",
    plural: "Series",
    titleField: "title",
    order: "title",
    publicPath: (id) => `/series/${id}`,
    fields: [
      { name: "title", label: "Series title", type: "text", required: true, wide: true },
      { name: "speaker_id", label: "Main speaker", type: "select", ref: "speakers" },
      { name: "masjid_id", label: "Main masjid", type: "select", ref: "masjids" },
      { name: "topic_id", label: "Topic", type: "select", ref: "topics" },
      { name: "description", label: "Description", type: "textarea", wide: true },
    ],
    schema: z.object({ title: req(), speaker_id: optUuid, masjid_id: optUuid, topic_id: optUuid, description: text(3000) }),
  },
  slots: {
    table: "recurring_slots",
    singular: "Weekly time",
    plural: "Weekly times",
    titleField: "label",
    order: "weekday",
    fields: [
      { name: "masjid_id", label: "Masjid", type: "select", ref: "masjids", required: true },
      { name: "label", label: "Name", type: "text", required: true, placeholder: "Jumu'ah", hint: "Use “1st Jumu’ah” / “2nd Jumu’ah” when a masjid has more than one." },
      { name: "kind", label: "Type", type: "select", options: KIND_OPTIONS, required: true, default: "khutbah" },
      { name: "weekday", label: "Day", type: "select", options: WEEKDAYS, required: true, default: "5" },
      { name: "start_time", label: "Start time", type: "time", required: true, default: "13:30", hint: "Changing the time also moves talks already assigned from today on." },
      { name: "after_maghrib", label: "Follows Maghrib", type: "select", placeholder: "No, use the start time", options: AFTER_MAGHRIB, hint: "Then the time changes with sunset each week, and the start time isn’t used." },
      { name: "duration_min", label: "Length (minutes)", type: "number", required: true, default: 30 },
      {
        name: "frequency",
        label: "Repeats",
        type: "select",
        required: true,
        default: "weekly",
        options: [
          { value: "weekly", label: "Every week" },
          { value: "biweekly", label: "Every other week" },
          { value: "monthly", label: "Once a month" },
        ],
      },
      {
        name: "week_of_month",
        label: "Which week (monthly only)",
        type: "select",
        options: [
          { value: "1", label: "1st" },
          { value: "2", label: "2nd" },
          { value: "3", label: "3rd" },
          { value: "4", label: "4th" },
          { value: "5", label: "Last" },
        ],
      },
      { name: "starts_on", label: "Starting", type: "date", required: true },
      { name: "ends_on", label: "Ending (optional)", type: "date", hint: "Set this to stop a slot, e.g. a winter-only time. Earlier talks stay." },
      { name: "active", label: "Active", type: "checkbox", default: true },
    ],
    schema: z
      .object({
        masjid_id: z.guid("Choose a masjid"),
        label: req(100),
        kind: z.enum(["khutbah", "halaqa", "lecture", "class", "special"]),
        weekday: z.coerce.number().int().min(0).max(6),
        start_time: z.string().regex(/^\d{2}:\d{2}/, "Enter a time"),
        after_maghrib: z.enum(["", ...AFTER_MAGHRIB.map((o) => o.value)]).transform((v) => (v ? Number(v) : null)),
        duration_min: z.coerce.number().int().min(5).max(720),
        frequency: z.enum(["weekly", "biweekly", "monthly"]),
        week_of_month: z.string().transform((v) => (v ? Number(v) : null)),
        starts_on: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Pick a date"),
        ends_on: date,
        active: bool,
      })
      .transform((v) => ({ ...v, week_of_month: v.frequency === "monthly" ? (v.week_of_month ?? 1) : null })),
  },
};

export function isEntityKey(v: string): v is EntityKey {
  return v in ENTITIES;
}
