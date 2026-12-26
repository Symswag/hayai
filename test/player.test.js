const test = require('node:test');
const assert = require('node:assert/strict');
const loadScripts = require('./load-scripts');

/** Page Crunchyroll dont la barre de progression ignore les événements simulés. */
function crunchyrollPlayer(video) {
    const slider = { step: '0.25', value: '0', dispatchEvent: () => true };
    class FakeEvent {}
    const { Player } = loadScripts(
        [
            'src/shared/constants.js',
            'src/content/platforms/crunchyroll.js',
            'src/content/platforms/adn.js',
            'src/content/platforms/anime-sama.js',
            'src/content/platform.js',
            'src/content/player.js'
        ],
        ['Player'],
        {
            URL,
            performance,
            Event: FakeEvent,
            MouseEvent: FakeEvent,
            location: { hostname: 'www.crunchyroll.com' },
            document: { querySelector: (selector) => (selector === 'video' ? video : slider) }
        }
    );
    video.parentElement = { parentElement: {} };
    assert.ok(Player.attach());
    return Player;
}

test('seeking on Crunchyroll moves the video itself, not only the progress bar', () => {
    const video = { currentTime: 284.27, duration: 1430.389 };
    const player = crunchyrollPlayer(video);

    player.seek(314.27);
    assert.equal(video.currentTime, 314.27);
    player.seekBy(10);
    assert.equal(video.currentTime, 324.27);
    player.seekBy(-1000);
    assert.equal(video.currentTime, 0);
    player.seekBy(5000);
    assert.equal(video.currentTime, 1430.389);
});
