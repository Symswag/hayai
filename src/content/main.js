// =====================================================================
// Point d'entrée du content script : charge les réglages puis suit la
// navigation (Crunchyroll est une SPA) et l'apparition du lecteur.
// =====================================================================
'use strict';

(() => {
    /** Délai minimal entre deux vérifications déclenchées par des mutations du DOM. */
    const SYNC_THROTTLE_MS = 250;
    /** Vérification de secours (navigation pushState sans mutation du DOM). */
    const FALLBACK_SYNC_MS = 1000;

    const boundVideos = new WeakSet();
    const frameLoopVideos = new WeakSet();
    /** Vidéos dont la fin a déjà été traitée (`ended` ou blocage en fin de flux). */
    const finishedVideos = new WeakSet();
    /** Durée sans progression, en fin de vidéo, au bout de laquelle l'épisode est tenu pour fini. */
    const STALL_END_MS = 1500;

    // ------------------------------------------------------------------
    // Moteur de skip
    // ------------------------------------------------------------------
    function onPlaybackTick() {
        const video = Player.video;
        if (!video || !Session.episodeId || Player.isSeeking()) return;

        const active = SegmentLogic.activeSegments(SegmentStore.get(Session.episodeId), Settings.get('skipTypes'));
        const currentTime = video.currentTime;

        const lead = Settings.get('countdownSec');
        const upcoming = video.paused ? null : SegmentLogic.findUpcoming(active, currentTime, lead);
        if (upcoming) Countdown.show(upcoming.start - currentTime, lead);
        else Countdown.hide();

        const target = SegmentLogic.computeSkipTarget(active, currentTime, video.duration);
        if (target !== null) {
            Countdown.hide();
            Player.seek(target);
        }
    }

    /** Fin de l'épisode : passage au suivant, sur les plateformes qui le permettent. */
    function onEnded(video) {
        if (finishedVideos.has(video)) return;
        finishedVideos.add(video);
        if (video !== Player.video || !Session.isEnabled()) return;
        if (Settings.get('autoNextEpisode') && Platform.current.nextEpisode) Platform.current.nextEpisode();
    }

    /** La vidéo attend des données tout près de sa fin : si elle n'avance plus, c'est la fin. */
    function watchStalledEnd(video) {
        const time = video.currentTime;
        if (video.ended || !SegmentLogic.isAtStalledEnd(time, video.duration)) return;
        setTimeout(() => {
            if (video.ended || video.paused || video.currentTime !== time) return;
            if (SegmentLogic.isAtStalledEnd(video.currentTime, video.duration)) onEnded(video);
        }, STALL_END_MS);
    }

    /** Retour en arrière après la fin (revoir, déplacement) : la prochaine fin comptera. */
    function rearmEnd(video) {
        if (!SegmentLogic.isAtStalledEnd(video.currentTime, video.duration)) finishedVideos.delete(video);
    }

    function redrawHighlights() {
        if (Player.video && Session.episodeId) {
            Highlights.draw(SegmentStore.get(Session.episodeId), Player.video.duration);
        }
    }

    /**
     * `timeupdate` ne se déclenche que toutes les ~250 ms : pendant la lecture,
     * on vérifie aussi à chaque image affichée pour sauter au bon moment.
     */
    function startFrameLoop(video) {
        if (typeof video.requestVideoFrameCallback !== 'function' || frameLoopVideos.has(video)) return;
        frameLoopVideos.add(video);
        const step = () => {
            if (video.paused || video.ended || !video.isConnected) {
                frameLoopVideos.delete(video);
                return;
            }
            if (video === Player.video) onPlaybackTick();
            video.requestVideoFrameCallback(step);
        };
        video.requestVideoFrameCallback(step);
    }

    function bindVideo(video) {
        if (boundVideos.has(video)) return;
        boundVideos.add(video);
        ['timeupdate', 'playing', 'loadeddata', 'seeked'].forEach((name) => video.addEventListener(name, onPlaybackTick));
        video.addEventListener('playing', () => startFrameLoop(video));
        if (!video.paused) startFrameLoop(video);
        video.addEventListener('pause', () => Countdown.hide());
        video.addEventListener('ended', () => onEnded(video));
        ['waiting', 'stalled'].forEach((name) => video.addEventListener(name, () => watchStalledEnd(video)));
        ['seeked', 'playing'].forEach((name) => video.addEventListener(name, () => rearmEnd(video)));
        ['loadedmetadata', 'durationchange'].forEach((name) => video.addEventListener(name, redrawHighlights));
        if (video.readyState >= HTMLMediaElement.HAVE_CURRENT_DATA) onPlaybackTick();
    }

    // ------------------------------------------------------------------
    // Navigation et injection de l'interface
    // ------------------------------------------------------------------
    function onEpisodeChange(episodeId) {
        Session.episodeId = episodeId;
        Countdown.hide();
        Menu.close();
        Menu.resetAutofill();
        if (episodeId) SegmentStore.load(episodeId);
    }

    /** Retire tout ce qui a été injecté (plateforme désactivée depuis le popup). */
    function removeInterface() {
        Player.detach();
        Countdown.unmount();
        Menu.unmount();
        PlayerButton.unmount();
        Highlights.clear();
    }

    /** Vérifie l'épisode courant et (ré)injecte l'interface si le lecteur a été re-rendu. */
    function sync() {
        const episodeId = Session.readEpisodeIdFromUrl();
        if (episodeId !== Session.episodeId) onEpisodeChange(episodeId);

        if (!Session.isEnabled()) {
            removeInterface();
            return;
        }
        if (!episodeId || !Player.attach()) {
            Player.detach();
            return;
        }

        bindVideo(Player.video);
        Countdown.mount(Player.video);
        Menu.mount(Player.container);
        PlayerButton.mount(Player.container);
        redrawHighlights();
    }

    let syncTimer = null;
    function scheduleSync() {
        if (syncTimer !== null) return;
        syncTimer = setTimeout(() => {
            syncTimer = null;
            sync();
        }, SYNC_THROTTLE_MS);
    }

    // ------------------------------------------------------------------
    // Écouteurs globaux
    // ------------------------------------------------------------------
    function closeMenuOnOutsideClick(event) {
        if (!Menu.isOpen()) return;
        const inside = Menu.element.contains(event.target) || PlayerButton.element?.contains(event.target);
        if (!inside) Menu.close();
    }

    function installListeners() {
        Hotkeys.install();
        window.addEventListener('pointerdown', closeMenuOnOutsideClick, true);
        window.addEventListener('popstate', scheduleSync);
        new MutationObserver(scheduleSync).observe(document.documentElement, { childList: true, subtree: true });
        setInterval(scheduleSync, FALLBACK_SYNC_MS);

        SegmentStore.onChange((episodeId) => {
            if (episodeId !== Session.episodeId) return;
            Menu.renderSavedList();
            redrawHighlights();
        });
        SegmentStore.onStatus((episodeId, status) => {
            if (episodeId === Session.episodeId) Menu.setStatus(status);
        });
        Settings.onChange((changed) => {
            if (changed.includes('skipTypes')) Menu.syncSkipTypeCheckboxes();
            if (changed.includes('disabledPlatforms')) sync();
            const credentialsChanged = changed.includes('supabaseUrl') || changed.includes('supabaseKey');
            if (credentialsChanged && Session.episodeId) SegmentStore.load(Session.episodeId);
        });
    }

    async function start() {
        // Thème de la plateforme : content.css règle --cr-accent selon cette classe.
        if (Platform.current) document.documentElement.classList.add(`cr-platform-${Platform.current.id}`);
        await Settings.load();
        installListeners();
        sync();
    }

    start().catch((error) => console.error('[Hayai] Initialisation failed:', error));
})();
