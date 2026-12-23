import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { diff } from "../collab/ops";
import { DeckViewContext, SlideView, T, elementsOf } from "./DeckElements";
import { cleanEdit, designOnly, editsOf, mergeEdit, staleEdits } from "./deckEdits";

const slides = (price: string) => [{ key: "price", title: "Harga", body: <><T id="price" live at={[0, 0, 100]} text={price} /><T id="label" at={[0, 0, 100]} text="NILAI" /></> }];
const show = (edits: object, price = "RP 1") => renderToStaticMarkup(<DeckViewContext.Provider value={{ edits: editsOf(edits), fileSrc: (f) => `/f/${f}`, editing: null, done: () => undefined }}><SlideView slide="price">{slides(price)[0].body}</SlideView></DeckViewContext.Provider>);

describe("changes on the proposal slides", () => {
  it("keeps following the project when only the look was changed", () => {
    const edits = { "price/price": mergeEdit(undefined, { x: 40, size: 30 }, "RP 1")! };
    expect(show(edits, "RP 2")).toContain("RP 2");
    expect(show(edits, "RP 2")).toContain("left:40px");
    expect(staleEdits(edits, elementsOf(slides("RP 2")))).toEqual([]);
  });
  it("reports typed text once the project's own value moves on", () => {
    const edits = { "price/price": mergeEdit(undefined, { text: "RP 9" }, "RP 1")! };
    expect(staleEdits(edits, elementsOf(slides("RP 1")))).toEqual([]);
    expect(staleEdits(edits, elementsOf(slides("RP 2")))).toEqual(["price/price"]);
  });
  it("forgets a text edit when the automatic text is typed back", () => {
    expect(mergeEdit({ text: "RP 9", from: "RP 1" }, { text: "RP 1" }, "RP 1")).toBeNull();
    expect(mergeEdit({ text: "RP 9", from: "RP 1", x: 5 }, { text: "RP 1" }, "RP 1")).toEqual({ x: 5 });
  });
  it("never carries another project's price, client or capacity along with its look", () => {
    const theirs = { "price/price": { text: "RP 9", from: "RP 1", size: 30 }, "price/label": { text: "HARGA", from: "NILAI" }, "price/add-1a2b3c4d": { kind: "text" as const, text: "Promo" }, "gone/x": { x: 3 } };
    expect(designOnly(theirs, elementsOf(slides("RP 2")))).toEqual({ "price/price": { size: 30 }, "price/label": { text: "HARGA", from: "NILAI" }, "price/add-1a2b3c4d": { kind: "text", text: "Promo" } });
  });
  it("lets nothing unsafe from the shared document onto the slide", () => {
    expect(cleanEdit({ src: "https://x.test/a.png", color: "red;background:url(x)", x: "9", size: 9999, onclick: "x" })).toEqual({ size: 200 });
    expect(editsOf({ "bad key": { x: 1 }, "price/label": {} })).toEqual({});
    expect(show({ "price/label": { text: "<img src=x onerror=alert(1)>" } })).not.toContain("<img");
  });
  it("saves each element separately, so two people can work on one deck", () => {
    expect(diff({ deckEdits: { "price/label": { x: 1 } } }, { deckEdits: { "price/label": { x: 1 }, "price/price": { x: 2 } } })).toEqual([{ p: ["deckEdits", "price/price"], v: { x: 2 } }]);
  });
  it("refuses two elements with one name", () => {
    expect(() => elementsOf([{ key: "a", title: "", body: <><T id="t" at={[0, 0, 1]} text="1" /><T id="t" at={[0, 0, 1]} text="2" /></> }])).toThrow();
  });
});
