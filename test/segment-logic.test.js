const test = require('node:test');
const assert = require('node:assert/strict');
const loadScripts = require('./load-scripts');

const { SegmentLogic } = loadScripts(
    ['src/shared/constants.js', 'src/content/segment-logic.js'],
    ['SegmentLogic']
);

const ALL = { intro: true, outro: true, recap: true, preview: true };
// Les objets venant du contexte vm ont un autre prototype : comparer via JSON.
const plain = (value) => JSON.parse(JSON.stringify(value));

test('activeSegments keeps enabled, valid segments sorted by start', () => {
    const segments = {
        outro: { start: 1300, end: 1390 },
        intro: { start: 60, end: 150 },
        recap: { start: 10, end: 5 } // invalide
    };
    const active = SegmentLogic.activeSegments(segments, { ...ALL, outro: false });
    assert.deepEqual(plain(active), [{ type: 'intro', start: 60, end: 150 }]);
});

test('computeSkipTarget jumps to the end of the current segment', () => {
    const active = SegmentLogic.activeSegments({ intro: { start: 60, end: 150 } }, ALL);
    assert.equal(SegmentLogic.computeSkipTarget(active, 59, 1400), null);
    assert.equal(SegmentLogic.computeSkipTarget(active, 60, 1400), 150);
    assert.equal(SegmentLogic.computeSkipTarget(active, 149.6, 1400), null); // tolérance de fin
});

test('computeSkipTarget chains overlapping and adjacent segments', () => {
    const active = SegmentLogic.activeSegments({
        recap: { start: 0, end: 60 },
        intro: { start: 60, end: 150 },
        preview: { start: 100, end: 200 }
    }, ALL);
    assert.equal(SegmentLogic.computeSkipTarget(active, 10, 1400), 200);
});

test('computeSkipTarget stops before the end of the video', () => {
    const active = SegmentLogic.activeSegments({ outro: { start: 1300, end: 1400 } }, ALL);
    assert.equal(SegmentLogic.computeSkipTarget(active, 1300, 1400), 1398);
    assert.equal(SegmentLogic.computeSkipTarget(active, 1398, 1400), null);
    assert.equal(SegmentLogic.computeSkipTarget(active, 1300, NaN), null);
});

test('isAtStalledEnd spots playback stuck just before the announced duration', () => {
    assert.equal(SegmentLogic.isAtStalledEnd(1421.351806, 1421.503411), true);
    assert.equal(SegmentLogic.isAtStalledEnd(1421.5, 1421.5), true);
    assert.equal(SegmentLogic.isAtStalledEnd(1415.76, 1421.42), false);
    assert.equal(SegmentLogic.isAtStalledEnd(10, NaN), false);
    assert.equal(SegmentLogic.isAtStalledEnd(0, Infinity), false);
});

test('findUpcoming returns the segment starting within the lead time', () => {
    const active = SegmentLogic.activeSegments({ intro: { start: 60, end: 150 } }, ALL);
    assert.equal(SegmentLogic.findUpcoming(active, 56, 3), null);
    assert.equal(SegmentLogic.findUpcoming(active, 57.5, 3).type, 'intro');
    assert.equal(SegmentLogic.findUpcoming(active, 60, 3), null);
});

test('guessType follows the position in the episode', () => {
    assert.equal(SegmentLogic.guessType(30, 1400), 'intro');
    assert.equal(SegmentLogic.guessType(90, 1400), 'recap');
    assert.equal(SegmentLogic.guessType(1200, 1400), 'outro');
    assert.equal(SegmentLogic.guessType(1350, 1400), 'preview');
});

test('smartSegment follows the position in the episode', () => {
    const smart = (time, segments = {}) => ({ ...SegmentLogic.smartSegment(segments, time, 1400) });
    assert.deepEqual(smart(100), { type: 'intro', start: 100, end: 190 });
    assert.deepEqual(smart(800), { type: 'outro', start: 800, end: 890 });
    assert.deepEqual(smart(1350), { type: 'preview', start: 1350, end: 1400 });
});

test('smartSegment adds a preview up to the end once an outro is saved', () => {
    const segments = { outro: { start: 1100, end: 1190 } };
    const smart = (time) => ({ ...SegmentLogic.smartSegment(segments, time, 1400) });
    assert.deepEqual(smart(1190), { type: 'preview', start: 1190, end: 1400 });
    // L'outro réel peut être plus court que les 90 s enregistrées.
    assert.deepEqual(smart(1180), { type: 'preview', start: 1180, end: 1400 });
    // Avant l'outro : on le corrige ; en première moitié : toujours l'intro.
    assert.equal(smart(1090).type, 'outro');
    assert.equal(smart(100).type, 'intro');
});

test('defaultEnd is capped by the duration', () => {
    assert.equal(SegmentLogic.defaultEnd(100, 1400), 190);
    assert.equal(SegmentLogic.defaultEnd(1350, 1400), 1400);
    assert.equal(SegmentLogic.defaultEnd(100, NaN), 190);
});
