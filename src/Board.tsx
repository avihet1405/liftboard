import { memo, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { go, Missing, rename, typing } from "./App.tsx";
import { CardDialog } from "./CardDialog.tsx";
import { idle, move, moved, type Drag, type Move, type Shape, type Spot } from "./drag.ts";
import { add, cardsOf, edit, listsOf, place, uid, type Board as B, type Card, type List } from "./model.ts";
import { iso, LABELS } from "./sample.ts";
import { commit, current, drafts, redo, undo, useStore } from "./store.ts";

const GAP = 8, HOLD = 220, SLOP = 5;
const calm = () => matchMedia("(prefers-reduced-motion: reduce)").matches;
const el = (id: string) => document.querySelector<HTMLElement>(`[data-card="${id}"]`);

export function Board({ board, cardId, archive, onHelp }: { board: B; cardId?: string; archive: boolean; onHelp: () => void }) {
  const { state, canUndo, canRedo } = useStore();
  const lists = useMemo(() => listsOf(state, board.id), [state.lists, board.id]);
  const all = useMemo(() => new Map(lists.map(l => [l.id, cardsOf(state, l.id)])), [state.cards, lists]);
  const [drag, setDrag] = useState<Drag>(idle), live = useRef<Drag>(idle);
  const [active, setActive] = useState<string | null>(null), [composing, setComposing] = useState<string | null>(null);
  const [find, setFind] = useState(""), [spoken, setSpoken] = useState(""), rail = useRef<HTMLDivElement>(null), ghost = useRef<HTMLDivElement>(null);

  const shape: Shape = useMemo(() => { const x = drag.phase === "lifted" ? drag.cardId : ""; return lists.map(l => ({ id: l.id, cards: all.get(l.id)!.filter(c => c.id !== x).map(c => c.id) })); }, [lists, all, drag]);
  const now = useRef({ shape, lists, all, drag }); now.current = { shape, lists, all, drag };

  const where = (s: Spot, n: number) => `${s.index + 1} of ${n} in ${now.current.lists.find(l => l.id === s.listId)?.title ?? "a list"}`;
  const size = (s: Spot) => (now.current.shape.find(x => x.id === s.listId)?.cards.length ?? 0) + 1;
  const send = useCallback((m: Move) => {
    const sh = now.current.lists.map(l => ({ id: l.id, cards: now.current.all.get(l.id)!.filter(c => c.id !== (m.type === "lift" ? m.cardId : live.current.phase === "lifted" ? live.current.cardId : "")).map(c => c.id) }));
    const next = move(live.current, m, sh); if (next !== live.current) { now.current.shape = sh; live.current = next; setDrag(next); } return next;
  }, []);

  const drop = useCallback(() => {
    const d = live.current; if (d.phase !== "lifted") return; const st = current(), c = st.cards[d.cardId], l = st.lists[d.over.listId];
    if (c && l && moved(d)) {
      const same = c.listId === l.id;
      commit(same ? `Moved ${c.title} within ${l.title}` : `Moved ${c.title} to ${l.title}`, place("cards", c, cardsOf(st, l.id).filter(x => x.id !== c.id), d.over.index, { listId: l.id }), { boardId: board.id, cardId: c.id, toast: same ? undefined : `Moved to ${l.title}` });
    }
    if (c && l) setSpoken(`${c.title} dropped, ${where(d.over, size(d.over))}.`);
    send({ type: "end" });
  }, [board.id, send]);
  const cancel = useCallback((why = "") => {
    const d = live.current; if (d.phase !== "lifted") return; const c = current().cards[d.cardId];
    setSpoken(why || `${c?.title ?? "The card"} was put back, ${where(d.from, size(d.from))}.`); send({ type: "end" });
  }, [send]);

  // The board can change while a card is in the air, for example from another tab.
  useEffect(() => {
    const d = live.current; if (d.phase !== "lifted") return; const c = state.cards[d.cardId], alive = !!c && !c.archived && !!all.get(c.listId);
    const next = send({ type: "changed", cardAlive: alive });
    if (next.phase === "idle") setSpoken("That card was removed in another tab."); else if (next.phase === "lifted" && next.over.listId !== d.over.listId) setSpoken("That list was removed in another tab. The card is back where it started.");
  }, [lists, all, state.cards, send]);

  // Pointer and touch
  const onPointerDown = useCallback((e: React.PointerEvent, card: Card) => {
    if (e.button !== 0 || live.current.phase !== "idle") return;
    const node = e.currentTarget as HTMLElement, box = node.getBoundingClientRect(), dx = e.clientX - box.left, dy = e.clientY - box.top, touch = e.pointerType === "touch", id = e.pointerId;
    let x = e.clientX, y = e.clientY, up = false, raf = 0, hold = 0;
    const paint = () => { const g = ghost.current; if (g) g.style.transform = `translate(${x - dx}px, ${y - dy}px) rotate(${calm() ? 0 : 1.6}deg)`; };
    const aim = () => {
      const cols = [...(rail.current?.querySelectorAll<HTMLElement>("[data-list]") ?? [])]; if (!cols.length) return;
      const mid = Math.max(0, Math.min(innerWidth, x)), far = (c: HTMLElement) => { const r = c.getBoundingClientRect(); return Math.max(r.left - mid, mid - r.right, 0); };
      const col = cols.reduce((a, b) => (far(b) < far(a) ? b : a)), box2 = col.querySelector<HTMLElement>(".cards")!, top0 = box2.getBoundingClientRect().top - box2.scrollTop;
      const top = y - dy - top0; let index = 0, seenGap = 0;
      for (const n of box2.children as Iterable<HTMLElement>) {
        if (n.classList.contains("gap")) { seenGap = n.offsetHeight + GAP; continue; }
        if (!n.dataset.card || n.dataset.away) continue;
        if (n.offsetTop - seenGap + n.offsetHeight / 2 < top) index++; else break;
      }
      send({ type: "over", spot: { listId: col.dataset.list!, index } });
    };
    const loop = () => {
      const r = rail.current; if (r) {
        const b = r.getBoundingClientRect(), edge = 56, k = (d: number) => Math.ceil(((edge - d) / edge) * 14);
        if (x < b.left + edge) r.scrollLeft -= k(Math.max(0, x - b.left)); else if (x > b.right - edge) r.scrollLeft += k(Math.max(0, b.right - x));
        const d = live.current, c = d.phase === "lifted" ? r.querySelector<HTMLElement>(`[data-list="${d.over.listId}"] .cards`) : null;
        if (c) { const q = c.getBoundingClientRect(); if (y < q.top + edge) c.scrollTop -= k(Math.max(0, y - q.top)); else if (y > q.bottom - edge) c.scrollTop += k(Math.max(0, q.bottom - y)); }
      }
      aim(); paint(); raf = requestAnimationFrame(loop);
    };
    const lift = () => {
      const cs = now.current.all.get(card.listId), at = cs?.findIndex(c => c.id === card.id) ?? -1; if (at < 0) return stop();
      up = true; size0.current = { w: box.width, h: box.height }; send({ type: "lift", via: "pointer", cardId: card.id, from: { listId: card.listId, index: at } });
      setSpoken(`${card.title} lifted.`); navigator.vibrate?.(12); document.body.classList.add("dragging"); raf = requestAnimationFrame(loop);
    };
    const onMove = (ev: PointerEvent) => { if (ev.pointerId !== id) return; const far = Math.hypot(ev.clientX - e.clientX, ev.clientY - e.clientY); x = ev.clientX; y = ev.clientY; if (!up && far > SLOP) touch ? stop() : lift(); };
    const onUp = (ev: PointerEvent) => { if (ev.pointerId !== id) return; const was = up; stop(); if (was) { swallow(); drop(); setActive(card.id); } };
    const onGone = (ev: PointerEvent) => { if (ev.pointerId !== id) return; const was = up; stop(); if (was) cancel(); };
    const onKey = (ev: KeyboardEvent) => { if (up && ev.key === "Escape") { ev.preventDefault(); ev.stopPropagation(); stop(); swallow(); cancel(); } };
       const menu = (ev: Event) => { if (touch) ev.preventDefault(); };
    const swallow = () => { const f = (ev: Event) => { ev.stopPropagation(); ev.preventDefault(); }; addEventListener("click", f, { capture: true, once: true }); setTimeout(() => removeEventListener("click", f, { capture: true }), 60); };
    const stop = () => {
      clearTimeout(hold); cancelAnimationFrame(raf); document.body.classList.remove("dragging"); up = false;
      removeEventListener("pointermove", onMove); removeEventListener("pointerup", onUp); removeEventListener("pointercancel", onGone); removeEventListener("keydown", onKey, true); removeEventListener("contextmenu", menu); quit.current = null;
    };
    quit.current = stop;
    addEventListener("pointermove", onMove); addEventListener("pointerup", onUp); addEventListener("pointercancel", onGone); addEventListener("keydown", onKey, true); addEventListener("contextmenu", menu);
    if (touch) hold = window.setTimeout(lift, HOLD);
  }, [send, drop, cancel]);
  const size0 = useRef({ w: 280, h: 44 }), quit = useRef<(() => void) | null>(null);
  useEffect(() => { if (drag.phase === "idle") quit.current?.(); }, [drag.phase]);
  useEffect(() => {
    // A lifted card moves and the page stays still. The browser asks who may stop scrolling when the finger lands, so this listens from the start.
    const r = rail.current!, still = (e: TouchEvent) => { if (live.current.phase === "lifted" && e.cancelable) e.preventDefault(); };
    r.addEventListener("touchmove", still, { passive: false }); return () => { r.removeEventListener("touchmove", still); quit.current?.(); };
  }, []);

  // Cards that make room slide there. Offsets ignore scrolling, so only real moves animate.
  const spots = useRef(new Map<string, { list: string; top: number }>());
  useLayoutEffect(() => {
    const next = new Map<string, { list: string; top: number }>(), quiet = calm();
    rail.current?.querySelectorAll<HTMLElement>("[data-card]").forEach(n => {
      const id = n.dataset.card!, list = n.closest<HTMLElement>("[data-list]")!.dataset.list!, top = n.offsetTop, was = spots.current.get(id); next.set(id, { list, top });
      if (!quiet && was && was.list === list && was.top !== top && Math.abs(was.top - top) < 600) n.animate([{ transform: `translateY(${was.top - top}px)` }, { transform: "none" }], { duration: 170, easing: "cubic-bezier(.2,.8,.3,1)" });
    }); spots.current = next;
  });

  // Keyboard
  // Focus moves in the same update that moves the card, so the next key press is never lost.
  const want = useRef<string | null>(null), [, nudge] = useState(0);
  const focusCard = useCallback((id: string | null) => { setActive(id); want.current = id; nudge(n => n + 1); }, []);
  useLayoutEffect(() => { const n = want.current && el(want.current); if (!n || document.querySelector("dialog[open]")) return; want.current = null; n.focus({ preventScroll: true }); n.scrollIntoView({ block: "nearest", inline: "nearest" }); });
  const near = (id: string, dir: "up" | "down" | "left" | "right"): string | null => {
    const { lists, all } = now.current, li = lists.findIndex(l => all.get(l.id)!.some(c => c.id === id)); if (li < 0) return null;
    const cs = all.get(lists[li].id)!, i = cs.findIndex(c => c.id === id);
    if (dir === "up" || dir === "down") return cs[i + (dir === "up" ? -1 : 1)]?.id ?? null;
    for (let k = li + (dir === "left" ? -1 : 1); lists[k]; k += dir === "left" ? -1 : 1) { const o = all.get(lists[k].id)!; if (o.length) return o[Math.min(i, o.length - 1)].id; }
    return null;
  };
  const archiveCard = useCallback((c: Card) => {
    const next = near(c.id, "down") ?? near(c.id, "up"); commit(`Archived ${c.title}`, [edit("cards", c, { archived: true })], { boardId: board.id, cardId: c.id, toast: `Archived ${c.title}` }); setSpoken(`${c.title} archived.`); focusCard(next);
  }, [board.id, focusCard]);
  const onCardKey = useCallback((e: React.KeyboardEvent, c: Card) => {
    if (e.metaKey || e.ctrlKey || e.altKey) return;
    const d = live.current, dir = ({ ArrowUp: "up", ArrowDown: "down", ArrowLeft: "left", ArrowRight: "right" } as const)[e.key];
    if (d.phase === "lifted") {
      if (d.via !== "keys") return; e.preventDefault(); e.stopPropagation();
      if (dir) { const n = send({ type: "step", dir }); if (n !== d && n.phase === "lifted") setSpoken(`${c.title}, ${where(n.over, size(n.over))}.`); else setSpoken("That is the edge of the board."); focusCard(c.id); }
      else if (e.key === " " || e.key === "Enter") { drop(); focusCard(c.id); }
      else if (e.key === "Escape") { cancel(); focusCard(c.id); }
      return;
    }
    if (dir) { e.preventDefault(); const n = near(c.id, dir); if (n) focusCard(n); }
    else if (e.key === " ") { e.preventDefault(); const at = now.current.all.get(c.listId)!.findIndex(x => x.id === c.id); send({ type: "lift", via: "keys", cardId: c.id, from: { listId: c.listId, index: at } }); setSpoken(`${c.title} lifted, ${at + 1} of ${now.current.all.get(c.listId)!.length}. Arrow keys move it, Space drops it, Escape puts it back.`); }
    else if (e.key === "Enter") { e.preventDefault(); go(`/b/${board.id}/c/${c.id}`); }
    else if (e.key === "Delete" || e.key === "Backspace") { e.preventDefault(); archiveCard(c); }
  }, [board.id, send, drop, cancel, focusCard, archiveCard]);
  const lose = useCallback((id: string) => { // focus left a card that is held by the keyboard
    requestAnimationFrame(() => { const d = live.current; if (d.phase === "lifted" && d.via === "keys" && d.cardId === id && document.hasFocus() && document.activeElement !== el(id)) cancel(); });
  }, [cancel]);
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (typing(e.target) || e.metaKey || e.ctrlKey || e.altKey || document.querySelector("dialog[open]") || live.current.phase !== "idle") return;
      const { lists, all } = now.current;
      if (e.key === "/") { e.preventDefault(); document.getElementById("find")?.focus(); }
      else if (e.key.toLowerCase() === "n" && lists.length) { e.preventDefault(); setComposing(lists.find(l => all.get(l.id)!.some(c => c.id === active))?.id ?? lists[0].id); }
      else if (e.key.startsWith("Arrow") && (document.activeElement === document.body || !document.activeElement)) { const id = active && el(active) ? active : lists.flatMap(l => all.get(l.id)!)[0]?.id; if (id) { e.preventDefault(); focusCard(id); } }
    };
    addEventListener("keydown", key); return () => removeEventListener("keydown", key);
  }, [active, focusCard]);

  const q = find.trim().toLowerCase(), hit = useCallback((c: Card) => !q || `${c.title} ${c.body} ${c.labels.map(l => LABELS.find(x => x[0] === l)?.[1]).join(" ")} ${c.checks.map(k => k.text).join(" ")}`.toLowerCase().includes(q), [q]);
  const hits = q ? lists.reduce((n, l) => n + all.get(l.id)!.filter(hit).length, 0) : 0;
  const stop0 = active && lists.some(l => all.get(l.id)!.some(c => c.id === active)) ? active : lists.flatMap(l => all.get(l.id)!)[0]?.id ?? null;
  const held = drag.phase === "lifted" ? state.cards[drag.cardId] : undefined, open = cardId ? state.cards[cardId] : undefined;
  const addList = (t: string) => { commit(`Added the list ${t}`, place("lists", { id: uid(), boardId: board.id, title: t, rank: "", archived: false } as List, lists, lists.length).map(c => add("lists", c.after!)), { boardId: board.id }); requestAnimationFrame(() => rail.current?.scrollTo({ left: 1e6, behavior: calm() ? "auto" : "smooth" })); };

  return <div className="board">
    <header className="bar">
      <a className="back" href="#/" aria-label="All boards">←</a>
      <h1><Title value={board.title} label="Board name" onSave={t => rename("boards", board.id, t)} /></h1>
      <div className="find"><input id="find" type="search" value={find} onChange={e => setFind(e.target.value)} onKeyDown={e => { if (e.key === "Escape") { setFind(""); focusCard(stop0); } }} placeholder="Find cards" aria-label="Find cards" />{q && <span role="status">{hits} found</span>}</div>
      <div className="tools"><button className="btn" onClick={undo} disabled={!canUndo}>Undo</button><button className="btn" onClick={redo} disabled={!canRedo}>Redo</button><a className="btn" href={`#/b/${board.id}/archive`}>Archive</a><button className="btn keys" onClick={onHelp}>Keyboard</button></div>
    </header>
    <main className="rail" ref={rail} aria-label={`Lists on ${board.title}`}>
      {lists.map((l, i) => { const over = drag.phase === "lifted" && drag.over.listId === l.id ? drag.over.index : -1;
        return <Column key={l.id} list={l} boardId={board.id} cards={all.get(l.id)!} at={i} count={lists.length} lists={lists} drag={drag.phase === "lifted" && (over >= 0 || drag.from.listId === l.id) ? drag : null} gap={size0.current.h} held={over >= 0 ? held : undefined}
          stop={stop0} hit={hit} composing={composing === l.id} setComposing={setComposing} onPointerDown={onPointerDown} onKey={onCardKey} onFocus={setActive} onBlur={lose} focusCard={focusCard} />; })}
      <AddList onAdd={addList} first={!lists.length} />
    </main>
    <p id="how" hidden>Press Space to lift, Enter to open.</p>
    <p className="spoken" aria-live="assertive">{spoken}</p>
    {held && drag.phase === "lifted" && drag.via === "pointer" && <div className="ghost" ref={ghost} style={{ width: size0.current.w }} aria-hidden="true"><Face card={held} /></div>}
    {cardId && (open ? <CardDialog key={open.id} card={open} lists={lists} boardId={board.id} onClose={() => { go(`/b/${board.id}`); focusCard(open.id); }} /> : <div className="overlay"><Missing what="card" /></div>)}
    {archive && <Archive board={board} />}
  </div>;
}

export function Title({ value, label, onSave }: { value: string; label: string; onSave: (t: string) => void }) {
  const [t, setT] = useState(value); useEffect(() => setT(value), [value]);
  return <input className="title" value={t} aria-label={label} maxLength={200} onChange={e => setT(e.target.value)} onBlur={() => { if (t.trim()) onSave(t); else setT(value); }} onKeyDown={e => { if (e.key === "Enter") e.currentTarget.blur(); if (e.key === "Escape") { e.stopPropagation(); setT(value); const n = e.currentTarget; requestAnimationFrame(() => n.blur()); } }} />;
}

interface ColumnProps { list: List; boardId: string; cards: Card[]; at: number; count: number; lists: List[]; drag: Extract<Drag, { phase: "lifted" }> | null; gap: number; held?: Card; stop: string | null; hit: (c: Card) => boolean; composing: boolean; setComposing: (id: string | null) => void; onPointerDown: (e: React.PointerEvent, c: Card) => void; onKey: (e: React.KeyboardEvent, c: Card) => void; onFocus: (id: string) => void; onBlur: (id: string) => void; focusCard: (id: string | null) => void }
const Column = memo(function Column(p: ColumnProps) {
  const { list, cards, drag, held } = p, keys = drag?.via === "keys", rest = drag ? cards.filter(c => c.id !== drag.cardId) : cards;
  const one = (c: Card, away = false) => <Item key={c.id} card={c} stop={!away && p.stop === c.id} dim={!p.hit(c)} lifted={!away && !!drag && c.id === drag.cardId} away={away} onPointerDown={p.onPointerDown} onKey={p.onKey} onFocus={p.onFocus} onBlur={p.onBlur} />;
  const items = rest.map(c => one(c));
  if (drag && held) items.splice(drag.over.index, 0, keys ? one(held) : <li key="gap" className="gap" style={{ height: p.gap }} aria-hidden="true" />);
  // The card under the finger must stay the same element, hidden, or the browser cancels the touch. So it keeps its key in this same array.
  const home = drag && !keys && cards.find(c => c.id === drag.cardId); if (home) items.push(one(home, true));
  const shift = (by: number) => { const o = p.lists.filter(l => l.id !== list.id); commit(`Moved the list ${list.title}`, place("lists", list, o, p.at + by), { boardId: p.boardId }); };
  const gone = () => commit(`Archived the list ${list.title}`, [edit("lists", list, { archived: true })], { boardId: p.boardId, toast: `Archived ${list.title} and its ${cards.length} ${cards.length === 1 ? "card" : "cards"}` });
  return <section className={"list" + (held ? " over" : "")} data-list={list.id} aria-label={`${list.title}, ${cards.length} ${cards.length === 1 ? "card" : "cards"}`}>
    <header><h2><Title value={list.title} label="List name" onSave={t => rename("lists", list.id, t)} /></h2><span className="n" aria-hidden="true">{cards.length}</span>
      <Menu label={`${list.title} options`} items={[["Move left", () => shift(-1), p.at === 0], ["Move right", () => shift(1), p.at === p.count - 1], ["Archive list", gone, false]]} /></header>
    <ul className="cards">{items}{!cards.length && !held && !p.composing && <li className="none">Nothing here yet</li>}</ul>
    {p.composing ? <Composer list={list} boardId={p.boardId} cards={cards} onClose={id => { p.setComposing(null); if (id !== undefined) p.focusCard(id); }} /> : <button className="add" onClick={() => p.setComposing(list.id)}>Add a card</button>}
  </section>;
});

const Item = memo(function Item({ card, stop, dim, lifted, away, onPointerDown, onKey, onFocus, onBlur }: { card: Card; stop: boolean; dim: boolean; lifted: boolean; away: boolean; onPointerDown: ColumnProps["onPointerDown"]; onKey: ColumnProps["onKey"]; onFocus: (id: string) => void; onBlur: (id: string) => void }) {
  return <li className={"card" + (dim ? " dim" : "") + (lifted ? " lifted" : "")} data-card={card.id} data-away={away || undefined} style={away ? { display: "none" } : undefined} tabIndex={stop ? 0 : -1} role="button" aria-roledescription="card" aria-describedby="how" aria-pressed={lifted || undefined}
    onPointerDown={e => onPointerDown(e, card)} onKeyDown={e => onKey(e, card)} onFocus={() => onFocus(card.id)} onBlur={() => onBlur(card.id)} onClick={() => go(`${location.hash.slice(1).split("/c/")[0].replace(/\/archive$/, "")}/c/${card.id}`)}><Face card={card} /></li>;
});

export function dueWords(due: string): [string, string] {
  const today = new Date(iso(new Date())), d = new Date(due), n = Math.round((+d - +today) / 864e5);
  if (n === 0) return ["Today", "soon"]; if (n === 1) return ["Tomorrow", "soon"]; if (n === -1) return ["Yesterday", "late"];
  return [d.toLocaleDateString(undefined, { day: "numeric", month: "short", timeZone: "UTC", ...(d.getUTCFullYear() !== today.getUTCFullYear() ? { year: "numeric" } : {}) }) + (n < 0 ? ", late" : ""), n < 0 ? "late" : ""];
}
function Face({ card: c }: { card: Card }) {
  const done = c.checks.filter(k => k.done).length, due = c.due ? dueWords(c.due) : null;
  return <><span className="t" dir="auto">{c.title}</span>{(c.labels.length > 0 || due || c.checks.length > 0 || c.body) && <span className="meta">
    {c.labels.map(l => { const x = LABELS.find(k => k[0] === l); return x && <span key={l} className={`tag ${l}`}>{x[1]}</span>; })}
    {due && <span className={`due ${due[1]}`}>{due[0]}</span>}{c.checks.length > 0 && <span aria-label={`${done} of ${c.checks.length} steps done`}>{done}/{c.checks.length} steps</span>}{c.body && <span>Notes</span>}</span>}</>;
}

function Composer({ list, boardId, cards, onClose }: { list: List; boardId: string; cards: Card[]; onClose: (focus?: string | null) => void }) {
  const key = `new:${list.id}`, [t, setT] = useState(() => drafts.get(key) ?? ""), box = useRef<HTMLTextAreaElement>(null), last = useRef<string | null>(cards.at(-1)?.id ?? null);
  useEffect(() => { box.current?.focus(); box.current?.scrollIntoView({ block: "nearest", inline: "nearest" }); }, []);
  const change = (v: string) => { setT(v); drafts.set(key, v); };
  const save = () => {
    const title = t.replace(/\s+/g, " ").trim(); if (!title) return; const id = uid(), now = cardsOf(current(), list.id);
    const c: Card = { id, listId: list.id, title, body: "", due: null, labels: [], checks: [], rank: "", archived: false };
    commit(`Added ${title}`, place("cards", c, now, now.length).map((x, i, a) => (x.id === id ? add("cards", x.after!) : a[i])), { boardId, cardId: id }); last.current = id; change("");
    requestAnimationFrame(() => { const u = box.current?.closest(".list")?.querySelector(".cards"); if (u) u.scrollTop = u.scrollHeight; });
  };
  return <form className="composer" onSubmit={e => { e.preventDefault(); save(); box.current?.focus(); }}>
    <textarea ref={box} value={t} rows={2} dir="auto" aria-label={`New card in ${list.title}`} placeholder="What needs doing?" maxLength={500} onChange={e => change(e.target.value)} onKeyDown={e => { if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); save(); } if (e.key === "Escape") { e.stopPropagation(); onClose(last.current); } }} />
    <div><button className="btn main" disabled={!t.trim()}>Add card</button><button type="button" className="btn" onClick={() => onClose()}>Close</button></div>
  </form>;
}

function AddList({ onAdd, first }: { onAdd: (t: string) => void; first: boolean }) {
  const [t, setT] = useState("");
  return <form className="addlist" onSubmit={e => { e.preventDefault(); if (t.trim()) { onAdd(t.trim()); setT(""); } }}>{first && <p>This board has no lists. Start with one.</p>}<input value={t} onChange={e => setT(e.target.value)} placeholder="Add a list" aria-label="Name of a new list" maxLength={200} />{t.trim() && <button className="btn main">Add list</button>}</form>;
}

function Menu({ label, items }: { label: string; items: [string, () => void, boolean][] }) {
  const [open, setOpen] = useState(false), box = useRef<HTMLDivElement>(null);
  useEffect(() => { if (!open) return; box.current?.querySelector<HTMLButtonElement>("[role=menuitem]:not(:disabled)")?.focus(); const out = (e: Event) => { if (!box.current?.contains(e.target as Node)) setOpen(false); }; addEventListener("pointerdown", out); return () => removeEventListener("pointerdown", out); }, [open]);
  const key = (e: React.KeyboardEvent) => {
    if (!open) return; const b = [...box.current!.querySelectorAll<HTMLButtonElement>("[role=menuitem]:not(:disabled)")], i = b.indexOf(document.activeElement as HTMLButtonElement);
    if (e.key === "ArrowDown" || e.key === "ArrowUp") { e.preventDefault(); b[(i + (e.key === "ArrowDown" ? 1 : b.length - 1)) % b.length]?.focus(); } else if (e.key === "Escape" || e.key === "Tab") { e.stopPropagation(); setOpen(false); box.current?.querySelector("button")?.focus(); }
  };
  return <div className="menu" ref={box} onKeyDown={key}><button className="dots" aria-label={label} aria-haspopup="menu" aria-expanded={open} onClick={() => setOpen(!open)}><span /><span /><span /></button>{open && <div role="menu">{items.map(([t, f, off]) => <button key={t} role="menuitem" disabled={off} onClick={() => { setOpen(false); f(); }}>{t}</button>)}</div>}</div>;
}

function Archive({ board }: { board: B }) {
  const { state } = useStore(), lists = Object.values(state.lists).filter(l => l.boardId === board.id), ids = new Set(lists.map(l => l.id));
  const gone = lists.filter(l => l.archived), cards = Object.values(state.cards).filter(c => c.archived && ids.has(c.listId));
  const back = (c: Card) => { const l = state.lists[c.listId], to = l && !l.archived ? l : listsOf(state, board.id)[0]; if (!to) return; const o = cardsOf(state, to.id); commit(`Restored ${c.title}`, place("cards", c, o, o.length, { archived: false, listId: to.id }), { boardId: board.id, cardId: c.id, toast: `Restored to ${to.title}` }); };
  const backList = (l: List) => { const o = listsOf(state, board.id); commit(`Restored the list ${l.title}`, place("lists", l, o, o.length, { archived: false }), { boardId: board.id, toast: `Restored ${l.title}` }); };
  return <div className="overlay"><main className="archive"><header><h1>Archive</h1><a className="btn" href={`#/b/${board.id}`}>Back to the board</a></header>
    {!gone.length && !cards.length && <p>Nothing is archived. Cards and lists you archive wait here, so nothing is lost.</p>}
    {gone.length > 0 && <><h2>Lists</h2><ul>{gone.map(l => <li key={l.id}><span>{l.title}</span><button className="btn" onClick={() => backList(l)}>Restore</button></li>)}</ul></>}
    {cards.length > 0 && <><h2>Cards</h2><ul>{cards.map(c => <li key={c.id}><span dir="auto">{c.title}</span><button className="btn" onClick={() => back(c)}>Restore</button><button className="btn" onClick={() => commit(`Deleted ${c.title}`, [{ table: "cards", id: c.id, before: c, after: null }], { boardId: board.id, toast: `Deleted ${c.title}` })}>Delete</button></li>)}</ul></>}
  </main></div>;
}
