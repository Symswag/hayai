// =====================================================================
// Raccourcis clavier dans le lecteur.
// =====================================================================
'use strict';

const Hotkeys = (() => {
    /** Actions à touche unique. `once` : ignorée si la touche est maintenue. */
    const ACTIONS = {
        togglePlay: { run: () => Player.togglePlay(), once: true },
        toggleFullscreen: { run: () => Player.toggleFullscreen(), once: true },
        reloadStream: { run: () => Player.reloadStream(), once: true },
        openMenu: { run: () => Menu.toggle(), once: true },
        openIntro: { run: () => Menu.quickAdd('intro'), once: true },
        openOutro: { run: () => Menu.quickAdd('outro'), once: true },
        addAuto: {
            once: true,
            run: () => {
                const video = Player.video;
                if (!Number.isFinite(video.duration) || video.duration <= 0) return;
                const segments = SegmentStore.get(Session.episodeId);
                const { type, end } = SegmentLogic.smartSegment(segments, video.currentTime, video.duration);
                Menu.quickAdd(type, end);
            }
        }
    };

    function isEditable(target) {
        return target instanceof HTMLElement
            && (target.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName));
    }

    /**
     * Élément réellement visé. Dans un shadow DOM (ex. l'interface de MalSync),
     * event.target est l'hôte du shadow root, pas le champ de saisie.
     */
    function realTarget(event) {
        const path = event.composedPath();
        return path.length ? path[0] : event.target;
    }

    /** Élément focalisé, en descendant dans les shadow roots ouverts. */
    function deepActiveElement() {
        let active = document.activeElement;
        while (active && active.shadowRoot && active.shadowRoot.activeElement) {
            active = active.shadowRoot.activeElement;
        }
        return active;
    }

    /**
     * Menu de correction de MalSync ouvert (choix de l'anime détecté) : les raccourcis sont suspendus.
     * MalSync l'affiche dans un message flash `.type-correction` (même test que son
     * `isCorrectionMenuOpen`), avec son interface dans un shadow DOM.
     */
    function isMalSyncCorrectionOpen() {
        return document.querySelector('.type-correction') !== null;
    }

    /** Trouve l'action associée à une touche : { run, once } ou null. */
    function resolve(code) {
        const hotkeys = Settings.get('hotkeys');
        for (const [action, definition] of Object.entries(ACTIONS)) {
            if (hotkeys[action].key === code) return definition;
        }
        const forward = hotkeys.forward.find((hk) => hk.key === code);
        if (forward) return { run: () => Player.seekBy(forward.time) };
        const backward = hotkeys.backward.find((hk) => hk.key === code);
        if (backward) return { run: () => Player.seekBy(-backward.time) };
        return null;
    }

    /**
     * Menu de correction MalSync ouvert : la touche n'atteint ni nos raccourcis ni ceux du
     * lecteur Crunchyroll (Espace, F, flèches...). Le texte reste saisi (pas de preventDefault),
     * et l'interface de MalSync n'écoute aucune touche (seulement des événements input).
     * @returns {boolean} true si l'événement a été arrêté.
     */
    function blockForMalSync(event) {
        if (!Session.isEnabled() || !isMalSyncCorrectionOpen()) return false;
        event.stopImmediatePropagation();
        return true;
    }

    function onKeyDown(event) {
        if (blockForMalSync(event)) return;

        // Seulement sur une page de lecture, et sans modificateur (Ctrl+R, Ctrl+F... restent natifs).
        if (!Session.episodeId || !Player.video) return;
        if (event.ctrlKey || event.metaKey || event.altKey) return;

        const target = realTarget(event);
        if (isEditable(target) || isEditable(deepActiveElement())) {
            // Saisie dans notre menu : empêcher le lecteur de réagir aux touches.
            if (target instanceof Element && target.closest('.cr-panel')) event.stopImmediatePropagation();
            return;
        }
        // Un bouton focalisé gère lui-même Espace/Entrée.
        if (target instanceof HTMLElement && target.tagName === 'BUTTON') return;

        const action = resolve(event.code);
        if (!action) return;

        event.preventDefault();
        event.stopPropagation();
        if (action.once && event.repeat) return;
        action.run();
    }

    return {
        install() {
            window.addEventListener('keydown', onKeyDown, true);
            window.addEventListener('keyup', blockForMalSync, true);
            window.addEventListener('keypress', blockForMalSync, true);
        }
    };
})();
