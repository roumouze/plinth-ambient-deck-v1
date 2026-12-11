/**
 * Track catalog & theme metadata for PLINTH's 4 ambient pressings.
 */
export const TRACKS = [
  {
    id: "kyoto-rain",
    number: "01",
    title: "KYOTO RAIN",
    subtitle: "02:14 AM · EAVES & RHODES",
    code: "01 // KYOTO RAIN (02:14 AM)",
    theme: "kyoto-rain",
    labelBg: "#2b251e",
    labelFg: "#f2dec4",
    accentColor: "#d97706",
    vinylTint: "#0d0f12",
  },
  {
    id: "late-shift-subway",
    number: "02",
    title: "LATE SHIFT SUBWAY",
    subtitle: "CAR 04 · RAIL & CHIMES",
    code: "02 // LATE SHIFT SUBWAY",
    theme: "late-shift-subway",
    labelBg: "#dc2626",
    labelFg: "#f7f5f0",
    accentColor: "#dc2626",
    vinylTint: "#121316",
  },
  {
    id: "desert-observatory",
    number: "03",
    title: "DESERT OBSERVATORY",
    subtitle: "DOME 03 · WIND & KALIMBA",
    code: "03 // DESERT OBSERVATORY",
    theme: "desert-observatory",
    labelBg: "#e2a86b",
    labelFg: "#1a1311",
    accentColor: "#e2a86b",
    vinylTint: "#14100e",
  },
  {
    id: "analog-library",
    number: "04",
    title: "ANALOG LIBRARY",
    subtitle: "HEARTH · FELT PIANO",
    code: "04 // ANALOG LIBRARY",
    theme: "analog-library",
    labelBg: "#d6d3c4",
    labelFg: "#111714",
    accentColor: "#d6d3c4",
    vinylTint: "#0e1210",
  },
];

export function getTrackById(id) {
  return TRACKS.find((t) => t.id === id) || null;
}
