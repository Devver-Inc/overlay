export interface ScreenshotDraft {
  blob: Blob;
  width: number;
  height: number;
}

export interface ScreenshotAttachment extends ScreenshotDraft {
  id: string;
}

export const MAX_SCREENSHOT_BYTES = 2 * 1024 * 1024;
export const MAX_SCREENSHOTS_PER_COMMENT = 10;
const MAX_IMPORT_BYTES = 10 * 1024 * 1024;
const IMAGE_TYPES = ["image/png", "image/jpeg", "image/webp"];
const MAX_EDGE = 1600;
const RETENTION_MS = 30 * 24 * 60 * 60 * 1000;
const MAX_STORED_BYTES = 20 * 1024 * 1024;
const MAX_STORED_IMAGES = 40;

export function screenshotCanvas(source: CanvasImageSource, width: number, height: number): HTMLCanvasElement {
  if (!width || !height || width * height > 40_000_000) throw new Error("Dimensions d’image non prises en charge.");
  const scale = Math.min(1, MAX_EDGE / Math.max(width, height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(width * scale));
  canvas.height = Math.max(1, Math.round(height * scale));
  const context = canvas.getContext("2d");
  if (!context) throw new Error("La capture n’est pas disponible dans ce navigateur.");
  context.fillStyle = "#fff";
  context.fillRect(0, 0, canvas.width, canvas.height);
  context.drawImage(source, 0, 0, canvas.width, canvas.height);
  return canvas;
}

export async function encodeScreenshot(canvas: HTMLCanvasElement): Promise<ScreenshotDraft> {
  const blob = await new Promise<Blob>((resolve, reject) => canvas.toBlob(
    (blob) => blob ? resolve(blob) : reject(new Error("Impossible de préparer l’image.")), "image/jpeg", .85,
  ));
  if (blob.size > MAX_SCREENSHOT_BYTES) throw new Error("L’image dépasse la limite de 2 Mo. Sélectionnez une zone plus petite.");
  return { blob, width: canvas.width, height: canvas.height };
}

export async function decodeScreenshot(blob: Blob): Promise<HTMLCanvasElement> {
  return bitmapCanvas(await decodeScreenshotBitmap(blob));
}

/** Decode local bytes directly: no image URL and no img-src CSP exception. */
export async function decodeScreenshotBitmap(blob: Blob, dimensions?: { width: number; height: number }): Promise<ImageBitmap> {
  if (!IMAGE_TYPES.includes(blob.type) || blob.size > MAX_SCREENSHOT_BYTES) {
    throw new Error("Cette capture enregistrée ne peut pas être ouverte.");
  }
  return decodeBitmap(blob, dimensions);
}

/** Imported files follow the same review/encoding path as page captures. */
export async function importScreenshot(file: File): Promise<HTMLCanvasElement> {
  if (!IMAGE_TYPES.includes(file.type)) throw new Error("Choisissez une image PNG, JPEG ou WebP.");
  if (file.size > MAX_IMPORT_BYTES) throw new Error("L’image à importer dépasse la limite de 10 Mo.");
  return bitmapCanvas(await decodeBitmap(file));
}

async function decodeBitmap(blob: Blob, dimensions?: { width: number; height: number }): Promise<ImageBitmap> {
  if (typeof createImageBitmap !== "function") throw new Error("Le décodage des images n’est pas disponible dans ce navigateur.");
  try {
    return await createImageBitmap(blob, dimensions ? { resizeWidth: dimensions.width, resizeHeight: dimensions.height, resizeQuality: "high" } : undefined);
  } catch {
    throw new Error("Impossible de lire cette image. Choisissez un autre fichier.");
  }
}

function bitmapCanvas(image: ImageBitmap): HTMLCanvasElement {
  try {
    return screenshotCanvas(image, image.width, image.height);
  } finally {
    image.close();
  }
}

interface StoredScreenshots {
  images: ScreenshotAttachment[];
  key: string[];
  createdAt: number;
}

interface LegacyScreenshot extends ScreenshotDraft {
  key: string[];
  createdAt: number;
}

type StoredRecord = StoredScreenshots | LegacyScreenshot;

function attachments(record: StoredRecord): ScreenshotAttachment[] {
  // Keep the first prototype's single-image records readable without an IDB
  // version upgrade (other open tabs may still use the same database).
  return "images" in record ? record.images : [{ id: "legacy", blob: record.blob, width: record.width, height: record.height }];
}

/** Local prototype sidecar. No image bytes are included in comment API requests. */
export class ScreenshotStore {
  private connection: Promise<IDBDatabase> | undefined;

  private open(): Promise<IDBDatabase> {
    if (!this.connection) {
      this.connection = new Promise((resolve, reject) => {
        const request = indexedDB.open("devver-overlay-screenshots", 1);
        let failed = false;
        const fail = (): void => { failed = true; reject(new Error("Stockage des captures indisponible.")); };
        request.onupgradeneeded = () => request.result.createObjectStore("captures", { keyPath: "key" });
        request.onerror = fail;
        request.onblocked = fail;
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
      const transaction = database.transaction("captures", mode);
      const request = action(transaction.objectStore("captures"));
      transaction.oncomplete = () => resolve(request.result);
      transaction.onerror = transaction.onabort = () => reject(new Error("La capture n’a pas pu être enregistrée dans ce navigateur."));
    });
  }

  public async get(scope: string, commentId: string): Promise<ScreenshotAttachment[]> {
    const stored = await this.transaction<StoredRecord | undefined>("readwrite", (store) => {
      const request = store.get([scope, commentId]);
      request.onsuccess = () => {
        if (request.result && request.result.createdAt < Date.now() - RETENTION_MS) store.delete([scope, commentId]);
      };
      return request;
    });
    return stored && stored.createdAt >= Date.now() - RETENTION_MS ? attachments(stored) : [];
  }

  public async put(scope: string, commentId: string, images: readonly ScreenshotAttachment[]): Promise<void> {
    if (images.length > MAX_SCREENSHOTS_PER_COMMENT) throw new Error("Un commentaire peut contenir jusqu’à 10 images.");
    if (images.some((image) => image.blob.size > MAX_SCREENSHOT_BYTES)) throw new Error("Image trop volumineuse.");
    if (new Set(images.map((image) => image.id)).size !== images.length) throw new Error("Identifiants d’images dupliqués.");
    if (!images.length) { await this.delete(scope, commentId); return; }
    await this.transaction("readwrite", (store) => {
      // One record and transaction for the whole gallery: never save a partial
      // set if writing fails, and never evict part of the gallery being saved.
      const request = store.put({ images: [...images], key: [scope, commentId], createdAt: Date.now() } satisfies StoredScreenshots);
      // Prune in the same transaction, so successful writes obey the limits.
      const all = store.getAll();
      all.onsuccess = () => {
        const records = (all.result as StoredRecord[]).sort((a, b) => {
          if (a.key[0] === scope && a.key[1] === commentId) return -1;
          if (b.key[0] === scope && b.key[1] === commentId) return 1;
          return b.createdAt - a.createdAt;
        });
        let bytes = 0;
        let kept = 0;
        records.forEach((record) => {
          const gallery = attachments(record);
          const size = gallery.reduce((total, image) => total + image.blob.size, 0);
          if (record.createdAt < Date.now() - RETENTION_MS || kept + gallery.length > MAX_STORED_IMAGES || bytes + size > MAX_STORED_BYTES) store.delete(record.key);
          else { bytes += size; kept += gallery.length; }
        });
      };
      return request;
    });
  }

  public async delete(scope: string, commentId: string, imageId?: string): Promise<void> {
    await this.transaction("readwrite", (store) => {
      if (imageId === undefined) return store.delete([scope, commentId]);
      const request = store.get([scope, commentId]);
      request.onsuccess = () => {
        const record = request.result as StoredRecord | undefined;
        if (!record) return;
        const images = attachments(record).filter((image) => image.id !== imageId);
        if (images.length) store.put({ images, key: record.key, createdAt: record.createdAt } satisfies StoredScreenshots);
        else store.delete(record.key);
      };
      return request;
    });
  }

  public close(): void {
    const connection = this.connection;
    this.connection = undefined;
    void connection?.then((database) => database.close(), () => {});
  }
}
