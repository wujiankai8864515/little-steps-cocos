require('../tools/ts-loader.cjs');
const { test } = require('node:test'), assert = require('node:assert/strict'), Module = require('module');
class Vector { constructor(x = 0, y = 0, z = 0) { Object.assign(this, { x, y, z }); } clone() { return new Vector(this.x, this.y, this.z); } }
class Sprite {}
const running = new Set(), paths = [], drawWaiters = [];
class NativeTween {
    constructor(target) { this.target = target; this.actions = []; this.pendingCall = null; this.elapsed = 0; this.done = null; }
    delay(duration) { this.actions.push({ duration, values: {}, calls: [] }); return this; }
    to(duration, values, options) {
        if (this.pendingCall) {
            const last = this.actions[this.actions.length - 1];
            if (last) last.calls.push(this.pendingCall);
            this.pendingCall = null;
        }
        this.actions.push({ duration, values, options, calls: [] });
        return this;
    }
    call(fn) { this.pendingCall = fn; this.done = fn; return this; }
    start() {
        if (this.pendingCall) {
            const last = this.actions[this.actions.length - 1];
            if (last) last.calls.push(this.pendingCall);
            this.pendingCall = null;
        }
        this.startPosition = this.target.position.clone();
        this.startScale = this.target.scale.clone();
        this.startAngle = this.target.angle;
        running.add(this); paths.push(this); return this;
    }
    stop() { running.delete(this); }
    step(dt) {
        this.elapsed += dt;
        let consumed = this.elapsed;
        for (let index = 0; index < this.actions.length; index++) {
            const action = this.actions[index];
            if (consumed < action.duration) {
                const t = consumed / action.duration;
                const eased = t < .5 ? 2 * t * t : 1 - (-2 * t + 2) ** 2 / 2;
                if (action.values.position) {
                    const start = this.startPosition, end = action.values.position;
                    this.target.position = new Vector(...['x', 'y', 'z'].map(axis => start[axis] + (end[axis] - start[axis]) * eased));
                }
                if (action.values.scale) {
                    const start = this.startScale, end = action.values.scale;
                    this.target.scale = new Vector(...['x', 'y', 'z'].map(axis => start[axis] + (end[axis] - start[axis]) * eased));
                }
                if (action.values.angle !== undefined) {
                    this.target.angle = this.startAngle + (action.values.angle - this.startAngle) * eased;
                }
                this.samples ??= [];
                this.samples.push({ position: this.target.position.clone(), angle: this.target.angle });
                return;
            }
            consumed -= action.duration;
            action.calls.forEach(fn => fn());
            if (action.values.position) this.target.position = action.values.position.clone();
            if (action.values.scale) this.target.scale = action.values.scale.clone();
            if (action.values.angle !== undefined) this.target.angle = action.values.angle;
        }
        running.delete(this);
        if (this.done) this.done();
    }
}
const original = Module._load;
Module._load = function(id, ...args) { if (id === 'cc') return {
    _decorator: { ccclass: () => value => value, property: () => () => {} },
    Component: class { constructor() { this.node = { isValid: true }; } }, Sprite, Vec3: Vector,
    Director: { EVENT_AFTER_DRAW: 'after-draw' },
    director: { once(_event, cb) { drawWaiters.push(cb); } },
    tween: target => new NativeTween(target),
}; return original.call(this, id, ...args); };
const { GamePresentation } = require('../assets/mods/base-card/GamePresentation.ts');
const { CardSpriteLoader } = require('../assets/mods/base-card/CardSpriteLoader.ts');
const { ROLLBACK_TIMING, rollbackFlyDelayForRevealCount, rollbackFlyDurationForRevealCount } = require('../assets/mods/base-card/GameVisualTypes.ts');
Module._load = original;
CardSpriteLoader.loadSpriteFrame = async name => ({ name });
function fixture(boardChildren = {}) {
    running.clear(); paths.length = 0; drawWaiters.length = 0;
    const make = (name, x, y) => ({ name, isValid: true, position: new Vector(x, y), scale: new Vector(1, 1, 1), angle: 0,
        setScale(x, y, z = 1) { this.scale = new Vector(x, y, z); },
        sprite: { spriteFrame: { name: 'played-card' } }, getComponent(type) { return type === Sprite ? this.sprite : null; },
        destroy() { this.isValid = false; } });
    const current = make('current', 0, 0), wild = make('wild', 400, 0), backup = make('backup', -300, 0), copies = [];
    const board = { getChildByName: id => boardChildren[id] ?? null };
    const page = new GamePresentation(); page._level = { slots: [{ id: 'slot', rotation: 18 }] };
    const sounds = []; page.playCardSound = kind => sounds.push(kind);
    page.findNode = id => id === 'content' ? board : id === 'current' ? current : id === 'wild' ? { getChildByName: () => wild } : null;
    page.rootPositionOf = node => node.position.clone(); page.worldToRoot = value => value;
    page.boardSlotWorldPosition = () => new Vector(150, 500); page.boardSlotScaleFor = () => new Vector(.9, .9, 1);
    page.targetScaleFor = () => new Vector(1, 1, 1); page.getTopBackupNode = count => { assert.equal(count, 3); return backup; };
    page.cardShadowFor = () => ({ setSimulatedHeight() {} });
    page.createFlyingVisual = (source, name) => { const copy = make(name, source.position.x, source.position.y);
        copy.sprite.spriteFrame = source.sprite.spriteFrame; copies.push(copy); return copy; };
    page.tweenBoardFlight = () => { throw new Error('undo must not reverse the board flight'); };
    return { page, current, copies, sounds, board };
}
async function settle(work) {
    let done = false; work.finally(() => done = true).catch(() => {});
    for (let frame = 0; frame < 80 && !done; frame++) {
        await Promise.resolve(); await Promise.resolve(); await Promise.resolve();
        while (drawWaiters.length) drawWaiters.shift()();
        for (const value of [...running]) value.step(.04);
    }
    await work;
}
function straightPaths(expectAngle = false, expectedDuration = ROLLBACK_TIMING.flyDuration) {
    assert.equal(running.size, 0);
    for (const path of paths) {
        if (!path.target.name.startsWith('rollback')) continue;
        const slide = path.actions.find(action => action.values.position);
        assert.ok(slide);
        assert.equal(slide.options.easing, 'sineInOut');
        assert.equal(slide.duration, expectedDuration);
        if (expectAngle && path.target.name === 'rollbackBoard') {
            assert.equal(slide.values.angle, 18);
            const angles = (path.samples ?? []).map(sample => sample.angle);
            assert.ok(angles.length > 1);
            assert.ok(angles.some(angle => angle > 0 && angle < 18));
        }
        const end = slide.values.position;
        for (const sample of path.samples ?? []) {
            const start = path.startPosition, p = sample.position;
            assert.ok(Math.abs((p.x - start.x) * (end.y - start.y) - (p.y - start.y) * (end.x - start.x)) < 1e-6);
            assert.ok(p.y >= Math.min(start.y, end.y) && p.y <= Math.max(start.y, end.y));
        }
    }
}
test('board undo flips revealed slots back, waits, then slides the played card', async () => {
    const revealed = { name: 'cover-a', isValid: true, position: new Vector(10, 20), scale: new Vector(1, 1, 1), angle: 0,
        sprite: { spriteFrame: { name: 'face-up' } }, getComponent(type) { return type === Sprite ? this.sprite : null; } };
    const order = [];
    const { page, current, copies } = fixture({ 'cover-a': revealed });
    const originalTween = page.visualTween.bind(page);
    page.visualTween = target => {
        if (target === revealed) order.push('flip');
        return originalTween(target);
    };
    await settle(page.animateRollback({
        kind: 'board', slotId: 'slot', usedWild: false, revealedSlotIds: ['cover-a'],
    }, {}, 'ordinary-current'));
    assert.equal(revealed.sprite.spriteFrame.name, 'poker_back_01');
    assert.deepEqual(order, ['flip']);
    assert.equal(current.sprite.spriteFrame.name, 'ordinary-current');
    assert.deepEqual(copies.map(copy => [copy.name, copy.position.x, copy.position.y]), [['rollbackBoard', 150, 500]]);
    assert.ok(Math.abs(copies[0].angle - 18) < 0.01);
    straightPaths(true, rollbackFlyDurationForRevealCount(1)); page.onDestroy();
});
test('wild-assisted board undo slides the played card to its slot and returns the wild to its tool', async () => {
    const { page, current, copies, sounds } = fixture();
    await settle(page.animateRollback({ kind: 'board', slotId: 'slot', usedWild: true }, {}, 'ordinary-current'));
    assert.equal(current.sprite.spriteFrame.name, 'ordinary-current');
    assert.deepEqual(copies.map(copy => [copy.name, copy.sprite.spriteFrame.name, copy.position.x, copy.position.y]), [
        ['rollbackBoard', 'played-card', 150, 500], ['rollbackWild', 'poker_wild', 400, 0],
    ]);
    assert.ok(copies.every(copy => !copy.isValid)); assert.deepEqual(sounds, ['undo']); straightPaths(); page.onDestroy();
});
test('stock undo flips the current card to its back before sliding to the top backup slot', async () => {
    const { page, current, copies } = fixture();
    await settle(page.animateRollback({ kind: 'stock' }, { stockRemainingCount: 3 }, 'ordinary-current'));
    assert.equal(current.sprite.spriteFrame.name, 'ordinary-current');
    assert.equal(copies[0].name, 'rollbackStock');
    const stockPaths = paths.filter(path => path.target.name === 'rollbackStock');
    assert.ok(stockPaths.some(path => path.actions.some(action => action.values.scale)));
    assert.ok(stockPaths.some(path => path.actions.some(action => action.values.position)));
    assert.equal(copies[0].sprite.spriteFrame.name, 'poker_back_01');
    assert.deepEqual(copies[0].position, new Vector(-300, 0));
    page.onDestroy();
});
test('wild prepare flies in one linear segment without arc tweens', async () => {
    const { page, current, copies, sounds } = fixture();
    await settle(page.animateWildToCurrent());
    assert.equal(copies.length, 1);
    assert.equal(copies[0].name, 'wildToCurrent');
    assert.equal(current.sprite.spriteFrame.name, 'poker_wild');
    assert.deepEqual(sounds, ['draw']);
    assert.ok(!copies[0].isValid);
    const wildTween = paths.find(p => p.target.name === 'wildToCurrent');
    assert.ok(wildTween);
    const moves = wildTween.actions.filter(a => a.values.position);
    assert.equal(moves.length, 1);
    assert.equal(moves[0].options.easing, 'linear');
    assert.equal(moves[0].duration, 0.36);
    page.onDestroy();
});
test('cancelling a pending wild returns it only to its tool, and interruption clears both undo copies', async () => {
    let f = fixture(); f.current.sprite.spriteFrame = { name: 'poker_wild' };
    await settle(f.page.animateRollback({ kind: 'wild' }, {}, 'ordinary-current'));
    assert.equal(f.copies.length, 1); assert.equal(f.copies[0].position.x, 400); straightPaths(); f.page.onDestroy();
    f = fixture();
    const work = f.page.animateRollback({ kind: 'board', slotId: 'slot', usedWild: true }, {}, 'ordinary-current');
    for (let i = 0; i < 8; i++) await Promise.resolve();
    assert.equal(running.size, 2); f.page.cancelVisuals();
    await assert.rejects(work, /失效/); assert.equal(running.size, 0);
    assert.ok(f.copies.every(copy => !copy.isValid)); f.page.onDestroy();
});
test('rollback fly timing aligns flight end with flip-back end', () => {
    assert.equal(ROLLBACK_TIMING.flipBackDurationPerCard, 0.32);
    assert.equal(rollbackFlyDurationForRevealCount(0), 0.36);
    assert.equal(rollbackFlyDurationForRevealCount(1), 0.32);
    assert.equal(rollbackFlyDelayForRevealCount(1), 0);
    assert.equal(rollbackFlyDelayForRevealCount(3), 0.6);
    assert.equal(rollbackFlyDurationForRevealCount(3), 0.36);
});
