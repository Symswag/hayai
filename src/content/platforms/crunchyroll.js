// =====================================================================
// Adaptateur Crunchyroll : tout ce qui dépend du DOM de son lecteur.
// Interface commune à tous les adaptateurs : voir src/content/platform.js.
// =====================================================================
'use strict';

const CrunchyrollPlatform = (() => {
    /** Boutons natifs à côté desquels insérer le nôtre, par ordre de préférence. */
    const BUTTON_ANCHORS = [
        '[data-testid="track-selection-button"]',
        '[data-testid="playback-speed-button"]',
        '[data-testid="next-episode-icon"]',
        '[data-testid="settings-button"]',
        '[data-testid="audio-and-subtitles-button"]'
    ];

    const timeline = () => document.querySelector('input.timeline-slider[type="range"]');

    function findButtonAnchor(container) {
        for (const selector of BUTTON_ANCHORS) {
            const found = document.querySelector(selector);
            if (found) return found;
        }
        // Repli : avant-dernière icône des contrôles.
        const icons = [...container.querySelectorAll('svg')].filter((svg) => !svg.closest('.cr-panel, #cr-skip-btn'));
        return icons.length > 2 ? icons[icons.length - 2].closest('button, [role="button"]') : null;
    }

    return Object.freeze({
        id: 'crunchyroll',

        matchesHost(hostname) {
            return hostname === 'crunchyroll.com' || hostname.endsWith('.crunchyroll.com');
        },

        /** Segment d'URL après /watch/ ; sans préfixe, pour garder les données existantes. */
        episodeId(pathname) {
            const match = pathname.match(/\/watch\/([^/]+)/);
            return match ? match[1] : null;
        },

        findVideo() {
            return document.querySelector('video');
        },

        findContainer(video) {
            return video.parentElement?.parentElement || null;
        },

        /** Élément dans lequel placer les marqueurs de segments (piste de la timeline). */
        timelineTrack() {
            return timeline()?.parentElement || null;
        },

        /**
         * Saute à `target` en passant par la barre de progression, pour que le
         * lecteur mette son propre état à jour. Retourne false sans barre.
         */
        seek(video, target) {
            const slider = timeline();
            if (!slider) return false;
            // Un <input type="range"> arrondit sa valeur à son pas (1 par défaut) :
            // on l'ouvre pour garder la précision au centième.
            if (slider.step !== 'any') slider.step = 'any';
            slider.value = target;
            slider.dispatchEvent(new MouseEvent('mousedown', { bubbles: true }));
            slider.dispatchEvent(new Event('input', { bubbles: true }));
            slider.dispatchEvent(new Event('change', { bubbles: true }));
            slider.dispatchEvent(new MouseEvent('mouseup', { bubbles: true }));
            return true;
        },

        fullscreenButton() {
            return document.querySelector(
                '[data-testid="fullscreen-button"], [data-testid="exit-fullscreen-button"],'
                + ' [aria-label="Fullscreen"], [aria-label="Exit Fullscreen"]'
            );
        },

        fullscreenTarget(container) {
            return document.querySelector('.video-player') || container;
        },

        /** Place le compte à rebours dans la barre de contrôles, après l'espace flexible. */
        mountCountdown(root, video) {
            const controlsRoot = document.querySelector('[data-testid="player-controls-root"]');
            if (controlsRoot) {
                const spacer = controlsRoot.querySelector('.kat\\:grow');
                controlsRoot.insertBefore(root, spacer?.nextSibling || null);
            } else {
                (video.closest('[data-testid="vilos-player"]') || video.parentNode).append(root);
            }
        },

        // Classes "kat:" = utilitaires du lecteur Crunchyroll, pour s'aligner sur ses boutons.
        button: Object.freeze({
            className: 'kat:flex kat:items-center kat:justify-center kat:h-44 kat:w-44 kat:@lg:h-64 kat:@lg:w-64 '
                + 'kat:opacity-75 kat:hover:opacity-100 kat:fill-icon-tertiary kat:hover:bg-neutral-700 '
                + 'kat:rounded-full kat:cursor-pointer',
            iconClassName: 'kat:w-24 kat:h-24 kat:@lg:w-40 kat:@lg:h-40 kat:shrink-0',
            wrapperClassName: 'kat:relative',
            innerClassName: 'kat:relative'
        }),

        /** Insère le bouton dans la barre de contrôles ; false si elle n'est pas affichée. */
        mountButton(wrapper, container) {
            const anchor = findButtonAnchor(container);
            if (!anchor) return false;
            let group = anchor.parentElement;
            while (group && group.children.length < 2 && group !== document.body) {
                group = group.parentElement;
            }
            if (group) group.insertBefore(wrapper, group.firstChild);
            else anchor.before(wrapper);
            return true;
        }
    });
})();
