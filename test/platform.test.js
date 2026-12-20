const test = require('node:test');
const assert = require('node:assert/strict');
const loadScripts = require('./load-scripts');

const { Platform, CrunchyrollPlatform, AdnPlatform, AnimeSamaPlatform, AnimeSamaBridge } = loadScripts(
    [
        'src/shared/constants.js',
        'src/content/platforms/crunchyroll.js',
        'src/content/platforms/adn.js',
        'src/content/platforms/anime-sama.js',
        'src/content/platform.js',
        'src/content/bridges/anime-sama.js'
    ],
    ['Platform', 'CrunchyrollPlatform', 'AdnPlatform', 'AnimeSamaPlatform', 'AnimeSamaBridge'],
    { URL }
);

test('forHost picks the Crunchyroll adapter for its domains only', () => {
    assert.equal(Platform.forHost('www.crunchyroll.com'), CrunchyrollPlatform);
    assert.equal(Platform.forHost('crunchyroll.com'), CrunchyrollPlatform);
    assert.equal(Platform.forHost('notcrunchyroll.com'), null);
    assert.equal(Platform.forHost('example.com'), null);
});

test('Crunchyroll episode IDs stay unprefixed', () => {
    assert.equal(CrunchyrollPlatform.episodeId('/fr/watch/GG1U2Q5VD/some-title'), 'GG1U2Q5VD');
    assert.equal(CrunchyrollPlatform.episodeId('/watch/GG1U2Q5VD'), 'GG1U2Q5VD');
    assert.equal(CrunchyrollPlatform.episodeId('/series/GY8VEQ95Y/title'), null);
});

test('forHost picks the ADN adapter for its domains', () => {
    assert.equal(Platform.forHost('animationdigitalnetwork.com'), AdnPlatform);
    assert.equal(Platform.forHost('www.animationdigitalnetwork.com'), AdnPlatform);
    assert.equal(Platform.forHost('animationdigitalnetwork.de'), AdnPlatform);
    assert.equal(Platform.forHost('animationdigitalnetwork.com.evil.io'), null);
});

test('ADN episode IDs are the prefixed video ID', () => {
    assert.equal(AdnPlatform.episodeId('/video/1311-tougen-anki/29344-episode-1'), 'adn:29344');
    assert.equal(AdnPlatform.episodeId('/video/1311-tougen-anki/29344'), 'adn:29344');
    assert.equal(AdnPlatform.episodeId('/video/1311-tougen-anki'), null);
    assert.equal(AdnPlatform.episodeId('/video/1311-tougen-anki/saison-2'), null);
});

test('forHost picks the anime-sama adapter only in a Vidmoly frame embedded by anime-sama', () => {
    const inAnimeSama = ['https://anime-sama.tv'];
    assert.equal(Platform.forHost('ansembed.net', inAnimeSama), AnimeSamaPlatform);
    assert.equal(Platform.forHost('vidmoly.to', inAnimeSama), AnimeSamaPlatform);
    assert.equal(Platform.forHost('vidmoly.net', ['https://anime-sama.fr']), AnimeSamaPlatform);
    // Ouvert seul, ou intégré par un autre site.
    assert.equal(Platform.forHost('ansembed.net'), null);
    assert.equal(Platform.forHost('ansembed.net', ['https://example.com', 'https://anime-sama.tv']), null);
    assert.equal(Platform.forHost('ansembed.net', ['https://anime-sama.tv.evil.io']), null);
    // Autres hébergeurs d'anime-sama, et anime-sama lui-même : pas de lecteur géré.
    assert.equal(Platform.forHost('voe.sx', inAnimeSama), null);
    assert.equal(Platform.forHost('anime-sama.tv'), null);
});

test('anime-sama episode keys come from the episode list label', () => {
    assert.equal(AnimeSamaBridge.episodeKey('Episode 1'), '1');
    assert.equal(AnimeSamaBridge.episodeKey(' Épisode 12 '), '12');
    assert.equal(AnimeSamaBridge.episodeKey('Episode 12,5'), '12.5');
    assert.equal(AnimeSamaBridge.episodeKey('Film 2'), 'film-2');
    assert.equal(AnimeSamaBridge.episodeKey('OAV Spécial'), 'oav-special');
    assert.equal(AnimeSamaBridge.episodeKey(''), null);
    assert.equal(AnimeSamaBridge.episodeKey(undefined), null);
});

test('anime-sama episode IDs keep the work, season and language', () => {
    assert.equal(AnimeSamaBridge.episodeId('/catalogue/firefly-wedding/saison1/vostfr/', 'Episode 1'),
        'as:firefly-wedding/saison1/vostfr/1');
    assert.equal(AnimeSamaBridge.episodeId('/catalogue/firefly-wedding/saison1/vf', 'Episode 3'),
        'as:firefly-wedding/saison1/vf/3');
    assert.equal(AnimeSamaBridge.episodeId('/catalogue/firefly-wedding/', 'Episode 1'), null);
    assert.equal(AnimeSamaBridge.episodeId('/catalogue/firefly-wedding/saison1/vostfr/', ''), null);
    assert.equal(AnimeSamaBridge.episodeId('/planning/', 'Episode 1'), null);
});

/** Page anime-sama factice : liste d'épisodes, iframe du lecteur, minuteries pilotées par le test. */
function fakeAnimeSamaPage() {
    const sent = [];
    const listeners = {};
    const intervals = [];
    const frameWindow = { postMessage: (data, origin) => sent.push({ data, origin }) };
    const select = { options: [], selectedIndex: -1 };
    const classes = new Set();
    const zone = {
        classList: { add: (c) => classes.add(c), remove: (c) => classes.delete(c), contains: (c) => classes.has(c) },
        fullscreenRequests: 0,
        refuseFullscreen: false,
        requestFullscreen() {
            this.fullscreenRequests += 1;
            return this.refuseFullscreen ? Promise.reject(new Error('no activation')) : Promise.resolve();
        }
    };
    const newFrame = () => ({
        src: 'https://ansembed.net/embed-1.html',
        contentWindow: frameWindow,
        parentElement: zone,
        fullscreenRequests: 0,
        requestFullscreen() { this.fullscreenRequests += 1; return Promise.resolve(); }
    });
    let frame = newFrame();
    const docListeners = {};
    const nextButton = {
        disabled: false,
        classList: { contains: () => false },
        click() { select.selectedIndex += 1; }
    };
    const window = {
        addEventListener: (type, fn) => { listeners[type] = fn; }
    };
    window.top = window;
    const document = {
        getElementById: (id) => ({ selectEpisodes: select, playerDF: frame, nextEpisode: nextButton })[id] || null,
        addEventListener: (type, fn) => { docListeners[type] = fn; },
        fullscreenElement: null,
        exits: 0,
        exitFullscreen() { this.exits += 1; return Promise.resolve(); }
    };
    const page = loadScripts(
        ['src/shared/constants.js', 'src/content/bridges/anime-sama.js'],
        ['CR'],
        {
            URL,
            window,
            document,
            location: { pathname: '/catalogue/firefly-wedding/saison1/vostfr/' },
            setInterval: (fn) => intervals.push(fn)
        }
    );
    return {
        sent,
        select,
        fill(count, index) {
            select.options = Array.from({ length: count }, (_, i) => ({ textContent: `Episode ${i + 1}` }));
            select.selectedIndex = index;
        },
        tick: () => intervals.forEach((fn) => fn()),
        document,
        zone,
        classes,
        get frame() { return frame; },
        /** La page remplace l'iframe (nouvel épisode). */
        replaceFrame() { frame = newFrame(); },
        /** Le navigateur change d'élément en plein écran. */
        async fullscreen(element) {
            document.fullscreenElement = element;
            docListeners.fullscreenchange();
            await new Promise((resolve) => setImmediate(resolve));
        },
        settle: () => new Promise((resolve) => setImmediate(resolve)),
        fromPlayer: (type) => listeners.message({ source: frameWindow, origin: 'https://ansembed.net', data: { type } }),
        CR: page.CR
    };
}

test('the anime-sama bridge resends the episode once the list is ready, without an iframe reload', () => {
    const page = fakeAnimeSamaPage();
    page.fromPlayer(page.CR.ANIME_SAMA.HELLO);
    assert.equal(page.sent.at(-1).data.episodeId, null);

    // La page reconstruit la liste et garde la même vidéo : l'iframe ne recharge pas.
    page.fill(12, 0);
    page.tick();
    assert.equal(page.sent.at(-1).data.episodeId, 'as:firefly-wedding/saison1/vostfr/1');

    const count = page.sent.length;
    page.tick();
    assert.equal(page.sent.length, count, 'nothing is resent while the episode stays the same');
});

test('the anime-sama bridge autoplays only in the reloaded frame after an automatic next', () => {
    const page = fakeAnimeSamaPage();
    page.fill(12, 0);
    page.fromPlayer(page.CR.ANIME_SAMA.NEXT);
    assert.equal(page.select.selectedIndex, 1);

    // L'ancienne iframe est encore là quelques instants : pas de lecture auto pour elle.
    page.tick();
    assert.deepEqual({ ...page.sent.at(-1).data }, {
        type: page.CR.ANIME_SAMA.EPISODE, episodeId: 'as:firefly-wedding/saison1/vostfr/2', autoplay: false
    });

    // La nouvelle iframe demande l'épisode : elle le lance.
    page.fromPlayer(page.CR.ANIME_SAMA.HELLO);
    assert.equal(page.sent.at(-1).data.autoplay, true);
});

test('the anime-sama bridge puts the player frame fullscreen, so it survives the next episode', async () => {
    const page = fakeAnimeSamaPage();

    // Clic sur le bouton plein écran du lecteur : c'est le cadre, qui reste, qui passe en plein écran.
    page.fromPlayer(page.CR.ANIME_SAMA.FULLSCREEN);
    await page.settle();
    assert.equal(page.zone.fullscreenRequests, 1);
    assert.ok(page.classes.has('cr-as-fullscreen'));
    await page.fullscreen(page.zone);

    // Nouvel épisode : la page remplace l'iframe, le cadre reste en plein écran.
    page.replaceFrame();
    await page.fullscreen(page.zone);
    assert.ok(page.classes.has('cr-as-fullscreen'));

    // Le bouton du nouveau lecteur sert alors à en sortir.
    page.fromPlayer(page.CR.ANIME_SAMA.FULLSCREEN);
    assert.equal(page.document.exits, 1);
    await page.fullscreen(null);
    assert.ok(!page.classes.has('cr-as-fullscreen'));
    assert.equal(page.zone.fullscreenRequests, 1);
});

test('the anime-sama bridge falls back to the frame fullscreen when the browser refuses the switch', async () => {
    const page = fakeAnimeSamaPage();
    page.zone.refuseFullscreen = true;
    page.fromPlayer(page.CR.ANIME_SAMA.FULLSCREEN);
    await page.settle();
    assert.equal(page.zone.fullscreenRequests, 1);
    assert.ok(!page.classes.has('cr-as-fullscreen'));
    assert.equal(page.frame.fullscreenRequests, 1);
});
