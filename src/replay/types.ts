export const REPLAY_PROTOCOL = 3;
export const REPLAY_SCHEMA = "devver-dom-replay/v1";
export const REPLAY_ENGINE = "2.4.0";
export const REPLAY_MAX_DURATION = 60_000;
export const REPLAY_MAX_BYTES = 10 * 1024 * 1024;
export const REPLAY_MAX_COMPRESSED_BYTES = 5 * 1024 * 1024;
export const REPLAY_MAX_EVENTS = 20_000;

export type ReplayPrivacyMode = "strict-v1" | "visible-text-v1" | "unmasked-v1";

export interface ReplayRecordingOptions {
  /** Applies to page text, input values and private-region exclusion for this recording. */
  maskTexts: boolean;
}

export interface ReplayConfig {
  enabled: boolean;
  recorderUrl?: string;
  playerUrl?: string;
  /** May reduce the prototype's 60 second limit. */
  maxDurationMs?: number;
  /** May reduce the prototype's 10 MiB serialized limit. */
  maxBytes?: number;
  /** Additional regions to exclude when masking is chosen; ignored in unmasked mode. */
  blockSelector?: string;
}

export interface ReplayDraft {
  schema: typeof REPLAY_SCHEMA;
  engine: typeof REPLAY_ENGINE;
  privacy: ReplayPrivacyMode;
  blob: Blob;
  durationMs: number;
  eventCount: number;
  uncompressedBytes: number;
  reason: "manual" | "duration" | "size" | "hidden";
}

export interface ReplayEvent {
  type: number;
  timestamp: number;
  data: Record<string, unknown>;
}

export interface ReplayDocument {
  schema: typeof REPLAY_SCHEMA;
  engine: typeof REPLAY_ENGINE;
  privacy: ReplayPrivacyMode;
  durationMs: number;
  events: ReplayEvent[];
}

export interface RecorderSession {
  stop(reason?: ReplayDraft["reason"]): Promise<ReplayDraft>;
  discard(): void;
}

export interface RecorderModule {
  protocol: typeof REPLAY_PROTOCOL;
  engine: typeof REPLAY_ENGINE;
  start(options: {
    host: HTMLElement;
    signal: AbortSignal;
    maskTexts: boolean;
    maxDurationMs: number;
    maxBytes: number;
    blockSelector?: string;
    onStop: (draft: ReplayDraft) => void;
    onError: (error: Error) => void;
  }): RecorderSession;
}

declare global {
  var __DEVVER_DOM_RECORDER__: RecorderModule | undefined;
}
