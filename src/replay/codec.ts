import { REPLAY_ENGINE, REPLAY_MAX_BYTES, REPLAY_MAX_COMPRESSED_BYTES, REPLAY_MAX_DURATION, REPLAY_MAX_EVENTS, REPLAY_SCHEMA, type ReplayDocument } from "./types";

/** Enforce the decoded limit while streaming, before building a JSON string. */
export async function readBounded(stream: ReadableStream<Uint8Array>, limit: number): Promise<Uint8Array> {
  const reader = stream.getReader();
  const chunks: Uint8Array[] = [];
  let length = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      length += value.byteLength;
      if (length > limit) throw new Error("L’enregistrement dépasse la limite autorisée.");
      chunks.push(value);
    }
  } catch (error) {
    await reader.cancel().catch(() => {});
    throw error;
  } finally { reader.releaseLock(); }
  const bytes = new Uint8Array(length);
  let offset = 0;
  for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.byteLength; }
  return bytes;
}

export async function decodeReplay(blob: Blob): Promise<ReplayDocument> {
  if (!(blob instanceof Blob) || blob.type !== "application/gzip" || blob.size > REPLAY_MAX_COMPRESSED_BYTES) throw new Error("Format de replay non pris en charge.");
  const bytes = await readBounded(blob.stream().pipeThrough(new DecompressionStream("gzip")), REPLAY_MAX_BYTES);
  const value = JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(bytes)) as ReplayDocument;
  if (!value || value.schema !== REPLAY_SCHEMA || value.engine !== REPLAY_ENGINE || !["strict-v1", "visible-text-v1", "unmasked-v1"].includes(value.privacy) || !Number.isFinite(value.durationMs) || value.durationMs < 0 || value.durationMs > REPLAY_MAX_DURATION || !Array.isArray(value.events) || value.events.length < 2 || value.events.length > REPLAY_MAX_EVENTS) throw new Error("Ce replay est incompatible ou incomplet.");
  let previous = -Infinity;
  let fullSnapshot = false;
  for (const event of value.events) {
    if (!event || !Number.isInteger(event.type) || !Number.isFinite(event.timestamp) || event.timestamp < previous || !event.data || typeof event.data !== "object") throw new Error("Événements de replay invalides.");
    if (event.type === 2) fullSnapshot = true;
    previous = event.timestamp;
  }
  if (!fullSnapshot || value.events.at(-1)!.timestamp - value.events[0].timestamp > REPLAY_MAX_DURATION + 1000) throw new Error("Séquence de replay invalide.");
  return value;
}
