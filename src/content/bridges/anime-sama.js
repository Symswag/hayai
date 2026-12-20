// =====================================================================
// Pont anime-sama, sur la page anime-sama elle-même (cadre principal).
// Anime-sama n'a pas de lecteur : chaque épisode est lu dans l'iframe
// d'un hébergeur (#playerDF), qui ne voit ni l'URL de la page ni
// l'épisode choisi. Ce script calcule l'ID d'épisode et l'envoie au
// lecteur par postMessage ; le lecteur le reçoit dans
// src/content/platforms/anime-sama.js.
// L'iframe est rechargée à chaque changement d'épisode ou de lecteur.
// =====================================================================
'use strict';

const AnimeSamaBridge = (() => {
    /** "Episode 12" → "12" ; un autre libellé est mis en minuscules et en tirets ("Film 2" → "film-2"). */
    function episodeKey(label) {
        const text = String(label || '').trim();
        const number = text.match(/^(?:[ée]pisode|ep\.?)\s*(\d+(?:[.,]\d+)?)$/i);
        if (number) return number[1].replace(',', '.');
        const slug = text.toLowerCase()
            .normalize('NFD').replace(/[\u0300-\u036f]/g, '')
            .replace(/[^a-z0-9]+/g, '-')
            .replace(/^-+|-+$/g, '');
        return slug || null;
    }

    /**
     * ID d'un épisode : "as:<œuvre>/<saison>/<langue>/<épisode>", ou null hors d'une page d'épisodes.
     * La langue en fait partie : une VF n'a pas forcément les timings de la VOSTFR.
     * @param {string} pathname /catalogue/<œuvre>/<saison>/<langue>/
     * @param {string} label    option choisie dans la liste des épisodes
     */
    function episodeId(pathname, label) {
        const match = pathname.match(/^\/catalogue\/([^/]+)\/([^/]+)\/([^/]+)\/?$/);
        const key = episodeKey(label);
        if (!match || !key) return null;
        return `as:${match.slice(1).join('/').toLowerCase()}/${key}`;
    }

    /** Délai pendant lequel l'épisode atteint par un passage auto démarre tout seul. */
    const AUTOPLAY_WINDOW_MS = 30000;
    /** Vérification de l'épisode affiché, pour le renvoyer au lecteur s'il a changé. */
    const WATCH_MS = 500;

    /** Classe posée sur le cadre du lecteur quand il est en plein écran (voir anime-sama.css). */
    const FULLSCREEN_CLASS = 'cr-as-fullscreen';

    /**
     * Bascule le plein écran demandé par le bouton du lecteur. La page remplace l'iframe à
     * chaque épisode : en plein écran, l'iframe l'emporterait avec elle. On y met donc son
     * cadre (.ct-lecteur), qui reste. Le lecteur ne lance pas son propre plein écran : il
     * consommerait le clic de l'utilisateur, sans lequel le navigateur refuse celui du cadre.
     * Si le navigateur refuse quand même, l'iframe passe en plein écran comme avant.
     * @param {Element|null} frame l'iframe du lecteur
     */
    function toggleFullscreen(frame) {
        if (document.fullscreenElement) {
            document.exitFullscreen().catch(() => {});
            return;
        }
        const zone = frame?.parentElement;
        if (!zone) return;
        zone.classList.add(FULLSCREEN_CLASS);
        zone.requestFullscreen().catch(() => {
            zone.classList.remove(FULLSCREEN_CLASS);
            frame.requestFullscreen?.().catch(() => {});
        });
    }

    /** Retire la mise en forme du cadre en sortant du plein écran. */
    function watchFullscreenExit(player) {
        document.addEventListener('fullscreenchange', () => {
            if (document.fullscreenElement) return;
            player()?.parentElement?.classList.remove(FULLSCREEN_CLASS);
        });
    }

    function start() {
        const player = () => document.getElementById('playerDF');
        /** Épisode atteint par le dernier passage auto : { id, until } ou null. */
        let autoplayTarget = null;

        function currentId() {
            const select = document.getElementById('selectEpisodes');
            const label = select?.options[select.selectedIndex]?.textContent;
            return episodeId(location.pathname, label);
        }

        /** Dernier ID envoyé au lecteur ; undefined avant le premier envoi. */
        let lastSentId;

        /** @param {boolean} allowAutoplay false quand l'iframe peut encore être celle de l'épisode fini. */
        function message(allowAutoplay = true) {
            const id = currentId();
            lastSentId = id;
            const autoplay = allowAutoplay && Boolean(autoplayTarget && autoplayTarget.id === id && Date.now() < autoplayTarget.until);
            return { type: CR.ANIME_SAMA.EPISODE, episodeId: id, autoplay };
        }

        /** Le bouton « Suivant » de la page, s'il y a un épisode après celui-ci. */
        function nextButton() {
            const button = document.getElementById('nextEpisode');
            if (!button || button.disabled || button.classList.contains('nav-btn-disabled')) return null;
            return button;
        }

        function goNext() {
            const button = nextButton();
            if (!button) return;
            const before = currentId();
            button.click();
            const after = currentId();
            if (after && after !== before) autoplayTarget = { id: after, until: Date.now() + AUTOPLAY_WINDOW_MS };
        }

        /** Envoie l'épisode courant au lecteur, à l'origine de sa source uniquement. */
        function push(allowAutoplay = true) {
            const frame = player();
            if (!frame?.contentWindow || !frame.src) return;
            try {
                frame.contentWindow.postMessage(message(allowAutoplay), new URL(frame.src).origin);
            } catch { /* src invalide */ }
        }

        /**
         * Renvoie l'épisode quand il change sans que l'iframe recharge. Au chargement, la page
         * peut vider puis reconstruire la liste (le lecteur reçoit alors null), et elle ne
         * recharge pas l'iframe quand la vidéo reste la même. Le sélecteur change sans `change`.
         */
        function pushIfChanged() {
            if (currentId() !== lastSentId) push(false);
        }

        // Le lecteur demande l'épisode quand son script démarre, ou le suivant en fin d'épisode.
        window.addEventListener('message', (event) => {
            if (!event.source || event.source !== player()?.contentWindow) return;
            if (event.data?.type === CR.ANIME_SAMA.HELLO) event.source.postMessage(message(), event.origin);
            else if (event.data?.type === CR.ANIME_SAMA.NEXT) goNext();
            else if (event.data?.type === CR.ANIME_SAMA.FULLSCREEN) toggleFullscreen(player());
        });
        // Et on le pousse quand l'iframe (re)charge ou que la liste change, au cas où ce script
        // démarre après celui du lecteur. `load` ne remonte pas : écouté en phase de capture.
        document.addEventListener('load', (event) => { if (event.target === player()) push(); }, true);
        document.addEventListener('change', (event) => { if (event.target?.id === 'selectEpisodes') push(); }, true);
        setInterval(pushIfChanged, WATCH_MS);
        watchFullscreenExit(player);
        push();
    }

    if (typeof window !== 'undefined' && window.top === window) start();

    return Object.freeze({ episodeKey, episodeId });
})();
