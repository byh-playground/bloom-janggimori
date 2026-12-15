export const $ = (id) => document.getElementById(id);
// Presentation-only values never participate in authoritative combat decisions.
export { DEPLOYMENT, deploymentDurationMs } from './game.js';
export const viewState = {
    hover: null,
    spotlight: null,
    speed: 1,
    offsetMs: 0,
    frameTimeMs: 0,
    deployment: null,
    tutorialActive: false,
    online: null,
};
