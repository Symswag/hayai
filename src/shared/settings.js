// =====================================================================
// Réglages utilisateur : chargement, validation, sauvegarde et écoute
// des modifications (faites depuis le popup ou un autre onglet).
// =====================================================================
'use strict';

const Settings = (() => {
    const clone = (value) => JSON.parse(JSON.stringify(value));

    const isKeyCode = (value) => typeof value === 'string' && value.length > 0;

    /** Durée d'un raccourci d'avance/recul : arrondie au centième, au moins CR.SEEK_STEP. */
    function normalizeSeekTime(raw) {
        const value = Math.round(Number(raw) / CR.SEEK_STEP) * CR.SEEK_STEP;
        return Number.isFinite(value) && value >= CR.SEEK_STEP ? Number(value.toFixed(2)) : 1;
    }

    function normalizeSingleHotkey(raw, fallback) {
        return { key: isKeyCode(raw?.key) ? raw.key : fallback.key };
    }

    function normalizeSeekHotkeys(raw, fallback) {
        if (!Array.isArray(raw)) return clone(fallback);
        return raw
            .filter((hk) => hk && isKeyCode(hk.key))
            .map((hk) => ({ key: hk.key, time: normalizeSeekTime(hk.time) }));
    }

    /** Fusionne la configuration stockée avec les valeurs par défaut. */
    function normalizeHotkeys(raw) {
        const result = {};
        for (const action of CR.SINGLE_HOTKEY_ACTIONS) {
            result[action] = normalizeSingleHotkey(raw?.[action], CR.DEFAULT_HOTKEYS[action]);
        }
        for (const action of CR.SEEK_HOTKEY_ACTIONS) {
            result[action] = normalizeSeekHotkeys(raw?.[action], CR.DEFAULT_HOTKEYS[action]);
        }
        return result;
    }

    function normalizeSkipTypes(raw) {
        const result = {};
        for (const type of CR.SEGMENT_TYPES) {
            result[type] = typeof raw?.[type] === 'boolean' ? raw[type] : true;
        }
        return result;
    }

    /**
     * Nombre borné à [limits.min, limits.max], arrondi à limits.step (1 par défaut),
     * limits.default si invalide.
     */
    function clampNumber(raw, limits) {
        if (raw === undefined || raw === null || raw === '') return limits.default;
        const step = limits.step || 1;
        const value = Math.round(Number(raw) / step) * step;
        if (!Number.isFinite(value)) return limits.default;
        return Number(Math.min(limits.max, Math.max(limits.min, value)).toFixed(2));
    }

    const normalizeCountdown = (raw) => clampNumber(raw, CR.COUNTDOWN);
    const normalizeMenuAutoClose = (raw) => clampNumber(raw, CR.MENU_AUTO_CLOSE);

    /** Booléen, `fallback` si la valeur stockée n'en est pas un. */
    const normalizeBoolean = (fallback) => (raw) => (typeof raw === 'boolean' ? raw : fallback);

    /** IDs de plateformes connus, sans doublon ; toutes activées par défaut. */
    function normalizeDisabledPlatforms(raw) {
        if (!Array.isArray(raw)) return [];
        const known = CR.PLATFORMS.map((platform) => platform.id);
        return known.filter((id) => raw.includes(id));
    }

    const normalizeUrl = (raw) => (typeof raw === 'string' ? raw.trim().replace(/\/+$/, '') : '');
    const normalizeString = (raw) => (typeof raw === 'string' ? raw.trim() : '');

    const NORMALIZERS = {
        skipTypes: normalizeSkipTypes,
        countdownSec: normalizeCountdown,
        menuAutoCloseSec: normalizeMenuAutoClose,
        menuAutoCloseResume: normalizeBoolean(true),
        hotkeys: normalizeHotkeys,
        supabaseUrl: normalizeUrl,
        supabaseKey: normalizeString,
        disabledPlatforms: normalizeDisabledPlatforms,
        autoNextEpisode: normalizeBoolean(true)
    };

    const NAMES = Object.keys(NORMALIZERS);
    const NAME_BY_STORAGE_KEY = Object.fromEntries(NAMES.map((name) => [CR.STORAGE_KEYS[name], name]));

    const values = Object.fromEntries(NAMES.map((name) => [name, NORMALIZERS[name](undefined)]));
    const listeners = new Set();

    function apply(name, rawValue) {
        values[name] = NORMALIZERS[name](rawValue);
    }

    // chrome.storage n'existe pas hors extension (tests unitaires).
    if (typeof chrome !== 'undefined' && chrome.storage) {
        chrome.storage.onChanged.addListener((changes, area) => {
            if (area !== 'local') return;
            const changed = [];
            for (const [storageKey, change] of Object.entries(changes)) {
                const name = NAME_BY_STORAGE_KEY[storageKey];
                if (!name) continue;
                apply(name, change.newValue);
                changed.push(name);
            }
            if (changed.length) listeners.forEach((fn) => fn(changed));
        });
    }

    return {
        normalizeHotkeys,
        normalizeSeekTime,
        normalizeSkipTypes,
        normalizeCountdown,
        normalizeMenuAutoClose,
        normalizeUrl,
        normalizeDisabledPlatforms,

        /** Charge tous les réglages depuis chrome.storage.local. */
        async load() {
            const stored = await chrome.storage.local.get(NAMES.map((name) => CR.STORAGE_KEYS[name]));
            NAMES.forEach((name) => apply(name, stored[CR.STORAGE_KEYS[name]]));
            return Settings;
        },

        /** Valeur courante (copie : la modifier n'a aucun effet tant qu'elle n'est pas sauvegardée). */
        get(name) {
            return clone(values[name]);
        },

        /** Sauvegarde un ou plusieurs réglages, ex. save({ countdownSec: 5 }). */
        async save(partial) {
            const toStore = {};
            for (const [name, rawValue] of Object.entries(partial)) {
                if (!NORMALIZERS[name]) throw new Error(`Unknown setting: ${name}`);
                apply(name, rawValue);
                toStore[CR.STORAGE_KEYS[name]] = values[name];
            }
            await chrome.storage.local.set(toStore);
        },

        isPlatformEnabled(id) {
            return !values.disabledPlatforms.includes(id);
        },

        isCloudConfigured() {
            return Boolean(values.supabaseUrl && values.supabaseKey);
        },

        /** Appelé avec la liste des réglages modifiés depuis un autre contexte. */
        onChange(listener) {
            listeners.add(listener);
            return () => listeners.delete(listener);
        }
    };
})();
