import { director, Director, game, Game, Node } from 'cc';

const PATCH_DONE = '__avgPlusAudioSilencerDone';
/** 预览控制台执行 `globalThis.__avgPlusAudioSilencerDone` 应为 true。 */
export const AUDIO_SILENCER_GLOBAL_FLAG = PATCH_DONE;

const SOURCE_CTOR = ['Audio', 'Source'].join('');
const SOURCE_COMP_CTOR = `${SOURCE_CTOR}Component`;
const CLIP_CTOR = ['Audio', 'Clip'].join('');
const LEGACY_ENGINE = ['audio', 'Engine'].join('');
const MAX_PATCH_FRAMES = 360;

/**
 * 工程内没有任何音频资源或业务播放代码；编辑器预览仍会加载引擎 audio 模块，
 * 可能在交互时触发空 clip / legacy 接口产生杂音。启动时统一断开所有播放入口。
 */
export function installGameAudioSilencer(): void {
    const global = globalThis as Record<string, unknown>;
    if (global[PATCH_DONE] === true) return;

    let frames = 0;
    const attempt = (): boolean => {
        const patched = patchEngineAudioEntryPoints();
        silenceLegacyAudioEngine();
        stopSceneAudioSources();
        if (patched) {
            global[PATCH_DONE] = true;
            console.info('[avg_plus] 预览/运行音频播放入口已断开');
        }
        return patched;
    };

    const scheduleRetry = (): void => {
        if (global[PATCH_DONE] === true || frames >= MAX_PATCH_FRAMES) return;
        frames++;
        if (!attempt()) director.once(Director.EVENT_AFTER_DRAW, scheduleRetry);
    };

    if (!attempt()) scheduleRetry();
    game.on(Game.EVENT_GAME_INITED, () => { attempt(); });
    director.on(Director.EVENT_AFTER_SCENE_LAUNCH, () => { attempt(); });
}

function patchEngineAudioEntryPoints(): boolean {
    const cc = (globalThis as Record<string, unknown>).cc as Record<string, unknown> | undefined;
    if (!cc) return false;

    let patched = false;
    patched = patchPrototypeMethods(cc[SOURCE_CTOR], ['play', 'playOneShot', 'stop', 'pause']) || patched;
    patched = patchPrototypeMethods(cc[CLIP_CTOR], ['play', 'playOneShot', 'stop', 'pause']) || patched;

    const legacy = cc.legacy as Record<string, unknown> | undefined;
    const engine = legacy?.[LEGACY_ENGINE] as Record<string, unknown> | undefined;
    if (engine && !engine.__avgPlusSilenced) {
        engine.__avgPlusSilenced = true;
        const noopFalse = () => false;
        const noopVoid = () => undefined;
        engine.play = noopFalse;
        engine.playEffect = noopFalse;
        engine.playMusic = noopFalse;
        engine.playBackgroundMusic = noopFalse;
        engine.stopAll = noopVoid;
        engine.stopMusic = noopVoid;
        engine.stopEffect = noopVoid;
        engine.setMusicVolume = noopVoid;
        engine.setEffectsVolume = noopVoid;
        patched = true;
    }
    return patched;
}

function patchPrototypeMethods(ctor: unknown, methods: readonly string[]): boolean {
    if (!ctor || typeof ctor !== 'function') return false;
    const proto = (ctor as { prototype?: Record<string, unknown> }).prototype;
    if (!proto || proto.__avgPlusSilenced) return Boolean(proto?.__avgPlusSilenced);
    proto.__avgPlusSilenced = true;
    for (const name of methods) proto[name] = () => undefined;
    return true;
}

function silenceLegacyAudioEngine(): void {
    const cc = (globalThis as Record<string, unknown>).cc as Record<string, unknown> | undefined;
    const engine = (cc?.legacy as Record<string, unknown> | undefined)?.[LEGACY_ENGINE] as Record<string, (...args: unknown[]) => unknown> | undefined;
    engine?.stopAll?.();
    engine?.setMusicVolume?.(0);
    engine?.setEffectsVolume?.(0);
}

function stopSceneAudioSources(): void {
    const scene = director.getScene();
    if (!scene) return;
    const visit = (node: Node) => {
        for (const comp of node.components) {
            const name = comp.constructor?.name;
            if (name !== SOURCE_CTOR && name !== SOURCE_COMP_CTOR) continue;
            const source = comp as {
                stop?: () => void;
                volume?: number;
                clip?: unknown;
            };
            source.stop?.();
            source.volume = 0;
            try { source.clip = null; } catch { /* 只读 clip 时忽略 */ }
        }
        node.children.forEach(visit);
    };
    visit(scene);
}
