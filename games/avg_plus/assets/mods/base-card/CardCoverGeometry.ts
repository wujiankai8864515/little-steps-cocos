import type { CardLevelSlotDefinition } from './CardLevelTypes';

/** 与关卡导入一致：旋转矩形相交面积大于 1px² 才算遮挡，仅贴边不算。 */
export const CARD_COVER_MIN_INTERSECTION_AREA = 1;

type Point = readonly [number, number];

export function slotCorners(slot: Pick<CardLevelSlotDefinition, 'x' | 'y' | 'width' | 'height' | 'rotation'>): Point[] {
    const angle = (slot.rotation * Math.PI) / 180;
    const cos = Math.cos(angle);
    const sin = Math.sin(angle);
    const halfW = slot.width / 2;
    const halfH = slot.height / 2;
    const local: Point[] = [
        [-halfW, -halfH],
        [halfW, -halfH],
        [halfW, halfH],
        [-halfW, halfH],
    ];
    return local.map(([lx, ly]) => [
        slot.x + lx * cos - ly * sin,
        slot.y + lx * sin + ly * cos,
    ] as Point);
}

function cross(a: Point, b: Point, c: Point): number {
    return (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
}

/** Sutherland–Hodgman 凸多边形裁剪，与 migration import 工具同算法。 */
export function intersectionArea(subject: readonly Point[], clip: readonly Point[]): number {
    let source = [...subject];
    for (let edge = 0; edge < clip.length; edge++) {
        const a = clip[edge];
        const b = clip[(edge + 1) % clip.length];
        if (source.length === 0) return 0;
        const next: Point[] = [];
        let previous = source[source.length - 1];
        for (const current of source) {
            const sp = cross(a, b, previous);
            const sc = cross(a, b, current);
            if ((sp >= 0) !== (sc >= 0)) {
                const t = sp / (sp - sc);
                next.push([
                    previous[0] + t * (current[0] - previous[0]),
                    previous[1] + t * (current[1] - previous[1]),
                ]);
            }
            if (sc >= 0) next.push(current);
            previous = current;
        }
        source = next;
    }
    if (source.length < 3) return 0;
    let twice = 0;
    for (let index = 0; index < source.length; index++) {
        const p = source[index];
        const q = source[(index + 1) % source.length];
        twice += p[0] * q[1] - p[1] * q[0];
    }
    return Math.abs(twice) / 2;
}

export function slotsOverlap(
    left: Pick<CardLevelSlotDefinition, 'x' | 'y' | 'width' | 'height' | 'rotation'>,
    right: Pick<CardLevelSlotDefinition, 'x' | 'y' | 'width' | 'height' | 'rotation'>,
    minArea = CARD_COVER_MIN_INTERSECTION_AREA,
): boolean {
    return intersectionArea(slotCorners(left), slotCorners(right)) > minArea;
}

/**
 * 仅保留“直接压住”的上层牌：若存在 z 介于两者之间的牌也与下层相交，则去掉远端上层关系。
 * 解决横向错开牌串里 1 与 3 几何相交但视觉上被 2 完全挡住的情况。
 */
export function computeDirectCoverGraph(slots: readonly CardLevelSlotDefinition[]): {
    readonly coveredBy: ReadonlyMap<string, readonly string[]>;
    readonly covers: ReadonlyMap<string, readonly string[]>;
} {
    const polygons = slots.map(slotCorners);
    const overlaps = (lower: number, upper: number): boolean =>
        intersectionArea(polygons[lower], polygons[upper]) > CARD_COVER_MIN_INTERSECTION_AREA;

    const coveredBy = new Map<string, string[]>();
    const covers = new Map<string, string[]>();
    for (const slot of slots) {
        coveredBy.set(slot.id, []);
        covers.set(slot.id, []);
    }

    for (let lower = 0; lower < slots.length; lower++) {
        const candidates: number[] = [];
        for (let upper = 0; upper < slots.length; upper++) {
            if (slots[upper].zIndex <= slots[lower].zIndex) continue;
            if (overlaps(lower, upper)) candidates.push(upper);
        }
        candidates.sort((a, b) => slots[a].zIndex - slots[b].zIndex);
        for (const upper of candidates) {
            const blocked = candidates.some((middle) =>
                slots[middle].zIndex > slots[lower].zIndex
                && slots[middle].zIndex < slots[upper].zIndex
                && overlaps(lower, middle));
            if (blocked) continue;
            const lowerId = slots[lower].id;
            const upperId = slots[upper].id;
            coveredBy.get(lowerId)!.push(upperId);
            covers.get(upperId)!.push(lowerId);
        }
    }

    for (const lists of [coveredBy, covers]) {
        for (const [key, value] of lists) {
            lists.set(key, [...value].sort());
        }
    }
    return { coveredBy, covers };
}

/** 按几何重算并写回 slot 的 coveredBy / covers（加载关卡时调用）。 */
export function applyDirectCoverGraph(slots: CardLevelSlotDefinition[]): void {
    const graph = computeDirectCoverGraph(slots);
    for (const slot of slots) {
        const mutable = slot as CardLevelSlotDefinition & { coveredBy: string[]; covers: string[] };
        mutable.coveredBy = [...(graph.coveredBy.get(slot.id) ?? [])];
        mutable.covers = [...(graph.covers.get(slot.id) ?? [])];
    }
}
