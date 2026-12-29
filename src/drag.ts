// Mouse, touch and keyboard all drive this one machine: idle -> lifted -> (dropped | put back).
export interface Spot { listId: string; index: number }
export type Drag =
  | { phase: "idle" }
  | { phase: "lifted"; via: "pointer" | "keys"; cardId: string; from: Spot; over: Spot };
/** The open lists in order, with their card ids. The lifted card is left out. */
export type Shape = { id: string; cards: string[] }[];
export type Move =
  | { type: "lift"; via: "pointer" | "keys"; cardId: string; from: Spot }
  | { type: "over"; spot: Spot }
  | { type: "step"; dir: "up" | "down" | "left" | "right" }
  | { type: "changed"; cardAlive: boolean }
  | { type: "end" };

export const idle: Drag = { phase: "idle" };
const clamp = (n: number, hi: number) => Math.max(0, Math.min(n, hi));

export function move(d: Drag, m: Move, shape: Shape): Drag {
  if (m.type === "lift") return d.phase === "idle" ? { phase: "lifted", via: m.via, cardId: m.cardId, from: m.from, over: m.from } : d;
  if (d.phase === "idle") return d;
  if (m.type === "end") return idle;
  const to = (spot: Spot): Drag => (spot.listId === d.over.listId && spot.index === d.over.index ? d : { ...d, over: spot });
  if (m.type === "over") {
    const l = shape.find(x => x.id === m.spot.listId);
    return l ? to({ listId: l.id, index: clamp(m.spot.index, l.cards.length) }) : d;
  }
  if (m.type === "changed") {
    // The board changed under us, for example in another tab.
    if (!m.cardAlive) return idle;
    const over = shape.find(x => x.id === d.over.listId);
    if (over) return to({ listId: over.id, index: clamp(d.over.index, over.cards.length) });
    const home = shape.find(x => x.id === d.from.listId);
    return home ? to({ listId: home.id, index: clamp(d.from.index, home.cards.length) }) : idle;
  }
  const at = shape.findIndex(x => x.id === d.over.listId);
  if (at < 0) return d;
  if (m.dir === "up" || m.dir === "down") return to({ listId: d.over.listId, index: clamp(d.over.index + (m.dir === "up" ? -1 : 1), shape[at].cards.length) });
  const next = shape[at + (m.dir === "left" ? -1 : 1)];
  return next ? to({ listId: next.id, index: clamp(d.over.index, next.cards.length) }) : d;
}
export const moved = (d: Drag) => d.phase === "lifted" && (d.from.listId !== d.over.listId || d.from.index !== d.over.index);
