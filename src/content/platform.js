// =====================================================================
// Choix de l'adaptateur de la plateforme courante, d'après le domaine.
//
// Chaque adaptateur (src/content/platforms/*.js) expose :
//   id                         identifiant (voir CR.PLATFORMS)
//   matchesHost(hostname, ancestorOrigins)
//                              true si la page est celle de la plateforme ;
//                              ancestorOrigins sert aux lecteurs en iframe
//   start()                    facultatif : appelé une fois si l'adaptateur est retenu
//   episodeId(pathname)        ID d'épisode de l'URL, ou null ; préfixé par la
//                              plateforme (ex. "adn:123"), sauf Crunchyroll
//   findVideo()                élément <video> du lecteur, ou null
//   findContainer(video)       conteneur du lecteur où placer le menu
//   timelineTrack()            élément où placer les marqueurs, ou null
//   seek(video, target)        saut natif ; false pour un simple currentTime
//   fullscreenButton()         bouton plein écran natif, ou null
//   fullscreenTarget(container) élément à passer en plein écran sinon
//   mountCountdown(root, video) insère le compte à rebours
//   button                     classes du bouton Hayai ({ className, iconClassName,
//                              wrapperClassName, innerClassName })
//   mountButton(wrapper, container) insère le bouton ; false si impossible
//   nextEpisode()              facultatif : passe à l'épisode suivant (fin de vidéo,
//                              réglage autoNextEpisode)
// =====================================================================
'use strict';

const Platform = (() => {
    const ADAPTERS = [CrunchyrollPlatform, AdnPlatform, AnimeSamaPlatform];

    /**
     * Adaptateur d'une page, ou null si elle n'est pas gérée.
     * @param {string} hostname
     * @param {string[]} ancestorOrigins origines des cadres parents, du plus proche au plus haut
     */
    function forHost(hostname, ancestorOrigins = []) {
        return ADAPTERS.find((adapter) => adapter.matchesHost(hostname, ancestorOrigins)) || null;
    }

    /** Adaptateur de la page courante (null hors navigateur ou page inconnue). */
    const current = typeof location === 'undefined'
        ? null
        : forHost(location.hostname, [...(location.ancestorOrigins || [])]);
    current?.start?.();

    return { forHost, current };
})();
