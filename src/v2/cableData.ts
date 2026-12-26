// Outer diameters, from maker datasheets only. A cable or size that is not listed has no diameter here and the
// tray fill asks for it.
export const DC_OD_SOURCE = "Eland Cables, datasheet H1Z2Z2-K (E6S)";
/** Single core solar cable, nominal overall diameter in mm by cross section. */
export const DC_OD: Record<number, number> = { 4: 5.6, 6: 6.1, 10: 7.1, 16: 8.5, 25: 10.4, 35: 11.5, 50: 13.7, 70: 15.8, 95: 17.3, 120: 19.1, 150: 21.4, 240: 27.3 };
export const NYY_OD_SOURCE = "Helukabel, datasheet NYY-J / NYY-O 0,6/1 kV (14.06.2024)";
/** NYY copper, outer diameter in mm: cores, then cross section. */
export const NYY_OD: Record<1 | 2 | 3 | 4, Record<number, number>> = {
  1: { 4: 8.1, 6: 8.6, 10: 10, 16: 11, 25: 13.7, 35: 14.5, 50: 16, 70: 17.5, 95: 19, 120: 20.5, 150: 22.5, 185: 25, 240: 28 },
  2: { 4: 14, 6: 15, 10: 16.5, 16: 18.5, 25: 20.5, 35: 24.1 },
  3: { 4: 14, 6: 15, 10: 17, 16: 19, 25: 24, 35: 25, 50: 28.4, 70: 30, 95: 34.5, 120: 37, 150: 36.5, 185: 41.5, 240: 51 },
  4: { 4: 16, 6: 16.5, 10: 18.5, 16: 20.3, 25: 24.5, 35: 23.5, 50: 27, 70: 34, 95: 35.5, 120: 39, 150: 42.5, 185: 48.5, 240: 53.5 },
};
