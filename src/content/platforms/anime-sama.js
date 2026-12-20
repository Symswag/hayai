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

    /** Après un passage auto, attente du lecteur avant de lancer la lecture. */
    const AUTOPLAY_WAIT_MS = 20000;
    const AUTOPLAY_POLL_MS = 250;

    /** ID reçu de la page, ou null. */
    let episode = null;
    let answered = false;
    let autoplayStarted = false;

    const player = () => document.querySelector(PLAYER);

    /** Bouton plein écran de JW Player (hors publicité). */
    const FULLSCREEN_BUTTON = '.jw-icon-fullscreen:not(.jw-fullscreen-ima)';
    /** Événements du bouton plein écran que JW Player ne doit pas voir. */
    const FULLSCREEN_EVENTS = ['pointerdown', 'pointerup', 'mousedown', 'mouseup', 'touchstart', 'touchend', 'click'];

    /**
     * Le plein écran est confié à la page (voir bridges/anime-sama.js) : elle met en plein
     * écran le cadre de l'iframe, qui survit au changement d'épisode. JW Player ne doit pas
     * lancer le sien, qui consommerait le clic dont la page a besoin. Si l'iframe est déjà
     * en plein écran (secours de la page), JW Player garde la main pour en sortir.
     */
    function delegateFullscreen(parentOrigin) {
        const intercept = (event) => {
            if (document.fullscreenElement) return;
            const target = event.target instanceof Element ? event.target : null;
            const isButton = Boolean(target?.closest(`${PLAYER} ${FULLSCREEN_BUTTON}`));
            // Double-clic sur l'image : raccourci plein écran de JW Player.
            const isDisplay = event.type === 'dblclick' && Boolean(target?.closest(PLAYER)) && !target.closest('.jw-controlbar');
            if (!isButton && !isDisplay) return;
            event.stopImmediatePropagation();
            if (event.type === 'click' || event.type === 'dblclick') {
                window.parent.postMessage({ type: CR.ANIME_SAMA.FULLSCREEN }, parentOrigin);
            }
        };
        for (const type of [...FULLSCREEN_EVENTS, 'dblclick']) window.addEventListener(type, intercept, true);
    }

    function isAnimeSamaOrigin(origin) {
        try {
            return CR.ANIME_SAMA.HOST.test(new URL(origin).hostname);
        } catch {
            return false;
        }
    }

    /**
     * Lance la lecture dès que la vidéo est prête (JW Player suit l'élément vidéo).
     * L'iframe a allow="autoplay" et la page a déjà eu un clic : le son est permis.
     */
    function autoplay() {
        if (autoplayStarted) return;
        autoplayStarted = true;
        const deadline = Date.now() + AUTOPLAY_WAIT_MS;
        const attempt = () => {
            const video = document.querySelector(`${PLAYER} .jw-media video`);
            if (video && video.readyState >= HTMLMediaElement.HAVE_METADATA) {
                if (video.paused) video.play().catch(() => {});
                return;
            }
            if (Date.now() < deadline) setTimeout(attempt, AUTOPLAY_POLL_MS);
        };
        attempt();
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
                // Une réponse vide (liste d'épisodes pas encore prête) ne compte pas : on redemande.
                if (episode) answered = true;
                if (episode && event.data.autoplay === true) autoplay();
            });
            delegateFullscreen(parentOrigin);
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

        /** Demande à la page de passer à l'épisode suivant (elle recharge cette iframe). */
        nextEpisode() {
            const parentOrigin = location.ancestorOrigins[0];
            if (episode && parentOrigin) window.parent.postMessage({ type: CR.ANIME_SAMA.NEXT }, parentOrigin);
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
