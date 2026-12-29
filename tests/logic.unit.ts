import test from "node:test";
import assert from "node:assert/strict";
import { between, spread } from "../src/rank.ts";
import { add, apply, cardsOf, edit, empty, fits, invert, place, type Card, type State } from "../src/model.ts";
import { idle, move, moved, type Drag, type Shape } from "../src/drag.ts";

const card = (id: string, rank: string, listId = "L"): Card => ({ id, rank, listId, title: id, body: "", due: null, labels: [], checks: [], archived: false });

test("a key always lands between its neighbours, 20,000 random inserts", () => {
  let seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const keys: string[] = [];
  for (let i = 0; i < 20000; i++) {
    const at = Math.floor(rnd() * (keys.length + 1)), lo = keys[at - 1] ?? null, hi = keys[at] ?? null, k = between(lo, hi);
    assert.ok((lo === null || lo < k) && (hi === null || k < hi), `${lo} < ${k} < ${hi}`);
    assert.ok(!k.endsWith("0")); keys.splice(at, 0, k);
  }
  assert.ok(Math.max(...keys.map(k => k.length)) < 24);
});
test("always inserting at the top or in one gap keeps working", () => {
  let top = between(null, null); for (let i = 0; i < 500; i++) { const k = between(null, top); assert.ok(k < top); top = k; }
  let lo = "V"; const hi = "W"; for (let i = 0; i < 500; i++) { const k = between(lo, hi); assert.ok(lo < k && k < hi); lo = k; }
});
test("500 cards added in a row keep short keys", () => { const k = spread(500); assert.deepEqual([...k].sort(), k); assert.ok(k.at(-1)!.length <= 10); });

test("moving a card changes one row", () => {
  const cs = ["a", "b", "c", "d"].map((id, i) => card(id, spread(4)[i])); let s: State = apply(empty(), cs.map(c => add("cards", c)));
  const ch = place("cards", cs[3], cs.slice(0, 3), 1); assert.equal(ch.length, 1); s = apply(s, ch);
  assert.deepEqual(cardsOf(s, "L").map(c => c.id), ["a", "d", "b", "c"]);
  assert.deepEqual(cardsOf(apply(s, invert(ch)), "L").map(c => c.id), ["a", "b", "c", "d"]);
});
test("equal keys from two tabs are repaired by the next move between them", () => {
  const cs = [card("a", "V"), card("b", "V"), card("c", "W")]; let s = apply(empty(), cs.map(c => add("cards", c)));
  s = apply(s, place("cards", cs[2], cs.slice(0, 2), 1)); assert.deepEqual(cardsOf(s, "L").map(c => c.id), ["a", "c", "b"]);
});
test("undo is refused once another tab has edited the same card", () => {
  const a = card("a", "V"); let s = apply(empty(), [add("cards", a)]); const ch = [edit("cards", a, { title: "mine" })]; s = apply(s, ch);
  assert.ok(fits(s, invert(ch))); s = apply(s, [edit("cards", s.cards.a, { title: "theirs" })]); assert.ok(!fits(s, invert(ch)));
});

const shape: Shape = [{ id: "A", cards: ["1", "2"] }, { id: "B", cards: [] }, { id: "C", cards: ["5"] }];
const lift = () => move(idle, { type: "lift", via: "keys", cardId: "x", from: { listId: "A", index: 1 } }, shape);
const over = (d: Drag) => (d.phase === "lifted" ? `${d.over.listId}${d.over.index}` : "idle");
test("keys: stay inside the list, cross to an empty list, stop at the edge", () => {
  let d = lift(); for (let i = 0; i < 5; i++) d = move(d, { type: "step", dir: "down" }, shape); assert.equal(over(d), "A2");
  d = move(d, { type: "step", dir: "right" }, shape); assert.equal(over(d), "B0"); d = move(d, { type: "step", dir: "right" }, shape); assert.equal(over(d), "C0");
  assert.equal(over(move(d, { type: "step", dir: "right" }, shape)), "C0");
});
test("a second lift is ignored, ending returns to idle, dropping on itself is no move", () => {
  const d = lift(); assert.equal(move(d, { type: "lift", via: "pointer", cardId: "y", from: { listId: "C", index: 0 } }, shape), d);
  assert.equal(moved(d), false); assert.equal(move(d, { type: "end" }, shape), idle);
});
test("target list disappears: the card goes home; home gone too: idle; card gone: idle", () => {
  const d = move(lift(), { type: "over", spot: { listId: "C", index: 1 } }, shape); assert.equal(over(d), "C1");
  assert.equal(over(move(d, { type: "changed", cardAlive: true }, shape.slice(0, 2))), "A1");
  assert.equal(over(move(d, { type: "changed", cardAlive: true }, [shape[1]])), "idle");
  assert.equal(over(move(d, { type: "changed", cardAlive: false }, shape)), "idle");
});
