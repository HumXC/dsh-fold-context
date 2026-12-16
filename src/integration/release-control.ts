import type { Context } from "@deepseek-ai/cordis";
import { createDeveloperMessage, type ContextFormed } from "@deepseek-ai/dsh-llm";
import { SessionSeq } from "@deepseek-ai/dsh-session";
import type { ProjectionHandle } from "@deepseek-ai/dsh-session-projection";
import type { ContextCompressionEngine } from "./engine.js";
import { observeSessionCut, type SessionCut } from "./session-cut.js";
import { RELEASE_CLEANUP_SOURCE, type ReleaseControlState } from "../domain/release-controls.js";

export { RELEASE_CLEANUP_SOURCE } from "../domain/release-controls.js";
declare module "@deepseek-ai/dsh-llm" {
    interface MessageSourceMap {
        "fold-context-release-cleanup": {
            kind: typeof RELEASE_CLEANUP_SOURCE;
        } & ContextFormed;
    }
}

/** Native empty developer records are durable but derive to no model message. */
export function registerReleaseControlCleanup(
    ctx: Context,
    engine: ContextCompressionEngine,
    controls: ProjectionHandle<ReleaseControlState>,
) {
    let enabled = true;
    ctx.effect(() => () => {
        enabled = false;
    });
    ctx.on("agent/request", async ({ agent, turn, step, signal }, next) => {
        const config = await next();
        if (!enabled) return config;
        signal.throwIfAborted();
        const session = agent.session;
        if (controls.stateOf(session).groups.length === 0) return config;
        const preLedger = engine.state(session);
        if (preLedger.activeStart !== null || engine.hasSessionSummaryWork(session)) return config;
        let changed = false;
        let cut: SessionCut | null = await observeSessionCut(ctx, session, signal);
        try {
            signal.throwIfAborted();
            if (!enabled || !cut.current(session)) return config;
            const ledger = engine.state(session);
            if (ledger.activeStart !== null || engine.hasSessionSummaryWork(session)) return config;
            const pendingGroups = controls.stateOf(session).groups;
            if (pendingGroups.length === 0) return config;
            const entries = new Map(ledger.entries.map((entry) => [entry.id, entry]));
            const messageAt = (currentCut: SessionCut, seq: number) => {
                const event = currentCut.events.get(seq);
                return event === undefined ? undefined : session.deriveEventMessage(event);
            };
            for (const group of [...pendingGroups].reverse()) {
                if (
                    !group.calls.every(
                        (call) =>
                            call.resultSeq !== null &&
                            call.ids.length > 0 &&
                            call.ids.every((id) => {
                                const status = entries.get(id)?.status;
                                return status === "released" || status === "summarized";
                            }),
                    )
                )
                    continue;
                if (cut === null) {
                    cut = await observeSessionCut(ctx, session, signal);
                    signal.throwIfAborted();
                    if (!enabled || !cut.current(session)) break;
                    const currentLedger = engine.state(session);
                    if (currentLedger.activeStart !== null || engine.hasSessionSummaryWork(session))
                        break;
                }
                const activeCut = cut;
                const nodes = activeCut.surface;
                const startIndex = nodes.indexOf(group.assistantSeq);
                const resultSeqs = group.calls.map((call) => call.resultSeq!);
                const endIndex = Math.max(...resultSeqs.map((seq) => nodes.indexOf(seq)));
                if (
                    startIndex < 0 ||
                    endIndex <= startIndex ||
                    resultSeqs.some((seq) => !nodes.includes(seq))
                )
                    continue;
                const rawSeqs = nodes.slice(startIndex, endIndex + 1);
                const expected = new Set([group.assistantSeq, ...resultSeqs]);
                // Preserve every interleaved business message, including other plugin context.
                if (rawSeqs.some((seq) => !expected.has(seq) && messageAt(activeCut, seq) !== null))
                    continue;
                if (!enabled || signal.aborted || !activeCut.current(session)) break;
                const seqs = rawSeqs.map(SessionSeq);
                const start = seqs[0]!;
                const end = seqs.at(-1)!;
                const shadowedTokenCount = rawSeqs.reduce((sum, seq) => {
                    const message = messageAt(activeCut, seq);
                    return sum + (message ? ctx.tokenMeter.estimateMessage(message) : 0);
                }, 0);
                if (
                    !engine.canPruneControlSafely(
                        session,
                        activeCut,
                        rawSeqs[0]!,
                        shadowedTokenCount,
                    )
                )
                    continue;
                session.append("compaction/prune", {
                    shadowedRange: { start, end },
                    shadowedSeqs: seqs,
                    shadowedTokenCount,
                });
                session.append(
                    "developer/message",
                    {
                        turn,
                        step,
                        message: createDeveloperMessage({
                            content: [],
                            source: { kind: RELEASE_CLEANUP_SOURCE },
                        }),
                    },
                    {
                        surfaceOp: { op: "replace", startSeq: start, endSeq: end },
                        sourceEventSeqs: seqs,
                    },
                );
                cut[Symbol.dispose]();
                cut = null;
                changed = true;
            }
        } finally {
            cut?.[Symbol.dispose]();
        }
        if (changed) {
            await ctx.sessions.flush(session);
            signal.throwIfAborted();
        }
        return config;
    });
}
