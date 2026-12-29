# Liftboard

A kanban board you can run by mouse, by touch or by keyboard alone. It saves in your browser, keeps two open tabs in step, and never loses a move.

**Try it:** https://avihet1405.github.io/liftboard/

This is a practice build for the Clone Hackathon (haX.baby). It works out the hardest part of my Round 1 proposal, moving a card, before the final. It is its own design: no code, styles or assets come from any other board app.

## How a move works

Mouse, touch and keyboard all drive one small state machine (`src/drag.ts`): idle, lifted, then dropped or put back. The board draws whatever the machine says, so all three ways end in the same data. A test compares the stored rows.

| Part | File | Idea |
|---|---|---|
| Order | `src/rank.ts` | A short text key between two neighbours. Moving a card writes one row |
| Commands | `src/model.ts` | A command is a set of rows before and after, so undo is the same set turned round |
| Storage and tabs | `src/store.ts`, `src/db.ts` | IndexedDB on every command. Tabs talk over BroadcastChannel. The newer version wins, and a tie is settled the same way in both tabs |
| Drag | `src/drag.ts`, `src/Board.tsx` | One machine, three inputs, a live region that says where the card is |

Undo survives a reload. If another tab has changed the same card since, undo says so and leaves it alone.

## Keyboard

Arrow keys move between cards. Space lifts a card, arrows move it, Space drops it, Escape puts it back. Enter opens a card, N adds one, Delete archives it, / searches, Ctrl or ⌘ Z undoes. Press ? to see the list.

## Run it

```
npm install
npm run dev
npm run unit     # 9 logic tests, including 20,000 random inserts
npx playwright install chromium && npm run e2e   # 17 browser tests
```

The browser tests cover: dropping in an empty list, dropping a card on itself, Escape with the button still down, a second tab archiving the target list with a card in the air, 500 cards in one list, undo after a reload, storage switched off, long words, right-to-left titles and phone width.

## Limits

Boards live in one browser; there are no accounts or sharing. Lists move from their menu, not by dragging. Tested in Chromium only.

## AI use

Built with Claude (Anthropic) as the coding assistant: it wrote the code, the tests and this page, working for Het Modi. Font: Instrument Sans (SIL Open Font License). Code: MIT.
