import { useEffect, useState } from "react";
import { Dialog } from "./App.tsx";
import { readLog } from "./db.ts";
import { cardsOf, edit, place, uid, type Card, type Command, type List } from "./model.ts";
import { LABELS } from "./sample.ts";
import { commit, current, drafts } from "./store.ts";

/** Text that is kept while you type and becomes one undo step when you leave the field. */
function Field({ id, value, label, rows, single, onSave }: { id: string; value: string; label: string; rows: number; single?: boolean; onSave: (t: string) => void }) {
  const [t, setT] = useState(() => drafts.get(id) ?? value), [kept] = useState(() => { const d = drafts.get(id); return d !== null && d !== value; }), [busy, setBusy] = useState(false);
  useEffect(() => { if (!busy && drafts.get(id) === null) setT(value); }, [value, busy, id]);
  const save = () => { setBusy(false); const v = single ? t.replace(/\s+/g, " ").trim() : t.trimEnd(); if (single && !v) setT(value); else if (v !== value) onSave(v); drafts.set(id, null); };
  return <label className={"field" + (single ? " head" : "")}><span>{label}{kept && <em> · unfinished text brought back</em>}</span><textarea value={t} rows={rows} dir="auto" maxLength={single ? 500 : 20000} onFocus={() => setBusy(true)} onChange={e => { setT(e.target.value); drafts.set(id, e.target.value); }} onBlur={save} onKeyDown={e => { if (single && e.key === "Enter") { e.preventDefault(); e.currentTarget.blur(); } }} /></label>;
}

export function CardDialog({ card, lists, boardId, onClose }: { card: Card; lists: List[]; boardId: string; onClose: () => void }) {
  const [log, setLog] = useState<Command[]>([]), [step, setStep] = useState("");
  useEffect(() => { const t = setTimeout(() => readLog(card.id).then(setLog, () => {}), 60); return () => clearTimeout(t); }, [card]);
  const change = (label: string, patch: Partial<Card>, toast?: string) => { const c = current().cards[card.id]; if (c) commit(label, [edit("cards", c, patch)], { boardId, cardId: c.id, toast }); };
  const send = (id: string) => { const l = lists.find(x => x.id === id), c = current().cards[card.id]; if (!l || !c || c.listId === id) return; const o = cardsOf(current(), id); commit(`Moved ${c.title} to ${l.title}`, place("cards", c, o, o.length, { listId: id }), { boardId, cardId: c.id }); };
  const done = card.checks.filter(k => k.done).length;
  return <Dialog label={card.title} className="cardbox" onClose={() => { (document.activeElement as HTMLElement | null)?.blur(); onClose(); }}>
    <header><Field id={`${card.id}:title`} value={card.title} label="Title" rows={1} single onSave={t => change(`Renamed ${card.title}`, { title: t })} /><button className="btn" onClick={onClose}>Close</button></header>
    {card.archived && <p className="alarm">This card is archived. <button className="btn" onClick={() => change(`Restored ${card.title}`, { archived: false })}>Restore it</button></p>}
    <div className="two">
      <label className="field"><span>List</span><select value={card.listId} onChange={e => send(e.target.value)}>{!lists.some(l => l.id === card.listId) && <option value={card.listId}>An archived list</option>}{lists.map(l => <option key={l.id} value={l.id}>{l.title}</option>)}</select></label>
      <label className="field"><span>Due</span><input type="date" value={card.due ?? ""} onChange={e => change(e.target.value ? `Set a date on ${card.title}` : `Removed the date from ${card.title}`, { due: e.target.value || null })} /></label>
    </div>
    <fieldset><legend>Labels</legend><div className="labels">{LABELS.map(([k, name]) => { const on = card.labels.includes(k); return <button key={k} type="button" className={`tag ${k}`} aria-pressed={on} onClick={() => change(`${on ? "Removed" : "Added"} the label ${name}`, { labels: LABELS.map(x => x[0]).filter(x => (x === k ? !on : card.labels.includes(x))) })}>{name}</button>; })}</div></fieldset>
    <Field id={`${card.id}:body`} value={card.body} label="Notes" rows={4} onSave={t => change(`Edited the notes of ${card.title}`, { body: t })} />
    <fieldset><legend>Steps{card.checks.length > 0 && `, ${done} of ${card.checks.length} done`}</legend>
      <ul className="steps">{card.checks.map(k => <li key={k.id}><label><input type="checkbox" checked={k.done} onChange={() => change(`${k.done ? "Unticked" : "Ticked"} ${k.text}`, { checks: card.checks.map(x => (x.id === k.id ? { ...x, done: !x.done } : x)) })} /><span dir="auto">{k.text}</span></label><button className="btn" aria-label={`Remove step ${k.text}`} onClick={() => change(`Removed the step ${k.text}`, { checks: card.checks.filter(x => x.id !== k.id) }, "Step removed")}>Remove</button></li>)}</ul>
      <form onSubmit={e => { e.preventDefault(); if (step.trim()) { change(`Added the step ${step.trim()}`, { checks: [...card.checks, { id: uid(), text: step.trim(), done: false }] }); setStep(""); } }}><input value={step} onChange={e => setStep(e.target.value)} placeholder="Add a step" aria-label="New step" maxLength={300} />{step.trim() && <button className="btn main">Add</button>}</form></fieldset>
    {log.length > 0 && <details><summary>History, {log.length} {log.length === 1 ? "change" : "changes"}</summary><ol className="log">{log.slice(0, 50).map(c => <li key={c.id}><span dir="auto">{c.label}</span><time>{new Date(c.at).toLocaleString(undefined, { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })}</time></li>)}</ol></details>}
    {!card.archived && <footer><button className="btn" onClick={() => { change(`Archived ${card.title}`, { archived: true }, `Archived ${card.title}`); onClose(); }}>Archive this card</button></footer>}
  </Dialog>;
}
