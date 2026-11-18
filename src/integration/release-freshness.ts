import type { Context } from "@deepseek-ai/cordis";
import { isAgentLoopRequest } from "@deepseek-ai/dsh-llm";
import type { SessionEvent } from "@deepseek-ai/dsh-session";

/** Positive, process-local evidence only. Missing evidence always means possibly cached. */
export class ReleaseFreshness {
    private readonly sessions = new Map<string, { owner: WeakRef<object>; fresh: Set<number> }>();

    append(session: { readonly id: string }, event: SessionEvent) {
        // Replacements/restored history and generated assistant output may already be cached.
        if (event.surfaceOp !== "append" || event.type !== "tool/result") return;
        const previous = this.sessions.get(session.id);
        const fresh = previous?.owner.deref() === session ? previous.fresh : new Set<number>();
        fresh.add(Number(event.seq));
        // Losing old evidence is conservative, and bounds idle-session bookkeeping.
        if (fresh.size > 1024) fresh.delete(fresh.values().next().value!);
        this.sessions.set(session.id, { owner: new WeakRef(session), fresh });
    }

    submitted(sessionId: string) {
        // Clear before forwarding, including failed/cancelled attempts: the provider may see them.
        // Clearing even omitted messages is deliberately conservative.
        this.sessions.delete(sessionId);
    }

    isFresh(session: { readonly id: string }, seq: number): boolean {
        const evidence = this.sessions.get(session.id);
        return evidence?.owner.deref() === session && evidence.fresh.has(seq);
    }

    clear() {
        this.sessions.clear();
    }
}

export function registerReleaseFreshness(ctx: Context): ReleaseFreshness {
    const evidence = new ReleaseFreshness();
    ctx.on("session/event", (session, event) => evidence.append(session, event));
    ctx.on("session/disposed", (session) => evidence.submitted(session.id));
    ctx.on("llm/stream", (request, next) => {
        if (isAgentLoopRequest(request) && request.sessionId) evidence.submitted(request.sessionId);
        return next();
    });
    ctx.effect(() => () => evidence.clear());
    return evidence;
}
