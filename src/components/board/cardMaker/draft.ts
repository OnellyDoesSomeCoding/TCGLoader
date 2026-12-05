// The card being made, kept in this browser (IndexedDB, which has room for pictures) so closing the
// dialog by accident loses nothing. One draft per board.
import { upgradeDesign, type CardDesign } from "./design";

export type Draft = { design: CardDesign; art: Blob | null };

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
    const saved = (await run("readonly", (s) => s.get(boardId))) as
      | { design?: unknown; art?: Blob | null; arts?: { normal?: Blob } }
      | undefined;
    const design = upgradeDesign(saved?.design);
    if (!design) return null;
    // Older drafts kept a picture for the normal and the alt art version.
    return { design, art: saved?.art ?? saved?.arts?.normal ?? null };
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
