import { KIND_OPTIONS } from "@/lib/entities";

export function kindLabel(kind: string) {
  return KIND_OPTIONS.find((k) => k.value === kind)?.label ?? kind;
}
