import { SessionId, SessionLogOffset, type SessionEvent } from "@deepseek-ai/dsh-session";
import type { SessionObservation, SessionQueryEngine } from "@deepseek-ai/dsh-session-query";
import {
    aggregateSessionSavings,
    measureSessionSavings,
    type SessionSavingsSummary,
} from "../domain/session-savings.js";
import { resolveProfileForRoute, type FoldBackendSettings } from "../domain/settings-catalog.js";

export type SavingsReport = SessionSavingsSummary & { readonly unavailableSubagents?: number };

interface SessionRef {
    readonly id: SessionId;
    readonly parentId?: SessionId;
}

function childSessions(observation: SessionObservation): SessionRef[] {
    const values = observation.projections?.values;
    if (!values || !("subagentCatalog" in values) || !Array.isArray(values.subagentCatalog)) {
        throw new Error("Subagent catalog is unavailable");
    }
    const children: SessionRef[] = [];
    const entries: readonly unknown[] = values.subagentCatalog;
    for (const entry of entries) {
        if (!entry || typeof entry !== "object" || !("mode" in entry) || !("id" in entry)) {
            throw new Error("Invalid subagent catalog entry");
        }
        if (entry.mode === "external") continue;
        if (typeof entry.id !== "string" || !entry.id.trim())
            throw new Error("Invalid subagent ID");
        children.push({ id: SessionId(entry.id), parentId: observation.header.id });
    }
    return children;
}

function verifyParent(observation: SessionObservation, parentId: SessionId): void {
    const { header, projections, inheritedEventCount, cursor } = observation;
    const values = projections?.values;
    const identity = values && "subagent" in values ? values.subagent : undefined;
    if (
        header.parentSession !== parentId ||
        (header.origin !== undefined && header.origin !== "subagent") ||
        !identity ||
        typeof identity !== "object" ||
        !("seq" in identity) ||
        typeof identity.seq !== "number" ||
        !Number.isSafeInteger(identity.seq) ||
        identity.seq < inheritedEventCount ||
        identity.seq > cursor
    ) {
        throw new Error("Unverified subagent creation record");
    }
}

async function readSession(query: SessionQueryEngine, ref: SessionRef, includeSubagents: boolean) {
    using observation = await query.observeSession(ref.id, {
        projectionMode: includeSubagents ? "all" : "none",
    });
    if (observation.header.id !== ref.id) throw new Error("Mismatched session observation");
    if (ref.parentId) verifyParent(observation, ref.parentId);
    const children = includeSubagents ? childSessions(observation) : [];
    const events = await observation.data.readEvents(
        SessionLogOffset(0),
        SessionLogOffset(observation.cursor + 1),
    );
    return {
        children,
        events,
        inheritedEventCount: ref.parentId ? observation.inheritedEventCount : 0,
    };
}

function measure(
    {
        events,
        inheritedEventCount,
    }: { events: readonly SessionEvent[]; inheritedEventCount: number },
    settings: FoldBackendSettings,
) {
    const header = events.findLast(
        (event) =>
            event.type === "request/header" &&
            event.data?.header?.config?.provider &&
            event.data.header.config.model,
    );
    const route = header?.type === "request/header" ? header.data.header.config : undefined;
    const profile = resolveProfileForRoute(settings, route);
    return measureSessionSavings(events, {
        inheritedEventCount,
        attentionBalance: profile.attentionBalance,
        resolveRoutePricing: (target) => resolveProfileForRoute(settings, target),
    });
}

export async function sessionSavingsReport(
    query: SessionQueryEngine,
    sessionId: SessionId,
    includeSubagents: boolean,
    settings: FoldBackendSettings,
): Promise<SavingsReport> {
    const root = await readSession(query, { id: sessionId }, includeSubagents);
    const summaries = [measure(root, settings)];
    const seen = new Set([sessionId]);
    const pending = root.children;
    let unavailableSubagents = 0;
    // Keep at most one child log open and follow only verified parent/child links.
    for (const child of pending) {
        if (seen.has(child.id)) continue;
        seen.add(child.id);
        let session;
        try {
            session = await readSession(query, child, true);
        } catch (error) {
            if (!(error instanceof Error) || error.name === "AbortError") throw error;
            unavailableSubagents++;
            continue;
        }
        summaries.push(measure(session, settings));
        pending.push(...session.children);
    }
    const summary = aggregateSessionSavings(summaries);
    return unavailableSubagents ? { ...summary, unavailableSubagents } : summary;
}
