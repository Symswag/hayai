// =====================================================================
// État partagé du content script.
// =====================================================================
'use strict';

const Session = {
    /** Identifiant de l'épisode affiché (donné par l'adaptateur de la plateforme), ou null. */
    episodeId: null,

    /** La plateforme courante est gérée et activée dans les réglages. */
    isEnabled() {
        return Boolean(Platform.current && Settings.isPlatformEnabled(Platform.current.id));
    },

    readEpisodeIdFromUrl() {
        if (!Session.isEnabled()) return null;
        return Platform.current.episodeId(window.location.pathname);
    }
};
