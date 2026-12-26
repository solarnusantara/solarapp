import { beforeEach, expect, it, vi } from "vitest";
import { readShelf, shelved, toggleStar, used } from "./favourites";

beforeEach(() => { const m = new Map<string, string>(); vi.stubGlobal("localStorage", { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v), removeItem: (k: string) => void m.delete(k) }); });
const c = (id: string) => ({ id, model: `model ${id}` });

it("puts marked components first, then the last picked, then the rest", () => {
  used("module", c("d")); used("module", c("c")); toggleStar("module", c("e")); toggleStar("module", c("c"));
  expect(shelved(["a", "b", "c", "d", "e"].map(c), readShelf("module")).map((x) => x.id)).toEqual(["e", "c", "d", "a", "b"]);
  toggleStar("module", c("e"));
  expect(readShelf("module").star.map((x) => x.id)).toEqual(["c"]);
  expect(readShelf("inverter")).toEqual({ star: [], recent: [] });
});
it("keeps five and survives broken storage", () => {
  for (const x of "abcdefg") used("module", c(x));
  expect(readShelf("module").recent.map((x) => x.id)).toEqual(["g", "f", "e", "d", "c"]);
  localStorage.setItem("sonus-pilihan-module", "{oops"); expect(readShelf("module")).toEqual({ star: [], recent: [] });
});
