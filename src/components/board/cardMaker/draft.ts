// The cards being made, kept in this browser (IndexedDB, which has room for pictures) so closing the
// dialog by accident loses nothing. One draft per board: usually one card, or a batch from an import.
// Pictures are stored on their own and written once each, so editing a big batch doesn't rewrite
// every picture on each change.
import { nanoid } from "nanoid";
import { upgradeDesign, type CardDesign } from "./design";

export type DraftItem = {
  design: CardDesign;
  art: Blob | null;
  // The picture's file name: from an imported card, or the file uploaded for it.
  picture: string;
  // Already put on the board.
  created: boolean;
};

export type Draft = { items: DraftItem[]; index: number };

// What's stored. Older drafts held one card with its picture inline (and before that a normal and an
// alt art picture); those are still read.
type StoredItem = {
  design?: unknown;
  artKey?: string | null;
  art?: Blob | null;
  arts?: { normal?: Blob };
  picture?: string;
  created?: boolean;
};
type Stored = StoredItem & { items?: StoredItem[]; index?: number };

const DB_NAME = "tcgloader-card-maker";
const DRAFTS = "drafts";
// Keyed "<boardId>:<id>".
const PICTURES = "pictures";

// Pictures already in the store, so they're written only once.
const storedKeys = new WeakMap<Blob, string>();

function open(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, 2);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(DRAFTS)) db.createObjectStore(DRAFTS);
      if (!db.objectStoreNames.contains(PICTURES)) db.createObjectStore(PICTURES);
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

function request<T>(req: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

/** Runs `work` in one transaction over both stores, resolving once it has committed. */
async function transaction<T>(mode: IDBTransactionMode, work: (drafts: IDBObjectStore, pictures: IDBObjectStore) => Promise<T>): Promise<T> {
  const db = await open();
  try {
    const tx = db.transaction([DRAFTS, PICTURES], mode);
    const done = new Promise<void>((resolve, reject) => {
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
      tx.onabort = () => reject(tx.error);
    });
    const result = await work(tx.objectStore(DRAFTS), tx.objectStore(PICTURES));
    await done;
    return result;
  } finally {
    db.close();
  }
}

function boardPictures(boardId: string) {
  return IDBKeyRange.bound(`${boardId}:`, `${boardId}:￿`);
}

export async function loadDraft(boardId: string): Promise<Draft | null> {
  try {
    return await transaction("readonly", async (drafts, pictures) => {
      const saved = (await request(drafts.get(boardId))) as Stored | undefined;
      if (!saved) return null;
      const items: DraftItem[] = [];
      for (const item of saved.items ?? [saved]) {
        const design = upgradeDesign(item.design);
        if (!design) continue;
        let art = item.art ?? item.arts?.normal ?? null;
        if (item.artKey) {
          art = ((await request(pictures.get(item.artKey))) as Blob | undefined) ?? null;
          if (art) storedKeys.set(art, item.artKey);
        }
        items.push({ design, art, picture: item.picture ?? "", created: item.created ?? false });
      }
      if (items.length === 0) return null;
      return { items, index: Math.min(Math.max(0, saved.index ?? 0), items.length - 1) };
    });
  } catch {
    return null;
  }
}

export async function saveDraft(boardId: string, draft: Draft) {
  const prefix = `${boardId}:`;
  // Pictures written by this save; remembered only once it has committed.
  const added = new Map<Blob, string>();
  try {
    await transaction("readwrite", async (drafts, pictures) => {
      const keys = draft.items.map((item) => {
        if (!item.art) return null;
        let key = storedKeys.get(item.art) ?? added.get(item.art);
        if (!key?.startsWith(prefix)) {
          key = prefix + nanoid();
          pictures.put(item.art, key);
          added.set(item.art, key);
        }
        return key;
      });
      const items: StoredItem[] = draft.items.map((item, i) => ({ design: item.design, artKey: keys[i], picture: item.picture, created: item.created }));
      drafts.put({ items, index: draft.index } satisfies Stored, boardId);
      // Pictures no card uses any more.
      const used = new Set(keys);
      for (const key of await request(pictures.getAllKeys(boardPictures(boardId)))) {
        if (!used.has(key as string)) pictures.delete(key);
      }
    });
    added.forEach((key, blob) => storedKeys.set(blob, key));
  } catch {
    // Private browsing or a full disk: the draft just isn't kept.
  }
}

export async function clearDraft(boardId: string) {
  try {
    await transaction("readwrite", async (drafts, pictures) => {
      drafts.delete(boardId);
      pictures.delete(boardPictures(boardId));
    });
  } catch {}
}
