export const $ = (id) => document.getElementById(id);
// Presentation-only values never participate in authoritative combat decisions.
export const DEPLOYMENT = { flightMs: 480, staggerMs: 100, settleMs: 120 };
export const deploymentDurationMs =
    DEPLOYMENT.flightMs + DEPLOYMENT.staggerMs + DEPLOYMENT.settleMs;
export const viewState = {
    hover: null,
    speed: 1,
    offsetMs: 0,
    frameTimeMs: 0,
    deployment: null,
    tutorialActive: false,
};
