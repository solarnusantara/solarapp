// There is one interface. Links and browsers that still ask for the old one (`?ui=v1`) open this one.
export type UiVersion = "v1" | "v2";

export const readUi = (): UiVersion => "v2";
