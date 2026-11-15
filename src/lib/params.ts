export type SearchParams = Promise<Record<string, string | string[] | undefined>>;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function one(value: string | string[] | undefined): string | undefined {
  const v = Array.isArray(value) ? value[0] : value;
  return v || undefined;
}

/** A uuid filter value, or undefined (so a bad link can't break the query). */
export function uuidParam(value: string | string[] | undefined): string | undefined {
  const v = one(value);
  return v && UUID.test(v) ? v : undefined;
}

export function isUuid(v: string) {
  return UUID.test(v);
}
