import { useSyncExternalStore } from "react";
import * as db from "./db.ts";
import { apply, empty, fits, invert, uid, type Change, type Command, type Row, type State, type Table } from "./model.ts";

export interface Toast { id: string; text: string; undo?: string }
interface View { ready: boolean; state: State; canUndo: boolean; canRedo: boolean; toast: Toast | null; storage: "ok" | "failed" }
interface Wire { from: string; rows: { table: Table; id: string; row: Row | null; v: number }[] }

const TAB = (() => { try { const k = sessionStorage.getItem("tab") ?? uid(); sessionStorage.setItem("tab", k); return k; } catch { return uid(); } })();
const channel = typeof BroadcastChannel === "undefined" ? null : new BroadcastChannel("liftboard");
const KEEP = 200;

let view: View = { ready: false, state: empty(), canUndo: false, canRedo: false, toast: null, storage: "ok" };
let past: Command[] = [], future: Command[] = [], queue: Promise<unknown> = Promise.resolve();
const watchers = new Set<() => void>(), gone = new Map<string, number>();

function set(p: Partial<View>) {
  view = { ...view, ...p, canUndo: past.length > 0, canRedo: future.length > 0 };
  watchers.forEach(f => f());
}
export const useStore = () => useSyncExternalStore(f => (watchers.add(f), () => watchers.delete(f)), () => view);
export const current = () => view.state;

let timer = 0;
export function say(text: string, undo?: string) {
  clearTimeout(timer); set({ toast: { id: uid(), text, undo } }); timer = window.setTimeout(() => set({ toast: null }), 7000);
}
export const holdToast = () => clearTimeout(timer);
export function releaseToast() { clearTimeout(timer); timer = window.setTimeout(() => set({ toast: null }), 3000); }

function save(rows: Wire["rows"], log: Command | null) {
  const history = { tab: TAB, at: Date.now(), past, future };
  queue = queue.then(() => db.write(rows, log, history)).then(
    () => { if (view.storage === "failed") set({ storage: "ok" }); },
    () => set({ storage: "failed" }));
}

/** Stamp each row with a new version, show it, store it and tell the other tabs. */
function run(changes: Change[], log: Command | null): Change[] {
  const stamped = changes.map(c => {
    const v = Math.max(view.state[c.table][c.id]?.v ?? 0, gone.get(c.id) ?? 0) + 1;
    if (!c.after) gone.set(c.id, v);
    return { ...c, after: c.after && { ...c.after, v, w: TAB } } as Change;
  });
  const rows = stamped.map(c => ({ table: c.table, id: c.id, row: c.after, v: c.after?.v ?? gone.get(c.id)! }));
  set({ state: apply(view.state, stamped) }); save(rows, log); channel?.postMessage({ from: TAB, rows } satisfies Wire);
  return stamped;
}

export function commit(label: string, changes: Change[], about: { boardId?: string; cardId?: string; toast?: string } = {}) {
  if (!changes.length) return;
  const cmd: Command = { id: uid(), label, at: Date.now(), boardId: about.boardId, cardId: about.cardId, changes };
  past = [...past, cmd].slice(-KEEP); future = [];
  run(changes, cmd);
  if (about.toast) say(about.toast, cmd.id);
}
function turn(from: Command[], word: string): Command | null {
  const cmd = from.at(-1); if (!cmd) { say(`Nothing to ${word}`); return null; }
  return cmd;
}
export function undo(): Command | null {
  const cmd = turn(past, "undo"); if (!cmd) return null;
  const back = invert(cmd.changes); past = past.slice(0, -1);
  if (!fits(view.state, back)) { set({}); say(`“${cmd.label}” was changed in another tab since, so it stays`); return null; }
  future = [...future, cmd]; run(back, cmd.cardId ? { ...cmd, id: uid(), at: Date.now(), label: `Undid: ${cmd.label}` } : null);
  say(`Undid: ${cmd.label}`); return cmd;
}
export function redo(): Command | null {
  const cmd = turn(future, "redo"); if (!cmd) return null;
  future = future.slice(0, -1);
  if (!fits(view.state, cmd.changes)) { set({}); say(`“${cmd.label}” no longer fits, so it was skipped`); return null; }
  past = [...past, cmd]; run(cmd.changes, cmd.cardId ? { ...cmd, id: uid(), at: Date.now(), label: `Redid: ${cmd.label}` } : null);
  say(`Redid: ${cmd.label}`); return cmd;
}

/** Newer version wins. On a tie the higher tab name wins, so both tabs settle on the same row. */
function merge(rows: Wire["rows"], announce: boolean) {
  const take: Change[] = [], keep: Wire["rows"] = [];
  for (const r of rows) {
    const mine = view.state[r.table][r.id] as Row | undefined, v = Math.max(mine?.v ?? 0, gone.get(r.id) ?? 0);
    if (r.v > v || (r.v === v && (r.row?.w ?? "") > (mine?.w ?? ""))) {
      if (r.v === v && mine?.w === TAB && announce) say("Another tab changed the same thing at the same moment. Its version was kept.");
      if (!r.row) gone.set(r.id, r.v);
      take.push({ table: r.table, id: r.id, before: mine ?? null, after: r.row });
    } else if (r.v === v && mine && r.row?.w !== mine.w) keep.push({ table: r.table, id: r.id, row: mine, v });
  }
  if (take.length) set({ state: apply(view.state, take) });
  if (keep.length) save(keep, null); // our row won the tie: make sure storage holds it too
}
channel?.addEventListener("message", (e: MessageEvent<Wire>) => merge(e.data.rows, true));

export async function start(sample: () => Change[]) {
  try {
    const [state, h] = await Promise.all([db.readAll(), db.readHistory(TAB)]);
    past = h?.past ?? []; future = h?.future ?? [];
    set({ state, ready: true });
    if (!Object.keys(state.boards).length) run(sample(), null);
    void db.tidy().catch(() => {});
  } catch { run(sample(), null); set({ ready: true, storage: "failed" }); }
}
// A sleeping tab can miss messages, so look at storage again when it wakes.
document.addEventListener("visibilitychange", () => {
  if (document.visibilityState !== "visible" || !view.ready || view.storage === "failed") return;
  void queue.then(() => db.readAll()).then(s => merge((["boards", "lists", "cards"] as Table[]).flatMap(t =>
    Object.values(s[t]).map(row => ({ table: t, id: row.id, row, v: row.v ?? 0 }))), false)).catch(() => {});
});

// Unfinished text survives a reload.
export const drafts = {
  get: (k: string) => { try { return localStorage.getItem(`draft:${k}`); } catch { return null; } },
  set: (k: string, v: string | null) => { try { v ? localStorage.setItem(`draft:${k}`, v) : localStorage.removeItem(`draft:${k}`); } catch { /* typing still works */ } },
};
