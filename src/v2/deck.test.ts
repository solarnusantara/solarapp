import { expect, it } from "vitest";
import { deckMissing } from "./DeckScreen";

it("asks a proposal only for what the project does not have", () => {
  expect(deckMissing(578, true)).toMatchObject({ to: "energy", button: "Buka Energi" });
  expect(deckMissing(578, false)).toMatchObject({ to: "location" });
  expect(deckMissing(0, true)).toMatchObject({ to: "layout" });
});
