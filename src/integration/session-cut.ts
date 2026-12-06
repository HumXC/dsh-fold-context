import type { Context } from "@deepseek-ai/cordis";
import type { Session, SessionEvent } from "@deepseek-ai/dsh-session";
import type { SummaryRangeCut } from "../domain/summary-range.js";

/** A short-lived, exact observation. Never retain this in a projection or engine cache. */
export interface SessionCut extends SummaryRangeCut, Disposable {
    readonly events: ReadonlyMap<number, SessionEvent>;
    current(session: Session): boolean;
}

class ContiguousEventMap implements ReadonlyMap<number, SessionEvent> {
    private fallback: Map<number, SessionEvent> | null = null;

    constructor(private readonly raw: readonly SessionEvent[]) {}

    get size(): number {
        return this.raw.length;
    }

    private materialize(): Map<number, SessionEvent> {
        if (this.fallback === null) {
            const map = new Map<number, SessionEvent>();
            for (let i = 0; i < this.raw.length; i++) {
                const event = this.raw[i]!;
                map.set(Number(event.seq), event);
            }
            this.fallback = map;
        }
        return this.fallback;
    }

    get(seq: number): SessionEvent | undefined {
        if (this.fallback !== null) return this.fallback.get(seq);
        if (Number.isInteger(seq) && seq >= 0 && seq < this.raw.length) {
            const direct = this.raw[seq];
            if (direct !== undefined && Number(direct.seq) === seq) return direct;
        }
        if (this.raw.length === 0) return undefined;
        const first = this.raw[0]!;
        const last = this.raw[this.raw.length - 1]!;
        if (Number(first.seq) === 0 && Number(last.seq) === this.raw.length - 1) return undefined;
        return this.materialize().get(seq);
    }

    has(seq: number): boolean {
        return this.get(seq) !== undefined;
    }

    forEach(
        callbackfn: (
            value: SessionEvent,
            key: number,
            map: ReadonlyMap<number, SessionEvent>,
        ) => void,
        thisArg?: unknown,
    ): void {
        for (let i = 0; i < this.raw.length; i++) {
            const event = this.raw[i]!;
            callbackfn.call(thisArg, event, Number(event.seq), this);
        }
    }

    *entries(): MapIterator<[number, SessionEvent]> {
        for (let i = 0; i < this.raw.length; i++) {
            const event = this.raw[i]!;
            yield [Number(event.seq), event];
        }
    }

    *keys(): MapIterator<number> {
        for (let i = 0; i < this.raw.length; i++) yield Number(this.raw[i]!.seq);
    }

    *values(): MapIterator<SessionEvent> {
        for (let i = 0; i < this.raw.length; i++) yield this.raw[i]!;
    }

    [Symbol.iterator](): MapIterator<[number, SessionEvent]> {
        return this.entries();
    }
}

/** Hold the public observation lease until every read/commit using this cut has finished. */
export async function observeSessionCut(
    ctx: Pick<Context, "sessionQuery">,
    session: Session,
    signal?: AbortSignal,
): Promise<SessionCut> {
    signal?.throwIfAborted();
    const observation = await ctx.sessionQuery.observeSession(session.id, {
        projectionMode: "none",
        ...(signal === undefined ? {} : { signal }),
    });
    try {
        signal?.throwIfAborted();
        const revision = Number(observation.cursor) + 1;
        const sessionId = observation.header.id;
        const events: ReadonlyMap<number, SessionEvent> = new ContiguousEventMap(
            observation.events,
        );
        // The live surface/projections are usable only at this same immutable cut.
        const surface =
            session.id === sessionId && session.seq === revision ? [...session.surface.nodes] : [];
        return {
            sessionId,
            revision,
            surface,
            events,
            current: (current) => current.id === sessionId && current.seq === revision,
            [Symbol.dispose]: () => observation[Symbol.dispose](),
        };
    } catch (error) {
        observation[Symbol.dispose]();
        throw error;
    }
}

/** Keep read ownership through an async boundary without exposing a persistent log cache. */
export async function withSessionCut<T>(
    ctx: Pick<Context, "sessionQuery">,
    session: Session,
    read: (cut: SessionCut) => T | Promise<T>,
    signal?: AbortSignal,
): Promise<T> {
    using cut = await observeSessionCut(ctx, session, signal);
    if (!cut.current(session)) throw new Error("fold-context: session observation changed");
    return await read(cut);
}
