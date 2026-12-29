import { spread } from "./rank.ts";
import { add, type Card, type Change } from "./model.ts";

export const LABELS = [["red", "Urgent"], ["amber", "Waiting"], ["green", "Easy"], ["blue", "Phone call"], ["violet", "Costs money"]] as const;

const day = (n: number) => { const d = new Date(); d.setDate(d.getDate() + n); return iso(d); };
export const iso = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;

/** Fixed ids, so two tabs opened on the first visit agree on one sample board. */
export function sample(): Change[] {
  const lists: [string, Partial<Card>[]][] = [
    ["To do", [
      { title: "Book the van for Saturday", labels: ["blue", "violet"], due: day(2), body: "Ask for one with a tail lift. The sofa is 212 cm long." },
      { title: "Redirect the post", labels: ["green"], due: day(4) },
      { title: "Measure the new kitchen window", body: "Width at the top and at the bottom. Old houses are never square." },
      { title: "Tell the bank and the dentist" },
      { title: "Find a home for the big plant", labels: ["amber"] },
    ]],
    ["This week", [
      { title: "Pack the books, small boxes only", due: day(0), checks: [["Hall shelf", true], ["Bedroom", true], ["Cookbooks", false], ["Everything lent to us", false]].map(([text, done], i) => ({ id: `k${i}`, text: text as string, done: done as boolean })) },
      { title: "Cancel the internet at the old flat", labels: ["red", "blue"], due: day(-1) },
      { title: "Photograph the meters", labels: ["green"] },
    ]],
    ["Waiting for someone", [{ title: "Landlord to confirm the deposit", labels: ["amber"], body: "Sent the letter and the photos." }]],
    ["Done", [{ title: "Pick up the keys" }, { title: "Borrow a drill" }]],
  ];
  const lr = spread(lists.length), out: Change[] = [add("boards", { id: "sample", title: "Moving house", rank: "V", archived: false })];
  lists.forEach(([title, cards], i) => {
    out.push(add("lists", { id: `s${i}`, boardId: "sample", title, rank: lr[i], archived: false }));
    const cr = spread(cards.length);
    cards.forEach((c, j) => out.push(add("cards", { id: `s${i}c${j}`, listId: `s${i}`, title: "", body: "", due: null, labels: [], checks: [], archived: false, ...c, rank: cr[j] })));
  });
  return out;
}
