import { unitStat } from './game.js';

export const isCriticalHp = (u) => u.hp > 0 && u.hp <= unitStat(u, 'hp') * 0.3;
export const isKingInDanger = (u) => u.t === 'k' && isCriticalHp(u);
export const $ = (id) => document.getElementById(id);
// Presentation-only values never participate in authoritative combat decisions.
export { DEPLOYMENT, deploymentDurationMs } from './game.js';
export const viewState = {
    hover: null,
    keyCursor: null,
    shopDrag: null,
    shopFusion: null,
    spotlight: null,
    speed: 1,
    offsetMs: 0,
    frameTimeMs: 0,
    deployment: null,
    tutorialActive: false,
    online: null,
    returnHome: null,
    submit: null,
    restart: null,
    hostMode: null,
};
