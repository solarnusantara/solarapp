import type { LoadFile } from "./load";
export const HOURS_TEST = 8760;
/** Sun between 6 and 18, highest at noon. */
export const bell = (peak: number) => Array.from({ length: HOURS_TEST }, (_, i) => Math.max(0, peak * Math.sin(((i % 24) - 6) / 12 * Math.PI)));
/** A building that draws the same power all year. */
export const building = (kw: number) => ({ utcOffsetH: 7, hourly: Array.from({ length: HOURS_TEST }, () => kw) }) as unknown as LoadFile;
