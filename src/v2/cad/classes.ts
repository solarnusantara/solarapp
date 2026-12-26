/** Capacity classes of Permen ESDM 2/2024, annex II, B.6: <10, 10-100, 100-500, 500-3000, >3000 kWp. */
export const capacityClass = (kwp: number): number => (kwp < 10 ? 0 : kwp <= 100 ? 1 : kwp <= 500 ? 2 : kwp <= 3000 ? 3 : 4);
