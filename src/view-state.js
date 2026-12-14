export const $ = (id) => document.getElementById(id);
// Presentation-only values never participate in authoritative combat decisions.
export const viewState = { hover: null, speed: 1, offsetMs: 0, frameTimeMs: 0 };
