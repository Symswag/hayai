const test = require('node:test');
const assert = require('node:assert/strict');
const loadScripts = require('./load-scripts');

const { Settings, CR } = loadScripts(['src/shared/constants.js', 'src/shared/settings.js'], ['Settings', 'CR']);
const plain = (value) => JSON.parse(JSON.stringify(value));

test('normalizeHotkeys fills missing actions with defaults', () => {
    const hotkeys = plain(Settings.normalizeHotkeys({ openMenu: { key: 'KeyX' }, forward: [{ key: 'KeyD', time: '5' }] }));
    assert.deepEqual(hotkeys.openMenu, { key: 'KeyX' });
    assert.deepEqual(hotkeys.togglePlay, { key: 'Space' });
    assert.deepEqual(hotkeys.forward, [{ key: 'KeyD', time: 5 }]);
    assert.deepEqual(hotkeys.backward, [{ key: 'KeyQ', time: 85 }]);
});

test('normalizeHotkeys drops malformed seek entries', () => {
    const hotkeys = Settings.normalizeHotkeys({ forward: [null, { time: 4 }, { key: 'KeyA', time: -3 }] });
    assert.deepEqual(plain(hotkeys.forward), [{ key: 'KeyA', time: 1 }]);
});

test('normalizeCountdown clamps to the allowed range', () => {
    assert.equal(Settings.normalizeCountdown(undefined), 3);
    assert.equal(Settings.normalizeCountdown('7'), 7);
    assert.equal(Settings.normalizeCountdown(0), 1);
    assert.equal(Settings.normalizeCountdown(99), 15);
});

test('menuAutoCloseResume defaults to true', () => {
    assert.equal(Settings.get('menuAutoCloseResume'), true);
});

test('normalizeMenuAutoClose clamps to the allowed range', () => {
    assert.equal(Settings.normalizeMenuAutoClose(undefined), 5);
    assert.equal(Settings.normalizeMenuAutoClose(''), 5);
    assert.equal(Settings.normalizeMenuAutoClose('12'), 12);
    assert.equal(Settings.normalizeMenuAutoClose('1.5'), 1.5);
    assert.equal(Settings.normalizeMenuAutoClose(2.34), 2.3);
    assert.equal(Settings.normalizeMenuAutoClose(0), 1);
    assert.equal(Settings.normalizeMenuAutoClose(600), 60);
});

test('normalizeSkipTypes defaults every type to enabled', () => {
    assert.deepEqual(plain(Settings.normalizeSkipTypes({ outro: false, bogus: true })),
        { intro: true, outro: false, recap: true, preview: true });
});

test('normalizeUrl trims whitespace and trailing slashes', () => {
    assert.equal(Settings.normalizeUrl('  https://abc.supabase.co//  '), 'https://abc.supabase.co');
    assert.equal(Settings.normalizeUrl(undefined), '');
});

test('normalizeSeekTime keeps hundredths and enforces the minimum step', () => {
    assert.equal(Settings.normalizeSeekTime('0.05'), 0.05);
    assert.equal(Settings.normalizeSeekTime(2.345), 2.35);
    assert.equal(Settings.normalizeSeekTime(0.004), 1);
    assert.equal(Settings.normalizeSeekTime('abc'), 1);
    assert.equal(Settings.normalizeSeekTime(85), 85);
    const hotkeys = Settings.normalizeHotkeys({ forward: [{ key: 'KeyD', time: 0.01 }] });
    assert.equal(hotkeys.forward[0].time, 0.01);
});

test('normalizeDisabledPlatforms keeps known platform IDs only', () => {
    assert.deepEqual(plain(Settings.normalizeDisabledPlatforms(undefined)), []);
    assert.deepEqual(plain(Settings.normalizeDisabledPlatforms(['adn', 'adn', 'unknown'])), ['adn']);
    assert.deepEqual(plain(Settings.normalizeDisabledPlatforms('adn')), []);
});

test('every platform is enabled by default', () => {
    assert.equal(Settings.isPlatformEnabled('crunchyroll'), true);
    assert.equal(Settings.isPlatformEnabled('adn'), true);
});

test('auto next episode is on by default', () => {
    assert.equal(Settings.get('autoNextEpisode'), true);
});

test('every platform feature is a known boolean setting with a storage key', () => {
    for (const platform of CR.PLATFORMS) {
        for (const name of platform.features) {
            assert.equal(typeof Settings.get(name), 'boolean', name);
        }
    }
});
