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
    const frame = { src: 'https://ansembed.net/embed-1.html', contentWindow: frameWindow };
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
        addEventListener: () => {}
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
