// =====================================================================
// Choix de l'adaptateur de la plateforme courante, d'après le domaine.
//
// Chaque adaptateur (src/content/platforms/*.js) expose :
//   id                         identifiant (voir CR.PLATFORMS)
//   matchesHost(hostname)      true si le domaine est celui de la plateforme
//   episodeId(pathname)        ID d'épisode de l'URL, ou null ; préfixé par la
//                              plateforme (ex. "adn:123"), sauf Crunchyroll
//   findVideo()                élément <video> du lecteur, ou null
//   findContainer(video)       conteneur du lecteur où placer le menu
//   timelineTrack()            élément où placer les marqueurs, ou null
//   seek(video, target)        saut natif ; false pour un simple currentTime
//   fullscreenButton()         bouton plein écran natif, ou null
//   fullscreenTarget(container) élément à passer en plein écran sinon
//   mountCountdown(root, video) insère le compte à rebours
//   button                     classes du bouton ⚙️ ({ className, iconClassName,
//                              wrapperClassName, innerClassName })
//   mountButton(wrapper, container) insère le bouton ; false si impossible
// =====================================================================
'use strict';

const Platform = (() => {
    const ADAPTERS = [CrunchyrollPlatform, AdnPlatform];

    /** Adaptateur d'un domaine, ou null s'il n'est pas géré. */
    function forHost(hostname) {
        return ADAPTERS.find((adapter) => adapter.matchesHost(hostname)) || null;
    }

    return {
        forHost,
        /** Adaptateur de la page courante (null hors navigateur ou domaine inconnu). */
        current: typeof location === 'undefined' ? null : forHost(location.hostname)
    };
})();
