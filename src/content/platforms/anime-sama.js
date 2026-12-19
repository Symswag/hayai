// =====================================================================
// Adaptateur anime-sama. Il tourne dans l'iframe du lecteur Vidmoly
// (JW Player, domaines ansembed.net et vidmoly.*), pas sur la page
// anime-sama : seulement quand cette iframe est affichée par anime-sama.
// L'ID d'épisode vient de la page (src/content/bridges/anime-sama.js),
// par postMessage. Interface : voir src/content/platform.js.
// =====================================================================
'use strict';

const AnimeSamaPlatform = (() => {
    const PLAYER = '.jwplayer';
    /** Domaines du lecteur Vidmoly (lecteur 1 d'anime-sama). */
    const HOSTS = /(^|\.)(ansembed\.net|vidmoly\.(to|net|biz|me))$/;
    const VALID_ID = /^as:[^\s]{1,200}$/;

    /** Demandes de l'épisode à la page tant qu'elle n'a pas répondu (son script peut démarrer après). */
    const HELLO_RETRY_MS = 1000;
    const HELLO_MAX_TRIES = 15;

    /** ID reçu de la page, ou null. */
    let episode = null;
    let answered = false;

    const player = () => document.querySelector(PLAYER);

    function isAnimeSamaOrigin(origin) {
        try {
            return CR.ANIME_SAMA.HOST.test(new URL(origin).hostname);
        } catch {
            return false;
        }
    }

    return Object.freeze({
        id: 'animesama',

        /** Un domaine Vidmoly, dans une iframe dont le parent direct est anime-sama. */
        matchesHost(hostname, ancestorOrigins = []) {
            return HOSTS.test(hostname) && ancestorOrigins.length > 0 && isAnimeSamaOrigin(ancestorOrigins[0]);
        },

        /** Écoute la page parente et lui demande l'épisode courant. */
        start() {
            const parentOrigin = location.ancestorOrigins[0];
            window.addEventListener('message', (event) => {
                if (event.source !== window.parent || event.origin !== parentOrigin) return;
                if (event.data?.type !== CR.ANIME_SAMA.EPISODE) return;
                const id = event.data.episodeId;
                episode = typeof id === 'string' && VALID_ID.test(id) ? id : null;
                answered = true;
            });
            let tries = 0;
            const hello = () => {
                if (answered || ++tries > HELLO_MAX_TRIES) return;
                window.parent.postMessage({ type: CR.ANIME_SAMA.HELLO }, parentOrigin);
                setTimeout(hello, HELLO_RETRY_MS);
            };
            hello();
        },

        /** L'URL de l'iframe ne dit rien de l'épisode : on rend celui que la page a envoyé. */
        episodeId() {
            return episode;
        },

        findVideo() {
            return document.querySelector(`${PLAYER} .jw-media video`);
        },

        findContainer(video) {
            return video.closest(PLAYER);
        },

        timelineTrack() {
            return player()?.querySelector('.jw-slider-time .jw-slider-container') || null;
        },

        /** JW Player suit les événements natifs de la vidéo : currentTime suffit. */
        seek() {
            return false;
        },

        fullscreenButton() {
            return player()?.querySelector('.jw-button-container > .jw-icon-fullscreen:not(.jw-fullscreen-ima)') || null;
        },

        fullscreenTarget(container) {
            return container;
        },

        /** Dans le lecteur : JW Player masque sa barre de contrôles quand la souris ne bouge plus. */
        mountCountdown(root, video) {
            (video.closest(PLAYER) || video.parentNode).append(root);
        },

        button: Object.freeze({
            className: 'jw-icon jw-icon-inline jw-button-color jw-reset cr-jw-btn',
            iconClassName: 'jw-svg-icon cr-jw-icon',
            wrapperClassName: 'cr-jw-btn-wrapper',
            innerClassName: 'cr-jw-btn-inner'
        }),

        /** Avant le bouton Paramètres, sinon avant le plein écran, sinon en fin de barre. */
        mountButton(wrapper) {
            const bar = player()?.querySelector('.jw-button-container');
            if (!bar) return false;
            const anchor = [
                bar.querySelector(':scope > .jw-icon-settings'),
                bar.querySelector(':scope > .jw-icon-fullscreen:not(.jw-fullscreen-ima)')
            ].find(Boolean);
            bar.insertBefore(wrapper, anchor || null);
            return true;
        }
    });
})();
