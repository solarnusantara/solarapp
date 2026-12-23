import { describe, expect, it } from "vitest";
import { sameModel, withDefault } from "./ComponentPicker";
import type { ComponentSku } from "./types/local";

const sku = (id: string, model: string): ComponentSku =>
  ({ id, kind: "module", manufacturer: "LONGi", model, nameplate_w: 620, characterizations: [{ id: `${id}-a` }, { id: `${id}-b`, is_default: true }] }) as unknown as ComponentSku;

describe("prefilled equipment", () => {
  it("takes the one library entry with the project's model and its default characterization", () => {
    const hit = sameModel([sku("1", "LR8-66HGD-620M"), sku("2", "LR8 66HGD 620")], "LR8-66HGD-620");
    expect(hit?.id).toBe("2");
    expect(withDefault(hit).characterizationId).toBe("2-b");
  });
  it("leaves the choice open when two entries share the model or none matches", () => {
    expect(sameModel([sku("1", "X-1"), sku("2", "X1")], "X-1")).toBeNull();
    expect(sameModel([sku("1", "X-10")], "X-1")).toBeNull();
    expect(withDefault(null)).toEqual({ sku: null, characterizationId: "" });
  });
});
