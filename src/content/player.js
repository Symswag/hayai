// =====================================================================
// Accès au lecteur de la plateforme courante (via son adaptateur) :
// élément <video>, conteneur, navigation dans la vidéo et plein écran.
// =====================================================================
'use strict';

const Player = (() => {
    /** Durée pendant laquelle les timeupdate sont ignorés après un saut. */
    const SEEK_LOCK_MS = 200;

    let video = null;
    let container = null;
    let seekLockedUntil = 0;

    return {
        get video() { return video; },
        get container() { return container; },

        /** Recherche le lecteur dans la page ; retourne true s'il est disponible. */
        attach() {
            const platform = Platform.current;
            video = platform?.findVideo() || null;
            container = video ? platform.findContainer(video) : null;
            return Boolean(video && container);
        },

        detach() {
            video = null;
            container = null;
        },

        isSeeking() {
            return performance.now() < seekLockedUntil;
        },

        /**
         * Saute à `time` (secondes). Passe par le lecteur natif quand l'adaptateur
         * le permet, pour qu'il mette son propre état à jour.
         */
        seek(time) {
            if (!video) return;
            const target = Math.max(0, time);
            seekLockedUntil = performance.now() + SEEK_LOCK_MS;

            if (!Platform.current.seek(video, target)) video.currentTime = target;
        },

        seekBy(delta) {
            if (!video) return;
            const max = Number.isFinite(video.duration) ? video.duration : Infinity;
            Player.seek(Math.min(max, video.currentTime + delta));
        },

        /** Force le lecteur à recharger le flux à la position courante. */
        reloadStream() {
            if (video) Player.seek(video.currentTime + 0.001);
        },

        /** Relance la lecture si la vidéo est en pause (sauf en fin d'épisode). */
        resume() {
            if (video?.paused && !video.ended) video.play().catch(() => {});
        },

        togglePlay() {
            if (!video) return;
            if (video.paused) video.play().catch(() => {});
            else video.pause();
        },

        toggleFullscreen() {
            const nativeButton = Platform.current.fullscreenButton();
            if (nativeButton) {
                nativeButton.click();
            } else if (document.fullscreenElement) {
                document.exitFullscreen().catch(() => {});
            } else {
                const target = Platform.current.fullscreenTarget(container) || document.documentElement;
                target.requestFullscreen().catch(() => {});
            }
        }
    };
})();
