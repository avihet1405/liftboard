import { expect, test, type BrowserContext, type Page } from "@playwright/test";

const open = async (p: Page, path = "#/b/sample") => { await p.goto("/" + path); await p.waitForSelector(".card, .overlay, .home, .missing"); };
const col = (p: Page, i: number) => p.locator("[data-list]").nth(i);
const titles = (p: Page, i: number) => col(p, i).locator(".card:visible .t").allTextContents();
const card = (p: Page, id: string) => p.locator(`[data-card="${id}"]:visible`);
const middle = async (p: Page, id: string) => { const b = (await card(p, id).boundingBox())!; return { x: b.x + b.width / 2, y: b.y + 14 }; };
async function drag(p: Page, id: string, to: { x: number; y: number }, drop = true) {
  const a = await middle(p, id); await p.mouse.move(a.x, a.y); await p.mouse.down(); await p.mouse.move(a.x + 8, a.y + 4, { steps: 3 }); await p.mouse.move(to.x, to.y, { steps: 12 }); await p.waitForTimeout(80);
  if (drop) await p.mouse.up();
}
/** What is really stored, without versions, for comparing two ways of doing the same thing. */
const stored = (p: Page) => p.evaluate(() => new Promise<string>(ok => {
  const r = indexedDB.open("liftboard"); r.onsuccess = () => { const q = r.result.transaction("cards").objectStore("cards").getAll(); q.onsuccess = () => { r.result.close(); ok(JSON.stringify(q.result.filter(c => !c.archived).sort((a, b) => (a.listId + a.rank < b.listId + b.rank ? -1 : 1)).map(c => [c.listId, c.rank, c.title]))); }; };
}));
const addList = async (p: Page, name: string) => { await p.getByLabel("Name of a new list").fill(name); await p.keyboard.press("Enter"); await expect(p.getByLabel(`${name} options`)).toBeVisible(); };

test("mouse: reorder inside a list and move to another", async ({ page: p }) => {
  await open(p); const c = await middle(p, "s0c3"); await drag(p, "s0c0", { x: c.x, y: c.y - 22 });
  await expect.poll(() => titles(p, 0)).toEqual(["Redirect the post", "Measure the new kitchen window", "Tell the bank and the dentist", "Book the van for Saturday", "Find a home for the big plant"]);
  await drag(p, "s0c1", await middle(p, "s1c1")); await expect.poll(async () => (await titles(p, 1))[1]).toBe("Redirect the post");
});
test("drop in an empty list", async ({ page: p }) => {
  await p.emulateMedia({ reducedMotion: "reduce" }); await open(p); await addList(p, "Empty"); const b = (await col(p, 4).locator(".cards").boundingBox())!;
  await drag(p, "s3c0", { x: b.x + 100, y: b.y + 20 }); await expect.poll(() => titles(p, 4)).toEqual(["Pick up the keys"]);
});
test("dropping a card on itself writes nothing", async ({ page: p }) => {
  await open(p); const before = await stored(p), a = await middle(p, "s0c1"); await drag(p, "s0c1", { x: a.x + 3, y: a.y + 3 }); expect(await stored(p)).toBe(before);
  await expect(p.getByRole("button", { name: "Undo" })).toBeDisabled(); await expect(p.locator("dialog")).toHaveCount(0);
});
test("Escape puts the card back while the button is still down", async ({ page: p }) => {
  await open(p); const before = await titles(p, 0); await drag(p, "s0c0", await middle(p, "s2c0"), false); await expect(p.locator(".ghost")).toBeVisible();
  await p.keyboard.press("Escape"); await expect(p.locator(".ghost")).toHaveCount(0); await p.mouse.up(); expect(await titles(p, 0)).toEqual(before); await expect(p.locator("dialog")).toHaveCount(0);
});
test("keyboard: lift, move, drop, and focus stays on the card", async ({ page: p }) => {
  await open(p); await p.keyboard.press("ArrowDown"); await expect(card(p, "s0c0")).toBeFocused(); await p.keyboard.press("Space"); await expect(p.locator(".spoken")).toContainText("lifted, 1 of 5");
  await p.keyboard.press("ArrowRight"); await p.keyboard.press("ArrowDown"); await expect(p.locator(".spoken")).toHaveText("Book the van for Saturday, 2 of 4 in This week."); await p.keyboard.press("Space");
  await expect.poll(async () => (await titles(p, 1))[1]).toBe("Book the van for Saturday"); await expect(card(p, "s0c0")).toBeFocused();
  await p.keyboard.press("Space"); await p.keyboard.press("ArrowLeft"); await p.keyboard.press("Escape"); await expect.poll(async () => (await titles(p, 1))[1]).toBe("Book the van for Saturday"); await expect(card(p, "s0c0")).toBeFocused();
});
test("mouse, touch and keyboard end in exactly the same data", async ({ browser }) => {
  const run = async (how: "mouse" | "touch" | "keys") => {
    const x = await browser.newContext({ viewport: { width: 1440, height: 900 }, hasTouch: how === "touch" }), p = await x.newPage(); await open(p); const to = await middle(p, "s1c1");
    if (how === "mouse") await drag(p, "s0c2", to);
    if (how === "keys") { await card(p, "s0c2").focus(); for (const k of ["Space", "ArrowRight", "ArrowUp", "Space"]) await p.keyboard.press(k); }
    if (how === "touch") {
      const s = await x.newCDPSession(p), a = await middle(p, "s0c2"), at = (q: { x: number; y: number }) => [{ x: q.x, y: q.y }];
      await s.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: at(a) }); await p.waitForTimeout(350);
      for (let i = 1; i <= 12; i++) await s.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: at({ x: a.x + ((to.x - a.x) * i) / 12, y: a.y + ((to.y - a.y) * i) / 12 }) });
      await p.waitForTimeout(80); await s.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
    }
    await expect.poll(async () => (await titles(p, 1))[1]).toBe("Measure the new kitchen window"); await p.waitForTimeout(100); const out = await stored(p); await x.close(); return out;
  };
  const mouse = await run("mouse"); expect(await run("touch")).toBe(mouse); expect(await run("keys")).toBe(mouse);
});
test("a quick swipe scrolls and never lifts", async ({ browser }) => {
  const x = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true }), p = await x.newPage(); await open(p); const s = await x.newCDPSession(p), a = await middle(p, "s0c1");
  await s.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [a] }); for (let i = 1; i < 9; i++) await s.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [{ x: a.x - i * 20, y: a.y }] });
  await expect(p.locator(".ghost")).toHaveCount(0); await s.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] }); await expect.poll(() => p.locator(".rail").evaluate(r => r.scrollLeft)).toBeGreaterThan(50); await x.close();
});

const two = async (c: BrowserContext) => { const a = await c.newPage(); await open(a); const b = await c.newPage(); await open(b); return [a, b]; };
test("a second tab archives the target list while the card is in the air", async ({ context }) => {
  const [a, b] = await two(context); await a.bringToFront(); await drag(a, "s0c0", await middle(a, "s2c0"), false); await expect(col(a, 2)).toHaveClass(/over/);
  await b.evaluate(() => (document.querySelector('[aria-label="Waiting for someone options"]') as HTMLElement).click()); await b.evaluate(() => ([...document.querySelectorAll("[role=menuitem]")].find(n => n.textContent === "Archive list") as HTMLElement).click());
  await expect(a.locator("[data-list]")).toHaveCount(3); await expect(a.locator(".spoken")).toContainText("removed in another tab"); await a.mouse.up();
  const all = (await Promise.all([0, 1, 2].map(i => titles(a, i)))).flat(); expect(all.filter(t => t === "Book the van for Saturday")).toHaveLength(1);
});
test("tabs stay in step, and undo refuses to overwrite the other tab", async ({ context }) => {
  const [a, b] = await two(context); const name = async (p: Page, t: string) => { await p.bringToFront(); await card(p, "s0c0").click(); await p.getByLabel("Title").fill(t); await p.keyboard.press("Enter"); await p.keyboard.press("Escape"); };
  await name(a, "Mine"); await expect(card(b, "s0c0")).toContainText("Mine"); await name(b, "Theirs"); await expect(card(a, "s0c0")).toContainText("Theirs");
  await a.bringToFront(); await a.getByRole("button", { name: "Undo", exact: true }).first().click(); await expect(a.locator(".toast")).toContainText("changed in another tab"); await expect(card(a, "s0c0")).toContainText("Theirs");
});
test("undo and redo still work after a reload", async ({ page: p }) => {
  await open(p); const before = await titles(p, 0); await card(p, "s0c0").focus(); for (const k of ["Space", "ArrowRight", "Space"]) await p.keyboard.press(k); await expect.poll(async () => (await titles(p, 0)).length).toBe(4); await p.waitForTimeout(100);
  await p.reload(); await p.waitForSelector(".card"); await p.keyboard.press("ControlOrMeta+z"); await expect.poll(() => titles(p, 0)).toEqual(before); await p.keyboard.press("ControlOrMeta+Shift+z"); await expect.poll(async () => (await titles(p, 1)).length).toBe(4);
});
test("unfinished text comes back after a reload", async ({ page: p }) => {
  await open(p); await col(p, 0).getByText("Add a card").click(); await p.getByLabel("New card in To do").fill("Half a thou"); await p.reload(); await p.waitForSelector(".card"); await col(p, 0).getByText("Add a card").click(); await expect(p.getByLabel("New card in To do")).toHaveValue("Half a thou");
});
test("archive from the keyboard, then bring it back", async ({ page: p }) => {
  await open(p); await card(p, "s0c1").focus(); await p.keyboard.press("Delete"); await expect(card(p, "s0c1")).toHaveCount(0); await expect(card(p, "s0c2")).toBeFocused();
  await p.getByRole("link", { name: "Archive" }).click(); await p.locator(".archive li", { hasText: "Redirect the post" }).getByText("Restore").click(); await p.getByText("Back to the board").click(); await expect(card(p, "s0c1")).toBeVisible();
});
test("old links: an archived card opens, an unknown card or board explains itself", async ({ page: p }) => {
  await open(p); await card(p, "s0c1").focus(); await p.keyboard.press("Delete"); await open(p, "#/b/sample/c/s0c1"); await expect(p.locator("dialog")).toContainText("This card is archived"); await p.getByText("Restore it").click(); await p.keyboard.press("Escape"); await expect(card(p, "s0c1")).toBeVisible();
  await open(p, "#/b/sample/c/nope"); await expect(p.getByRole("heading", { name: "This card isn’t here" })).toBeVisible(); await open(p, "#/b/nope"); await expect(p.getByRole("heading", { name: "This board isn’t here" })).toBeVisible();
});
test("card window: back button closes it and focus returns to the card", async ({ page: p }) => {
  await open(p); await card(p, "s1c0").focus(); await p.keyboard.press("Enter"); await expect(p.locator("dialog")).toBeVisible(); await p.keyboard.press("Escape"); await expect(p.locator("dialog")).toHaveCount(0); await expect(card(p, "s1c0")).toBeFocused();
  await card(p, "s1c0").click(); await expect(p.locator("dialog")).toBeVisible(); await p.goBack(); await expect(p.locator("dialog")).toHaveCount(0);
});
test("500 cards in one list: a drag stays smooth and lands right", async ({ page: p }) => {
  await open(p); await p.evaluate(() => new Promise<void>(ok => { const r = indexedDB.open("liftboard"); r.onsuccess = () => { const t = r.result.transaction("cards", "readwrite"); for (let i = 0; i < 500; i++) t.objectStore("cards").put({ id: `x${i}`, listId: "s0", title: `Card ${i}`, body: "", due: null, labels: [], checks: [], archived: false, v: 1, w: "t", rank: "x" + String(i + 1000) + "V" }); t.oncomplete = () => { r.result.close(); ok(); }; }; }));
  await p.reload(); await p.waitForSelector('[data-card="x499"]'); await p.evaluate(() => { const w = window as unknown as { slow: number[] }; w.slow = []; let last = performance.now(); const f = (n: number) => { w.slow.push(n - last); last = n; requestAnimationFrame(f); }; requestAnimationFrame(f); });
  await drag(p, "s1c0", await middle(p, "s0c2")); await expect.poll(async () => (await titles(p, 0))[2]).toBe("Pack the books, small boxes only");
  const slow = await p.evaluate(() => (window as unknown as { slow: number[] }).slow.sort((a, b) => a - b)); const p95 = slow[Math.floor(slow.length * 0.95)]; console.log(`500 cards: ${slow.length} frames, 95% under ${p95.toFixed(1)} ms`); expect(p95).toBeLessThan(50);
});
test("phone width, long words, right-to-left and 200% text never push the page sideways", async ({ browser }) => {
  const x = await browser.newContext({ viewport: { width: 390, height: 844 } }), p = await x.newPage(); await open(p); await p.addStyleTag({ content: ":root { font-size: 30px !important }" });
  for (const t of ["Donaudampfschifffahrtselektrizitätenhauptbetriebswerkbauunterbeamtengesellschaft", "احجز الشاحنة ليوم السبت"]) { await p.keyboard.press("n"); await p.locator(".composer textarea").fill(t); await p.keyboard.press("Enter"); await p.keyboard.press("Escape"); }
  expect(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth && [...document.querySelectorAll(".card")].every(c => c.scrollWidth <= c.clientWidth + 1))).toBe(true); await x.close();
});
test("storage switched off: the board works and says it will not be kept", async ({ page: p }) => {
  await p.addInitScript(() => { Object.defineProperty(window, "indexedDB", { value: { open: () => { throw new Error("off"); } } }); }); await open(p); await expect(p.getByRole("alert")).toContainText("not letting the board save"); await card(p, "s0c0").focus(); for (const k of ["Space", "ArrowRight", "Space"]) await p.keyboard.press(k); await expect.poll(async () => (await titles(p, 1)).length).toBe(4);
});
