const test = require('node:test');
const assert = require('node:assert/strict');
const loadScripts = require('./load-scripts');

const { Platform, CrunchyrollPlatform, AdnPlatform } = loadScripts(
    ['src/content/platforms/crunchyroll.js', 'src/content/platforms/adn.js', 'src/content/platform.js'],
    ['Platform', 'CrunchyrollPlatform', 'AdnPlatform']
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
