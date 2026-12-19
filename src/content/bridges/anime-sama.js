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

    function start() {
        const player = () => document.getElementById('playerDF');

        function message() {
            const select = document.getElementById('selectEpisodes');
            const label = select?.options[select.selectedIndex]?.textContent;
            return { type: CR.ANIME_SAMA.EPISODE, episodeId: episodeId(location.pathname, label) };
        }

        /** Envoie l'épisode courant au lecteur, à l'origine de sa source uniquement. */
        function push() {
            const frame = player();
            if (!frame?.contentWindow || !frame.src) return;
            try {
                frame.contentWindow.postMessage(message(), new URL(frame.src).origin);
            } catch { /* src invalide */ }
        }

        // Le lecteur demande l'épisode quand son script démarre.
        window.addEventListener('message', (event) => {
            if (event.data?.type !== CR.ANIME_SAMA.HELLO) return;
            if (!event.source || event.source !== player()?.contentWindow) return;
            event.source.postMessage(message(), event.origin);
        });
        // Et on le pousse quand l'iframe (re)charge ou que la liste change, au cas où ce script
        // démarre après celui du lecteur. `load` ne remonte pas : écouté en phase de capture.
        document.addEventListener('load', (event) => { if (event.target === player()) push(); }, true);
        document.addEventListener('change', (event) => { if (event.target?.id === 'selectEpisodes') push(); }, true);
        push();
    }

    if (typeof window !== 'undefined' && window.top === window) start();

    return Object.freeze({ episodeKey, episodeId });
})();
