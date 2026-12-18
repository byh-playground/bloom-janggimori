import { AudioPlayer, audioSettings } from '../vendor/audio.js';
import { createSave, localStorageAdapter } from '../vendor/save.js';
import { S, W, localSide, observePresentation } from './game.js';
import { LOCALE } from './i18n.js';
import { AUDIO_ASSETS, MIX, PIECE_CUE, BOSS_CUE, MUSIC_LEVEL, DUCK } from './sound-config.js';

const EVENT_LIMIT = 256;
const PAN_LIMIT = 0.75;
const EFFECT_CATEGORIES = Object.keys(MIX.categories).filter((name) => name !== 'music');
let player;
let settings;
let unsubscribe;
let bed;
let ready = false;
let disposed = false;
let duckUntil = 0;
let duckTimer;
let loading;
let abort;
let phase = 'menu';
let pending = [];
let soundError = '';
const $ = (id) => document.getElementById(id);

const M = LOCALE.messages({
    settingsSaveFailedSession: {
        ko: '소리 설정을 저장하지 못했어요. 게임을 닫을 때까지만 적용돼요.',
        en: "Couldn't save sound settings. They will only apply until you close the game.",
    },
    settingsSaveFailed: {
        ko: '소리 설정을 저장하지 못했어요.',
        en: "Couldn't save sound settings.",
    },
    soundLoadFailed: {
        ko: '소리를 불러오지 못했어요. 게임은 계속할 수 있어요.',
        en: "Couldn't load sound. You can keep playing.",
    },
});

function report(message, error) {
    soundError = message;
    $('soundStatus').textContent = message;
    $('soundStatus').hidden = false;
    console.warn(message, error);
}

function panAt(x) {
    if (!Number.isFinite(x)) return 0;
    const relative = localSide === 0 ? x : W - 1 - x;
    const position = relative / (W - 1);
    const pan = (position * 2 - 1) * PAN_LIMIT;
    return Math.max(-PAN_LIMIT, Math.min(PAN_LIMIT, pan));
}

function musicLevel() {
    return MUSIC_LEVEL[phase] ?? MUSIC_LEVEL.menu;
}

function syncMusic() {
    if (!ready || disposed || document.hidden || player.context?.state !== 'running') return;
    bed ??= player.startBed('bgm', { level: musicLevel(), fadeMs: 500 });
    bed?.setLevel(musicLevel() * (performance.now() < duckUntil ? 0.3 : 1), 250);
}

async function unlockMusic() {
    if (!player || disposed || document.hidden) return;
    if (await player.unlock()) syncMusic();
}

function duck(id) {
    const duration = DUCK[id];
    if (!duration || !bed) return;
    duckUntil = Math.max(duckUntil, performance.now() + duration);
    bed.setLevel(musicLevel() * 0.3, 35);
    clearTimeout(duckTimer);
    duckTimer = setTimeout(
        () => {
            duckUntil = 0;
            syncMusic();
        },
        Math.max(0, duckUntil - performance.now()),
    );
}

function play(id, strength = 1, x = null, variant = 0) {
    if (!id || !ready || disposed || document.hidden) return;
    const pitchStep = (variant % 7) - 3;
    const detune = variant ? pitchStep * 12 : 0;
    const voice = player.start(id, strength, { pan: panAt(x), detune });
    if (voice) duck(id);
}

function receive(event) {
    if (document.body.classList.contains('showcase-mode')) return;
    if (event.kind === 'reset') pending = [];
    if (event.kind === 'effect' || event.kind === 'action') {
        const arena = event.effect?.arena ?? event.arena ?? null;
        if (arena !== null && arena !== localSide) return;
    } else if (event.side != null && event.side !== localSide) return;
    if (pending.length >= EVENT_LIMIT) {
        const expendable = pending.findIndex(
            (item) => item.kind === 'action' && item.action !== 'raidWindup',
        );
        if (expendable >= 0) pending.splice(expendable, 1);
        else if (event.kind === 'action' && event.action !== 'raidWindup') return;
        else pending.shift();
    }
    pending.push(event);
}

function effectCue(event) {
    const e = event.effect;
    if (e.arena !== null && e.arena !== localSide) return;
    const variation = (e.sourceId ?? 0) + Math.round(e.timeMs / 100);
    const strength = Math.min(1, 0.75 + (e.sourceStar ?? 1) * 0.08);
    if (e.kind === 'raidImpact') play(BOSS_CUE[e.sourceType], 1, e.x);
    else if (e.kind === 'counter') play('counter', strength, e.x, variation);
    else if (e.kind === 'hit' && !BOSS_CUE[e.sourceType]) {
        play(event.critical ? 'critical' : PIECE_CUE[e.sourceType], strength, e.x, variation);
    } else if (e.kind === 'death') play('death', 0.8, e.x, variation);
    else if (e.kind === 'miss') play('miss', 0.65, e.x, variation);
}

function present(event) {
    if (event.kind === 'reset') {
        resetSoundPresentation();
        return;
    }
    if (event.kind === 'phase') {
        phase = event.phase;
        syncMusic();
        if (phase === 'deploy') play('deploy');
        else if (phase === 'battle') play('start');
        else if (phase === 'end') play(event.winner === localSide ? 'victory' : 'defeat');
        return;
    }
    if (event.kind === 'effect') {
        effectCue(event);
        return;
    }
    if (event.kind === 'action') {
        if (event.arena !== null && event.arena !== localSide) return;
        const cue = { move: 'move', attack: 'swing', raidWindup: 'warning' }[event.action];
        play(cue, event.action === 'raidWindup' ? 1 : 0.65, event.x, event.variant);
        return;
    }
    // The opponent's hidden shop, placements, merges and PvE rewards stay silent.
    if (event.side !== localSide) return;
    if (event.kind === 'merge') play(event.star === 3 ? 'merge3' : 'merge2', 1, event.x);
    else if (event.kind === 'gold') {
        play('gold', Math.min(1, 0.65 + event.amount * 0.07), event.x);
    } else {
        const cue = {
            selection: 'select',
            buy: 'buy',
            place: 'place',
            reroll: 'reroll',
            augment: 'augment',
            denied: 'deny',
        }[event.kind];
        play(cue, 1, event.x);
    }
}

// Only the presentation boundary calls this after a real model advance or local UI command.
// No replay queue: a blocked/muted/hidden cue is discarded, never played later.
export function flushSound(confirmed = true) {
    if (!pending.length) return;
    const batch = pending;
    pending = [];
    if (!confirmed || disposed || document.hidden) return;
    for (const event of batch) present(event);
}

export function resetSoundPresentation() {
    pending = [];
    player?.stopAll();
    phase = document.body.classList.contains('showcase-mode') ? 'menu' : (S?.phase ?? 'menu');
    clearTimeout(duckTimer);
    duckUntil = 0;
    syncMusic();
}

async function loadSettings() {
    try {
        settings = createSave({
            ...audioSettings(MIX),
            adapter: localStorageAdapter({ prefix: 'janggimori:' }),
        });
        await settings.load();
        return settings;
    } catch (error) {
        settings?.dispose();
        settings = null;
        report(M.settingsSaveFailedSession(), error);
        return null;
    }
}

async function preloadBuffers(onDecoded) {
    // Decode before gameplay with an offline context. The actual output context
    // is still created/resumed exclusively by GameKit on a real gesture.
    const Decoder = globalThis.OfflineAudioContext || globalThis.webkitOfflineAudioContext;
    if (!Decoder) throw new Error('OfflineAudioContext unavailable');
    const decoder = new Decoder(1, 1, 44100);
    const buffers = await Promise.all(
        AUDIO_ASSETS.map(async (id) => {
            const url = new URL('../assets/audio/' + id + '.mp3', import.meta.url);
            const response = await fetch(url, { signal: abort.signal });
            if (!response.ok) throw new Error('Audio asset ' + id + ': ' + response.status);
            const buffer = await decoder.decodeAudioData(await response.arrayBuffer());
            if (!abort.signal.aborted) onDecoded();
            return [id, buffer];
        }),
    );
    if (disposed) return;
    for (const [id, buffer] of buffers) player.setBuffer(id, buffer);
    ready = true;
    $('soundStatus').hidden = !soundError;
    syncMusic();
}

function refreshControls() {
    if (!player) return;
    const state = player.snapshot();
    const volumes = {
        soundVolume: state.volume,
        musicVolume: state.categoryVolumes.music,
        effectsVolume: state.categoryVolumes.impact / MIX.categories.impact.volume,
    };
    for (const [id, value] of Object.entries(volumes)) {
        const percent = String(Math.round(value * 100));
        $(id).value = percent;
        $(id + 'Value').value = percent + '%';
    }
    $('soundMute').checked = state.muted;
    $('soundControls').disabled = false;
}

function bindControls() {
    const dialog = $('soundDialog');
    let returnFocus;
    const open = (trigger) => {
        if (dialog.open) return;
        returnFocus = trigger;
        if (trigger === $('settingsBtn')) {
            const menu = $('gameMenu');
            menu.open = false;
            returnFocus = menu.querySelector('summary');
        }
        refreshControls();
        dialog.showModal();
        void unlockMusic();
    };
    const refreshLanguage = () => {
        $('langKo').setAttribute('aria-pressed', String(LOCALE.locale === 'ko'));
        $('langEn').setAttribute('aria-pressed', String(LOCALE.locale === 'en'));
    };
    refreshLanguage();
    LOCALE.observe(refreshLanguage);
    $('langKo').onclick = () => LOCALE.choose('ko');
    $('langEn').onclick = () => LOCALE.choose('en');
    $('menuSettings').onclick = () => open($('menuSettings'));
    $('settingsBtn').onclick = () => open($('settingsBtn'));
    $('soundClose').onclick = () => dialog.close();
    dialog.addEventListener('close', () => returnFocus?.focus());
    $('soundVolume').oninput = () => {
        player?.setVolume(Number($('soundVolume').value) / 100);
        refreshControls();
    };
    $('musicVolume').oninput = () => {
        player?.setCategoryVolume('music', Number($('musicVolume').value) / 100);
        refreshControls();
        syncMusic();
    };
    $('effectsVolume').oninput = () => {
        const scale = Number($('effectsVolume').value) / 100;
        for (const category of EFFECT_CATEGORIES)
            player?.setCategoryVolume(category, MIX.categories[category].volume * scale);
        refreshControls();
    };
    $('effectsVolume').onchange = () => play('select');
    $('soundMute').onchange = () => player?.setMuted($('soundMute').checked);
}

export function audioStats() {
    return {
        ready,
        assets: ready ? AUDIO_ASSETS.length : 0,
        error: soundError,
        ...player?.snapshot(),
        meter: player?.meter(),
    };
}

export function initSound(boot) {
    if (loading) return loading;
    let remaining = AUDIO_ASSETS.length;
    boot.begin('audio', remaining);
    abort = new AbortController();
    unsubscribe = observePresentation(receive);
    bindControls();
    document.addEventListener('pointerdown', unlockMusic, true);
    document.addEventListener('keydown', unlockMusic, true);
    window.addEventListener('pagehide', (event) => {
        if (!event.persisted) disposeSound();
    });
    loading = (async () => {
        const saved = await loadSettings();
        if (disposed) {
            saved?.dispose();
            return;
        }
        player = new AudioPlayer({
            ...MIX,
            settings: saved,
            onSaveError: (error) => report(M.settingsSaveFailed(), error),
        });
        refreshControls();
        await preloadBuffers(() => {
            remaining--;
            boot.advance('audio');
        });
    })().catch((error) => {
        if (!disposed) {
            // The bank is optional. Cancel outstanding requests and stop counting late decodes.
            abort.abort();
            report(M.soundLoadFailed(), error);
            if (remaining) boot.advance('audio', remaining);
        }
    });
    return loading;
}

function disposeSound() {
    if (disposed) return;
    disposed = true;
    abort?.abort();
    unsubscribe?.();
    pending = [];
    clearTimeout(duckTimer);
    document.removeEventListener('pointerdown', unlockMusic, true);
    document.removeEventListener('keydown', unlockMusic, true);
    player?.dispose();
    settings?.dispose();
    bed = null;
}
