// The card being made, kept in this browser (IndexedDB, which has room for pictures) so closing the
// dialog by accident loses nothing. One draft per board.
import type { CardDesign, VariantId } from "./design";

export type Draft = { design: CardDesign; arts: Partial<Record<VariantId, Blob>> };

const DB_NAME = "tcgloader-card-maker";
const STORE = "drafts";

function open(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => req.result.createObjectStore(STORE);
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function run<T>(mode: IDBTransactionMode, work: (store: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const db = await open();
  try {
    return await new Promise<T>((resolve, reject) => {
      const req = work(db.transaction(STORE, mode).objectStore(STORE));
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
  } finally {
    db.close();
  }
}

export async function loadDraft(boardId: string): Promise<Draft | null> {
  try {
    const draft = (await run("readonly", (s) => s.get(boardId))) as Draft | undefined;
    return draft?.design?.variants ? draft : null;
  } catch {
    return null;
  }
}

export async function saveDraft(boardId: string, draft: Draft) {
  try {
    await run("readwrite", (s) => s.put(draft, boardId));
  } catch {
    // Private browsing or a full disk: the draft just isn't kept.
  }
}

export async function clearDraft(boardId: string) {
  try {
    await run("readwrite", (s) => s.delete(boardId));
  } catch {}
}
