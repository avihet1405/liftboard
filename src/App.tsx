import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { Board } from "./Board.tsx";
import { add, boardsOf, cardsOf, edit, listsOf, place, uid, type Board as B } from "./model.ts";
import { spread } from "./rank.ts";
import { commit, current, holdToast, redo, releaseToast, undo, useStore } from "./store.ts";

/** Routes live in the address, so links and the back button work: #/  #/b/ID  #/b/ID/c/CARD  #/b/ID/archive */
export const go = (path: string) => { location.hash = path; };
const useHash = () => useSyncExternalStore(f => (addEventListener("hashchange", f), () => removeEventListener("hashchange", f)), () => location.hash.slice(1) || "/");
export const typing = (t: EventTarget | null) => t instanceof HTMLElement && !!t.closest("input, textarea, select, [contenteditable]");

export function App() {
  const path = useHash(), { ready, state, storage } = useStore(), [help, setHelp] = useState(false);
  const [, kind, id, sub, card] = path.split("/"), board = kind === "b" ? state.boards[id] : undefined;
  useEffect(() => { document.title = board ? `${board.title} · Liftboard` : "Liftboard"; }, [board]);
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (typing(e.target)) return;
      if ((e.metaKey || e.ctrlKey) && !e.altKey && e.key.toLowerCase() === "z") { e.preventDefault(); e.shiftKey ? redo() : undo(); }
      else if (e.key === "?" && !document.querySelector("dialog[open]")) { e.preventDefault(); setHelp(true); }
    };
    addEventListener("keydown", key); return () => removeEventListener("keydown", key);
  }, []);
  return <>
    {storage === "failed" && <p className="alarm" role="alert">This browser is not letting the board save. It works, but it will be gone when you close the tab.</p>}
    {!ready ? <p className="wait" role="status">Opening your boards…</p>
      : kind !== "b" ? <Boards />
      : !board || board.archived ? <Missing what="board" />
      : <Board key={board.id} board={board} cardId={sub === "c" ? card : undefined} archive={sub === "archive"} onHelp={() => setHelp(true)} />}
    <Toaster />
    {help && <Help onClose={() => setHelp(false)} />}
  </>;
}

export function Missing({ what }: { what: string }) {
  return <main className="missing"><h1>This {what} isn’t here</h1><p>It may have been removed, or the link was made on another device. Boards are stored only in the browser that made them.</p><a className="btn main" href="#/">See all boards</a></main>;
}

function Boards() {
  const { state } = useStore(), boards = boardsOf(state), [title, setTitle] = useState("");
  const create = () => {
    const t = title.trim(); if (!t) return;
    const b: B = { id: uid(), title: t, rank: place("boards", { id: "", title: "", rank: "", archived: false }, boards, boards.length)[0].after!.rank, archived: false }, r = spread(3);
    commit(`Made the board ${t}`, [add("boards", b), ...["To do", "Doing", "Done"].map((n, i) => add("lists", { id: uid() + i, boardId: b.id, title: n, rank: r[i], archived: false }))], { boardId: b.id });
    setTitle(""); go(`/b/${b.id}`);
  };
  return <main className="home">
    <h1>Liftboard</h1>
    <p className="lead">A kanban board you can run by mouse, by touch or by keyboard alone.</p>
    <ul className="boards">
      {boards.map(b => { const ls = listsOf(state, b.id), n = ls.reduce((a, l) => a + cardsOf(state, l.id).length, 0); return <li key={b.id}>
        <a href={`#/b/${b.id}`}><span className="mini" aria-hidden="true">{ls.slice(0, 6).map(l => <i key={l.id} style={{ height: 8 + Math.min(cardsOf(state, l.id).length, 7) * 6 }} />)}</span><b>{b.title}</b><span>{n} {n === 1 ? "card" : "cards"}</span></a>
      </li>; })}
    </ul>
    {!boards.length && <p>No boards yet. Name your first one below.</p>}
    <form className="make" onSubmit={e => { e.preventDefault(); create(); }}>
      <label htmlFor="nb">New board</label>
      <div><input id="nb" value={title} onChange={e => setTitle(e.target.value)} placeholder="Name, for example Garden" maxLength={120} /><button className="btn main" disabled={!title.trim()}>Make it</button></div>
    </form>
    <p className="foot">Everything stays in this browser. A practice build for the Clone Hackathon by Het Modi, made with Claude. <a href="https://github.com/avihet1405/liftboard">Source and tests</a></p>
  </main>;
}

function Toaster() {
  const { toast } = useStore();
  return <div className="toasts" role="status" aria-live="polite" onPointerEnter={holdToast} onPointerLeave={releaseToast}>
    {toast && <div className="toast" key={toast.id}><span>{toast.text}</span>{toast.undo && <button onClick={() => undo()}>Undo</button>}</div>}
  </div>;
}

export function Dialog({ label, className, onClose, children }: { label: string; className?: string; onClose: () => void; children: React.ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => { const d = ref.current!, back = document.activeElement as HTMLElement | null; if (!d.open) d.showModal(); d.focus(); return () => { d.close(); back?.focus?.(); }; }, []);
  return <dialog ref={ref} tabIndex={-1} className={className} aria-label={label} onCancel={e => { e.preventDefault(); onClose(); }} onPointerDown={e => { if (e.target === ref.current) onClose(); }}><div className="sheet">{children}</div></dialog>;
}

const KEYS: [string, string][] = [["Arrow keys", "Move between cards"], ["Space", "Lift a card, then drop it"], ["Arrow keys while lifted", "Move the card, also to another list"], ["Escape", "Put a lifted card back, or close"], ["Enter", "Open a card"], ["N", "New card in this list"], ["Delete", "Archive a card"], ["/", "Find cards"], ["Ctrl or ⌘ Z", "Undo. Add Shift to redo"], ["?", "This list"]];
function Help({ onClose }: { onClose: () => void }) {
  return <Dialog label="Keyboard shortcuts" className="help" onClose={onClose}><header><h2>Keyboard</h2><button className="btn" onClick={onClose}>Close</button></header>
    <dl>{KEYS.map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl><p>On a phone, hold a card for a moment to lift it.</p></Dialog>;
}

export const rename = (table: "boards" | "lists", id: string, title: string) => {
  const row = current()[table][id], t = title.trim(); if (!row || !t || t === row.title) return;
  commit(`Renamed ${row.title} to ${t}`, [edit(table, row as B, { title: t })], { boardId: table === "boards" ? id : undefined });
};
