import { between, spread } from "./rank.ts";

export type Table = "boards" | "lists" | "cards";
interface Base { id: string; rank: string; archived: boolean; v?: number; w?: string }
export interface Board extends Base { title: string }
export interface List extends Base { boardId: string; title: string }
export interface Check { id: string; text: string; done: boolean }
export interface Card extends Base { listId: string; title: string; body: string; due: string | null; labels: string[]; checks: Check[] }
export type Row = Board | List | Card;
export interface State { boards: Record<string, Board>; lists: Record<string, List>; cards: Record<string, Card> }

/** One row before and after. A command is a set of these, so its inverse is the same set turned round. */
export interface Change { table: Table; id: string; before: Row | null; after: Row | null }
export interface Command { id: string; label: string; at: number; boardId?: string; cardId?: string; changes: Change[] }

export const empty = (): State => ({ boards: {}, lists: {}, cards: {} });
export const uid = () => Math.random().toString(36).slice(2, 8) + Date.now().toString(36).slice(-4);
const byRank = (a: Base, b: Base) => (a.rank < b.rank ? -1 : a.rank > b.rank ? 1 : a.id < b.id ? -1 : 1);

export const boardsOf = (s: State) => Object.values(s.boards).filter(b => !b.archived).sort(byRank);
export const listsOf = (s: State, boardId: string) => Object.values(s.lists).filter(l => l.boardId === boardId && !l.archived).sort(byRank);
export const cardsOf = (s: State, listId: string) => Object.values(s.cards).filter(c => c.listId === listId && !c.archived).sort(byRank);

export function apply(s: State, changes: Change[]): State {
  const next: State = { boards: s.boards, lists: s.lists, cards: s.cards };
  for (const c of changes) {
    const t = { ...next[c.table] } as Record<string, Row>;
    if (c.after) t[c.id] = c.after; else delete t[c.id];
    (next as unknown as Record<Table, Record<string, Row>>)[c.table] = t;
  }
  return next;
}
export const invert = (changes: Change[]): Change[] => changes.map(c => ({ ...c, before: c.after, after: c.before })).reverse();

const content = (r: Row | null | undefined) => {
  if (!r) return "none";
  const { v, w, ...rest } = r; void v; void w;
  return JSON.stringify(Object.entries(rest).sort(([a], [b]) => (a < b ? -1 : 1)));
};
/** True when every row still looks the way this command left it, so undoing cannot overwrite someone else's edit. */
export const fits = (s: State, changes: Change[]) => changes.every(c => content(s[c.table][c.id]) === content(c.before));

export const edit = <T extends Row>(table: Table, row: T, patch: Partial<T>): Change => ({ table, id: row.id, before: row, after: { ...row, ...patch } });
export const add = (table: Table, row: Row): Change => ({ table, id: row.id, before: null, after: row });

/** Changes that put `row` at `index` among `others` (sorted, without `row`). Normally one row. */
export function place<T extends Row>(table: Table, row: T, others: T[], index: number, patch: Partial<T> = {}): Change[] {
  const i = Math.max(0, Math.min(index, others.length));
  const lo = others[i - 1]?.rank ?? null, hi = others[i]?.rank ?? null;
  if (lo !== null && hi !== null && lo >= hi) {
    // Two tabs once added at the same spot and got equal keys: give this list fresh ones.
    const order = [...others]; order.splice(i, 0, row);
    const keys = spread(order.length);
    return order.map((r, k) => edit(table, r, { ...(r.id === row.id ? patch : {}), rank: keys[k] } as Partial<T>));
  }
  return [edit(table, row, { ...patch, rank: between(lo, hi) } as Partial<T>)];
}
