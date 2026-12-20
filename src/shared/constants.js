// =====================================================================
// Constantes partagées (content script, popup et service worker).
// Les scripts de l'extension sont des scripts classiques : chaque fichier
// expose un seul objet global, chargé dans l'ordre défini par le manifest
// (content scripts), les balises <script> (popup) ou importScripts (worker).
// =====================================================================
'use strict';

const CR = Object.freeze({
    /** Types de segments gérés, dans l'ordre d'affichage. */
    SEGMENT_TYPES: Object.freeze(['intro', 'outro', 'recap', 'preview']),

    /** Clés utilisées dans chrome.storage.local (ne pas renommer : données existantes). */
    STORAGE_KEYS: Object.freeze({
        skipTypes: 'cr_skip_types',
        countdownSec: 'cr_countdown_sec',
        menuAutoCloseSec: 'cr_menu_autoclose_sec',
        menuAutoCloseResume: 'cr_menu_autoclose_resume',
        hotkeys: 'cr_hotkeys_multi',
        supabaseUrl: 'cr_supa_url',
        supabaseKey: 'cr_supa_key',
        disabledPlatforms: 'cr_disabled_platforms',
        autoNextEpisode: 'cr_auto_next_episode'
    }),

    /**
     * Plateformes gérées (un adaptateur par plateforme dans src/content/platforms/).
     * `features` : réglages booléens (noms de Settings) qui ne servent que sur cette
     * plateforme ; le popup les affiche sous sa case, avec le libellé feature_<nom>.
     */
    PLATFORMS: Object.freeze([
        Object.freeze({ id: 'crunchyroll', name: 'Crunchyroll', features: Object.freeze([]) }),
        Object.freeze({ id: 'adn', name: 'ADN', features: Object.freeze([]) }),
        Object.freeze({ id: 'animesama', name: 'Anime-Sama', features: Object.freeze(['autoNextEpisode']) })
    ]),

    /**
     * Anime-sama lit chaque épisode dans l'iframe d'un hébergeur (Vidmoly...) qui ne voit
     * pas l'épisode choisi : la page le lui envoie par postMessage
     * (src/content/bridges/anime-sama.js → src/content/platforms/anime-sama.js).
     */
    ANIME_SAMA: Object.freeze({
        /** Domaine de la page (son extension change de temps en temps). */
        HOST: /(^|\.)anime-sama\.[a-z]+$/,
        /** Le lecteur demande l'épisode courant. */
        HELLO: 'hayai:anime-sama:hello',
        /** La page répond : { type, episodeId, autoplay? } ; autoplay après un passage auto. */
        EPISODE: 'hayai:anime-sama:episode',
        /** Le lecteur a fini l'épisode : la page passe au suivant. */
        NEXT: 'hayai:anime-sama:next',
        /** Le bouton plein écran du lecteur a été cliqué : la page bascule le plein écran. */
        FULLSCREEN: 'hayai:anime-sama:fullscreen'
    }),

    /**
     * Connexion « Se connecter avec Supabase » (OAuth de la Management API).
     * clientId : client ID public de l'app OAuth publiée dans l'organisation Supabase.
     * tokenProxyUrl : URL de l'Edge Function supabase/functions/oauth-token, qui détient
     * le client_secret. Si l'un des deux est vide, seul le réglage manuel est proposé.
     */
    SUPABASE_OAUTH: Object.freeze({
        clientId: '0bf816c8-c98e-45a7-b677-d527a18eac98',
        tokenProxyUrl: 'https://eaxwhdbfkjgnrcnvdlwe.supabase.co/functions/v1/oauth-token',
        authorizeUrl: 'https://api.supabase.com/v1/oauth/authorize',
        apiUrl: 'https://api.supabase.com/v1'
    }),

    /** Clé chrome.storage.session de la connexion OAuth en cours (tokens temporaires). */
    OAUTH_SESSION_KEY: 'cr_oauth_session',

    /** Préfixe des enregistrements locaux par épisode. */
    EPISODE_KEY_PREFIX: 'cr_episode:',

    /** Valeur d'une touche non assignée. */
    UNASSIGNED: 'UNASSIGNED',

    /** Actions à touche unique, dans l'ordre d'affichage des réglages. */
    SINGLE_HOTKEY_ACTIONS: Object.freeze([
        'togglePlay', 'toggleFullscreen', 'reloadStream', 'openMenu', 'addAuto', 'openIntro', 'openOutro'
    ]),

    /** Actions multi-touches (avec une durée en secondes). */
    SEEK_HOTKEY_ACTIONS: Object.freeze(['forward', 'backward']),
    /** Plus petit pas d'avance/recul des raccourcis (secondes) ; aussi leur précision. */
    SEEK_STEP: 0.01,

    DEFAULT_HOTKEYS: Object.freeze({
        forward: [{ key: 'KeyS', time: 85 }],
        backward: [{ key: 'KeyQ', time: 85 }],
        openIntro: { key: 'KeyI' },
        openOutro: { key: 'KeyO' },
        addAuto: { key: 'KeyU' },
        openMenu: { key: 'KeyM' },
        togglePlay: { key: 'Space' },
        toggleFullscreen: { key: 'KeyF' },
        reloadStream: { key: 'KeyR' }
    }),

    COUNTDOWN: Object.freeze({ default: 3, min: 1, max: 15 }),

    /** Délai avant la fermeture auto du menu ouvert par un ajout rapide (secondes). */
    MENU_AUTO_CLOSE: Object.freeze({ default: 5, min: 1, max: 60, step: 0.1 }),

    /** Durée par défaut d'un segment ajouté (secondes). */
    DEFAULT_SEGMENT_LENGTH: 90,

    /** Marge conservée avant la fin pour laisser Crunchyroll lancer l'épisode suivant. */
    END_MARGIN: 2,

    /** Messages échangés avec le service worker. */
    MESSAGES: Object.freeze({
        fetchEpisode: 'supabase:fetchEpisode',
        upsertSegment: 'supabase:upsertSegment',
        deleteSegment: 'supabase:deleteSegment',
        testConnection: 'supabase:testConnection',
        oauthStart: 'oauth:start',
        oauthStatus: 'oauth:status',
        oauthSelect: 'oauth:select',
        oauthCreate: 'oauth:create',
        oauthCancel: 'oauth:cancel'
    })
});
