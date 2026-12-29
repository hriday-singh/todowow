import {
  validInboxText, type InboxOperation, type InboxPage, type InboxScope, type InboxTask,
} from "@todowow/shared";

export interface InboxRemote {
  scope(): Promise<InboxScope>;
  apply(scope: InboxScope, operation: InboxOperation): Promise<string>;
  pull(scope: InboxScope, cursor: string | null): Promise<InboxPage>;
}

function read<T>(request: IDBRequest<T>) {
  return new Promise<T>((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

export async function openInbox({ ownerId, generation }: InboxScope) {
  if (!ownerId || !generation) throw new Error("Missing Inbox scope");
  const scope = { ownerId, generation };
  const request = indexedDB.open("todowow:inbox:" + JSON.stringify(scope), 1);
  request.onupgradeneeded = () => {
    const db = request.result;
    db.createObjectStore("tasks", { keyPath: "id" });
    db.createObjectStore("pending", { keyPath: "order", autoIncrement: true });
    db.createObjectStore("metadata");
  };
  const db = await read(request);
  db.onversionchange = () => db.close();

  // Only await IndexedDB requests inside the transaction. Network calls happen between commits.
  async function transaction<T>(mode: IDBTransactionMode, work: (tx: IDBTransaction) => Promise<T>) {
    const tx = db.transaction(["tasks", "pending", "metadata"], mode, { durability: "strict" });
    const done = new Promise<void>((resolve, reject) => {
      tx.oncomplete = () => resolve();
      tx.onabort = () => reject(tx.error ?? new Error("Local save aborted"));
    });
    try {
      const result = await work(tx);
      await done;
      return result;
    } catch (error) {
      try { tx.abort(); } catch { /* Already aborted by IndexedDB. */ }
      await done.catch(() => {});
      throw error;
    }
  }

  function create(text: string) {
    return transaction("readwrite", async tx => {
      if (!validInboxText(text)) throw new Error("Invalid task text");
      const task = { id: crypto.randomUUID(), text, completed: false };
      const op: InboxOperation = { id: crypto.randomUUID(), kind: "create", taskId: task.id, text };
      await read(tx.objectStore("tasks").add(task));
      await read(tx.objectStore("pending").add({ op }));
      return task;
    });
  }

  function complete(id: string) {
    return transaction("readwrite", async tx => {
      const tasks = tx.objectStore("tasks");
      const task: InboxTask | undefined = await read(tasks.get(id));
      if (!task) throw new Error("Task unavailable");
      if (task.completed) return;
      const op: InboxOperation = { id: crypto.randomUUID(), kind: "complete", taskId: id };
      await read(tasks.put({ ...task, completed: true }));
      await read(tx.objectStore("pending").add({ op }));
    });
  }

  function list(after?: string): Promise<InboxTask[]> {
    return transaction("readonly", tx =>
      read(tx.objectStore("tasks").getAll(after ? IDBKeyRange.lowerBound(after, true) : null, 50)));
  }

  async function sync(remote: InboxRemote) {
    const current = await remote.scope();
    if (current.ownerId !== ownerId || current.generation !== generation) throw new Error("Inbox changed");

    for (;;) {
      const [pending]: { order: number; op: InboxOperation }[] = await transaction("readonly", tx =>
        read(tx.objectStore("pending").getAll(null, 1)));
      if (!pending) break;
      const receipt = await remote.apply(scope, pending.op);
      if (receipt !== pending.op.id) throw new Error("Unexpected receipt");
      await transaction("readwrite", tx => read(tx.objectStore("pending").delete(pending.order)));
    }

    const cursor = async (tx: IDBTransaction): Promise<string | null> =>
      (await read(tx.objectStore("metadata").get("cursor"))) ?? null;
    let after = await transaction("readonly", cursor);
    for (;;) {
      const page = await remote.pull(scope, after);
      const applied = await transaction("readwrite", async tx => {
        // Another tab may already have advanced the cursor while this pull was in flight.
        if (await cursor(tx) !== after) return false;
        const tasks = tx.objectStore("tasks");
        for (const task of page.tasks) {
          const local: InboxTask | undefined = await read(tasks.get(task.id));
          // This first slice only supports creation and one-way completion.
          if (!local?.completed) await read(tasks.put(task));
        }
        await read(tx.objectStore("metadata").put(page.cursor, "cursor"));
        return true;
      });
      if (!applied || !page.more) return;
      after = page.cursor;
    }
  }

  return { create, complete, list, sync, close: () => db.close() };
}
