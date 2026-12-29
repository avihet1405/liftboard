import type { Command, Row, State, Table } from "./model.ts";
import { empty } from "./model.ts";

export interface Saved { tab: string; at: number; past: Command[]; future: Command[] }
const NAME = "liftboard";
let opening: Promise<IDBDatabase> | null = null;

function open(): Promise<IDBDatabase> {
  return (opening ??= new Promise((ok, no) => {
    const r = indexedDB.open(NAME, 1);
    r.onupgradeneeded = () => {
      for (const t of ["boards", "lists", "cards"]) r.result.createObjectStore(t, { keyPath: "id" });
      r.result.createObjectStore("log", { keyPath: "id" }).createIndex("card", "cardId");
      r.result.createObjectStore("history", { keyPath: "tab" });
    };
    r.onsuccess = () => ok(r.result);
    r.onerror = () => { opening = null; no(r.error); };
    r.onblocked = () => { opening = null; no(new Error("storage is blocked by another tab")); };
  }));
}
const get = <T>(r: IDBRequest<T>) => new Promise<T>((ok, no) => { r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); });
const finished = (t: IDBTransaction) => new Promise<void>((ok, no) => { t.oncomplete = () => ok(); t.onabort = t.onerror = () => no(t.error); });

export async function readAll(): Promise<State> {
  const t = (await open()).transaction(["boards", "lists", "cards"]), s = empty();
  await Promise.all((["boards", "lists", "cards"] as Table[]).map(async k => {
    for (const r of await get(t.objectStore(k).getAll())) (s[k] as Record<string, Row>)[r.id] = r;
  }));
  return s;
}
export async function readHistory(tab: string): Promise<Saved | undefined> {
  return get((await open()).transaction("history").objectStore("history").get(tab));
}
export async function readLog(cardId: string): Promise<Command[]> {
  const all: Command[] = await get((await open()).transaction("log").objectStore("log").index("card").getAll(cardId));
  return all.sort((a, b) => b.at - a.at);
}
export async function write(rows: { table: Table; id: string; row: Row | null }[], log: Command | null, history: Saved | null) {
  const t = (await open()).transaction(["boards", "lists", "cards", "log", "history"], "readwrite");
  for (const r of rows) r.row ? t.objectStore(r.table).put(r.row) : t.objectStore(r.table).delete(r.id);
  if (log) t.objectStore("log").put({ ...log, changes: [] }); // the log is for reading, undo uses the history
  if (history) t.objectStore("history").put(history);
  await finished(t);
}
/** Closed tabs leave their undo history behind; drop the ones older than a week. */
export async function tidy() {
  const st = (await open()).transaction("history", "readwrite").objectStore("history"), week = Date.now() - 7 * 864e5;
  for (const h of (await get(st.getAll())) as Saved[]) if (h.at < week) st.delete(h.tab);
}
