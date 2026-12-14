import type { ReplayDraft } from "./types";

export function replaySummary(draft: ReplayDraft): string {
  const mode = draft.privacy === "unmasked-v1" ? "textes et saisies non masqués" : draft.privacy === "strict-v1" ? "textes et saisies masqués" : "textes visibles · saisies masquées (ancien format)";
  return `${Math.max(1, Math.ceil(draft.durationMs / 1000))} s · ${mode}`;
}
