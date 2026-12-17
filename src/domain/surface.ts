import type { SessionEvent } from "@deepseek-ai/dsh-session";
import { appendOne } from "./protocol.js";

/** Apply one session surface operation (append or contiguous span replacement) to a seq array. */
export function applySurfaceOp(
    surface: readonly number[],
    seq: number,
    op: SessionEvent["surfaceOp"],
    errorMessage: string,
): { surface: number[]; removed: number[] } {
    if (op === undefined) return { surface: surface as number[], removed: [] };
    if (op === "append") return { surface: appendOne(surface, seq), removed: [] };
    const start = surface.indexOf(op.startSeq);
    const end = surface.indexOf(op.endSeq);
    if (start < 0 || end < start) throw new Error(errorMessage);
    return {
        surface: [...surface.slice(0, start), seq, ...surface.slice(end + 1)],
        removed: surface.slice(start, end + 1),
    };
}
