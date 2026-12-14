import { REPLAY_ENGINE, REPLAY_MAX_BYTES, REPLAY_MAX_COMPRESSED_BYTES, REPLAY_MAX_DURATION, REPLAY_MAX_EVENTS, REPLAY_SCHEMA, type ReplayDraft } from "./types";

interface StoredReplay {
  key: [string, string];
  replay: ReplayDraft;
}

/** Invalid stored metadata must not prevent deletion by the existing record key. */
export class InvalidReplayError extends Error {
  constructor() { super("Ce replay enregistré ne peut pas être ouvert."); }
}

/** Local attachment sidecar. Replay bytes never enter the comment JSON request. */
export class ReplayStore {
  private connection: Promise<IDBDatabase> | undefined;

  private open(): Promise<IDBDatabase> {
    if (!this.connection) {
      this.connection = new Promise((resolve, reject) => {
        const request = indexedDB.open("devver-overlay-replays", 1);
        let failed = false;
        const fail = (): void => { failed = true; reject(new Error("Le stockage local des replays est indisponible.")); };
        request.onupgradeneeded = () => request.result.createObjectStore("replays", {keyPath: "key"});
        request.onerror = request.onblocked = fail;
        request.onsuccess = () => {
          if (failed) { request.result.close(); return; }
          request.result.onversionchange = () => { request.result.close(); this.connection = undefined; };
          resolve(request.result);
        };
      });
      void this.connection.catch(() => { this.connection = undefined; });
    }
    return this.connection;
  }

  private async transaction<T>(mode: IDBTransactionMode, action: (store: IDBObjectStore) => IDBRequest<T>): Promise<T> {
    const database = await this.open();
    return new Promise((resolve, reject) => {
      const transaction = database.transaction("replays", mode);
      const request = action(transaction.objectStore("replays"));
      transaction.oncomplete = () => resolve(request.result);
      transaction.onerror = transaction.onabort = () => reject(new Error("Le replay n’a pas pu être enregistré localement. Réessayez."));
    });
  }

  public async get(scope: string, commentId: string): Promise<ReplayDraft | undefined> {
    const record = await this.transaction<StoredReplay | undefined>("readonly", store => store.get([scope, commentId]));
    if (record) this.validate(record.replay);
    return record?.replay;
  }

  public async put(scope: string, commentId: string, replay: ReplayDraft): Promise<void> {
    this.validate(replay);
    await this.transaction("readwrite", store => store.put({key: [scope, commentId], replay} satisfies StoredReplay));
  }

  public async delete(scope: string, commentId: string): Promise<void> {
    await this.transaction("readwrite", store => store.delete([scope, commentId]));
  }

  private validate(replay: ReplayDraft): void {
    if (!replay || replay.schema !== REPLAY_SCHEMA || replay.engine !== REPLAY_ENGINE ||
      !["strict-v1", "visible-text-v1", "unmasked-v1"].includes(replay.privacy) ||
      !Number.isFinite(replay.durationMs) || replay.durationMs < 0 || replay.durationMs > REPLAY_MAX_DURATION ||
      !Number.isInteger(replay.eventCount) || replay.eventCount < 2 || replay.eventCount > REPLAY_MAX_EVENTS ||
      !Number.isInteger(replay.uncompressedBytes) || replay.uncompressedBytes < 1 || replay.uncompressedBytes > REPLAY_MAX_BYTES ||
      !(replay.blob instanceof Blob) || replay.blob.type !== "application/gzip" || replay.blob.size > REPLAY_MAX_COMPRESSED_BYTES) {
      throw new InvalidReplayError();
    }
  }

  public close(): void {
    const connection = this.connection;
    this.connection = undefined;
    void connection?.then(database => database.close(), () => {});
  }
}

/** The comment exists: retry only its local attachments, never the comment POST. */
export class ReplayAttachmentSaveError extends Error {
  constructor(images: "none" | "saved" | "failed" = "none") {
    const detail = images === "failed"
      ? "Le commentaire est enregistré, mais son replay et ses images n’ont pas pu être joints. Les pièces jointes restent dans votre brouillon."
      : images === "saved"
        ? "Le commentaire et ses images sont enregistrés, mais le replay n’a pas pu être joint. Votre replay est conservé."
        : "Le commentaire est enregistré, mais son replay n’a pas pu être joint. Votre replay est conservé.";
    super(`${detail} Réessayez pour ${images === "failed" ? "les joindre" : "le joindre"} sans republier le commentaire.`);
  }
}
