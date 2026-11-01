require('../tools/ts-loader.cjs');
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { computeDirectCoverGraph, slotsOverlap } = require('../assets/mods/base-card/CardCoverGeometry.ts');

function fanSlot(id, x, zIndex) {
    return {
        id,
        x,
        y: 0,
        width: 162,
        height: 243,
        rotation: 0,
        zIndex,
        initialFaceUp: false,
        coveredBy: [],
        covers: [],
        figmaCard: { side: 'front', assetName: 'poker_spade_black_01' },
    };
}

test('direct cover drops a far fan card when a middle card blocks the overlap', () => {
    const slots = [
        fanSlot('slot_001', -80, 1),
        fanSlot('slot_002', -40, 2),
        fanSlot('slot_003', 0, 3),
    ];
    assert.ok(slotsOverlap(slots[0], slots[2]));
    const graph = computeDirectCoverGraph(slots);
    assert.deepEqual(graph.coveredBy.get('slot_001'), ['slot_002']);
    assert.deepEqual(graph.coveredBy.get('slot_002'), ['slot_003']);
    assert.deepEqual(graph.coveredBy.get('slot_003'), []);
});
