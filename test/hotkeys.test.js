const test = require('node:test');
const assert = require('node:assert/strict');
const loadScripts = require('./load-scripts');

class FakeElement {
    constructor(tagName, type) { Object.assign(this, { tagName, type }); }
    closest() { return null; }
}

/** Appuie sur une touche avec `target` focalisé ; retourne le nombre de lecture/pause déclenchés. */
function press(code, target) {
    let listener = null;
    let toggles = 0;
    const togglePlay = () => { toggles += 1; };
    const none = { key: '' };
    const hotkeys = {
        togglePlay: { key: code }, toggleFullscreen: none, reloadStream: none, openMenu: none,
        openIntro: none, openOutro: none, addAuto: none, forward: [], backward: []
    };
    const { Hotkeys } = loadScripts(['src/content/hotkeys.js'], ['Hotkeys'], {
        Element: FakeElement,
        HTMLElement: FakeElement,
        window: { addEventListener: (name, fn) => { if (name === 'keydown') listener = fn; } },
        document: { activeElement: target, querySelector: () => null },
        Session: { episodeId: 'X', isEnabled: () => true },
        Settings: { get: () => hotkeys },
        Player: { video: {}, togglePlay }
    });
    Hotkeys.install();
    listener({
        code, target, composedPath: () => [target],
        preventDefault() {}, stopPropagation() {}, stopImmediatePropagation() {}
    });
    return toggles;
}

test('a focused button or checkbox only keeps Space and Enter', () => {
    for (const target of [new FakeElement('BUTTON', 'button'), new FakeElement('INPUT', 'checkbox')]) {
        assert.equal(press('KeyK', target), 1);
        assert.equal(press('Space', target), 0);
        assert.equal(press('Enter', target), 0);
    }
});

test('typing in a field never triggers a hotkey', () => {
    for (const target of [new FakeElement('INPUT', 'text'), new FakeElement('TEXTAREA'), new FakeElement('SELECT')]) {
        assert.equal(press('KeyK', target), 0);
    }
});
