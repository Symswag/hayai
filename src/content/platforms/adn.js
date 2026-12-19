// =====================================================================
// Adaptateur ADN (Animation Digital Network) : lecteur Video.js 8, dans
// le DOM de la page (pas d'iframe). Interface : voir src/content/platform.js.
// URL d'un épisode : /video/<id>-<série>/<videoId>-episode-<n>.
// =====================================================================
'use strict';

const AdnPlatform = (() => {
    const PLAYER = '.video-js';

    const player = () => document.querySelector(PLAYER);
    const controlBar = () => player()?.querySelector('.vjs-control-bar') || null;

    return Object.freeze({
        id: 'adn',

        matchesHost(hostname) {
            return /(^|\.)animationdigitalnetwork\.(com|de)$/.test(hostname);
        },

        /** ID numérique de la vidéo, préfixé "adn:" pour ne pas croiser ceux de Crunchyroll. */
        episodeId(pathname) {
            const match = pathname.match(/\/video\/[^/]+\/(\d+)(?:[-/]|$)/);
            return match ? `adn:${match[1]}` : null;
        },

        /** La vidéo du lecteur (et non celle d'une publicité IMA). */
        findVideo() {
            return document.querySelector(`${PLAYER} video.vjs-tech`);
        },

        findContainer(video) {
            return video.closest(PLAYER);
        },

        timelineTrack() {
            return player()?.querySelector('.vjs-progress-holder') || null;
        },

        /** Video.js suit les événements natifs de la vidéo : currentTime suffit. */
        seek() {
            return false;
        },

        fullscreenButton() {
            return player()?.querySelector('.vjs-fullscreen-control') || null;
        },

        fullscreenTarget(container) {
            return container;
        },

        /**
         * Directement dans le lecteur, pas dans la barre de contrôles : Video.js la
         * masque quand la souris ne bouge plus, et le compte à rebours doit rester visible.
         */
        mountCountdown(root, video) {
            (video.closest(PLAYER) || video.parentNode).append(root);
        },

        button: Object.freeze({
            className: 'vjs-control vjs-button cr-adn-btn',
            iconClassName: 'cr-adn-icon',
            wrapperClassName: '',
            innerClassName: 'cr-adn-btn-inner'
        }),

        /** Avant le bouton « Versions » (sous-titres/audio), sinon avant le plein écran. */
        mountButton(wrapper) {
            const bar = controlBar();
            if (!bar) return false;
            const anchor = bar.querySelector('.vjs-select-audio-v3')
                || bar.querySelector('.vjs-fullscreen-control');
            bar.insertBefore(wrapper, anchor || null);
            return true;
        }
    });
})();
