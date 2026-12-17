import { AsyncLocalStorage } from "node:async_hooks";
import type { Context } from "@deepseek-ai/cordis";
import type { Agent } from "@deepseek-ai/dsh-agent";
import { BasicCompactionEngine } from "@deepseek-ai/dsh-compaction-basic";
import { nativeCompactionConfig } from "../config.js";
import type { SummaryCandidate, SummaryRoute } from "../domain/summary-models.js";
import {
    conversationRoute,
    independentSummaryInstruction,
    isSummaryModelFailure,
    requestSummary,
} from "./summarizer.js";
import { DEFAULT_SUMMARY_PROMPT, resolveSummaryPrompt } from "../domain/summary-prompts.js";
import {
    toolPairingBalancedBefore,
    toolPairingBalancedAfter,
    type CompactionTrigger,
} from "@deepseek-ai/dsh-compaction";
import {
    createUserMessage,
    type ContentBlock,
    type Message,
    type TokenUsage,
    type ToolSchema,
} from "@deepseek-ai/dsh-llm";
import { estimateMessage } from "@deepseek-ai/dsh-token-meter/estimate";
import { SessionSeq, type Session } from "@deepseek-ai/dsh-session";
import type { ProjectionHandle } from "@deepseek-ai/dsh-session-projection";
import { observeSessionCut, type SessionCut } from "./session-cut.js";
import { registerReleaseFreshness, type ReleaseFreshness } from "./release-freshness.js";
import { SessionSummaryCoordinator, hasSessionDriver } from "./session-summary.js";
import { validateSummaryRange } from "../domain/summary-range.js";
import {
    MAX_SUMMARY_STEPS,
    sessionSummaryProjection,
    type SessionSummaryPlan,
    type SessionSummaryState,
} from "../domain/session-summary.js";
import { sessionSummaryStamp } from "../domain/summary-policy.js";
import { ledgerProjection, type LedgerState } from "../domain/ledger.js";
import {
    commitInlineReleases,
    estimateAvailableAttachmentReleases,
    estimateInlineReleases,
    priceRouteMessage,
} from "./inline-release.js";
import {
    releaseControlProjection,
    RELEASE_CLEANUP_SOURCE,
    type ReleaseControlState,
} from "../domain/release-controls.js";
import {
    SESSION_SUMMARY_CLEANUP_SOURCE,
    sessionSummaryControlsProjection,
    type SessionSummaryControls,
} from "../domain/session-summary-controls.js";
import { registerReleaseControlCleanup } from "./release-control.js";
import { hasSummaryBusinessEvidence, isSummaryControlNotice } from "../domain/summary-evidence.js";
import {
    createPressureProjection,
    planningPressure,
    type PressureState,
} from "../domain/pressure.js";
import { RELEASE_TARGET_KEY } from "../domain/release-report.js";
import { planPressureBudget } from "../domain/pressure-budget.js";
import {
    describeScheduling,
    describeReleaseBatch,
    type SchedulingLimits,
    type SummaryInputEstimate,
} from "../domain/scheduling-diagnostics.js";
import {
    planReleaseReminder,
    resolveReminderPolicy,
    type ReminderPolicy,
} from "../domain/reminder.js";
import type { ReleasePolicy } from "../domain/planner.js";
import {
    resolveExecutionPlan,
    resolveProfileForRoute,
    type FoldBackendSettings,
    type ResolvedModelProfile,
} from "../domain/settings-catalog.js";
import { selectedExclusions } from "../domain/exclusion.js";
import { projectSummaryInput } from "../domain/summary-projection.js";
import {
    evaluateReleaseNetUtility,
    planCompactionCycle,
    planCycleFromWindow,
} from "../domain/economics.js";
import {
    planReleaseBatch,
    releaseCacheImpact,
    type ReleaseCandidate,
    planScheduledCompaction,
    type ReleaseBatchPlan,
    type ReleaseOpportunity,
    resolveSchedulingPolicy,
    selectScheduledRange,
    type ScheduledCompactionPlan,
    type ScheduledRange,
    type SchedulingPolicy,
} from "../domain/scheduler.js";
import {
    projectionStamp,
    resolveSummaryPolicy,
    type SummaryPolicy,
} from "../domain/summary-policy.js";

interface SummaryInput {
    readonly tools?: readonly ToolSchema[];
    readonly messages: readonly Message[];
}
type SummaryResult = {
    summary: ContentBlock[];
    provider: string;
    model: string;
    maxTokens?: number;
    usage?: TokenUsage;
} & (
    | { rawOutput: ContentBlock[]; llmStreamCall: true }
    | { rawOutput?: ContentBlock[]; llmStreamCall?: never }
);
interface SchedulingSnapshot {
    readonly revision: number;
    readonly limits: SchedulingLimits | null;
    readonly summaryInput: SummaryInputEstimate | null;
    readonly thresholdTokens: number | null;
    readonly selection: ScheduledRange | null;
    readonly plan: ScheduledCompactionPlan | null;
    readonly decision: "execute" | "wait";
    readonly reason: string;
    readonly failure: {
        seq: number;
        error: string;
        stepsSinceFailure: number;
        retryAfterSteps: number;
    } | null;
}

interface EnginePolicySnapshot {
    settings: FoldBackendSettings;
}

interface EngineOptions {
    releasePolicy: Readonly<ReleasePolicy>;
    readSettings: () => FoldBackendSettings;
}

interface EngineProjections {
    ledger: ProjectionHandle<LedgerState>;
    releaseControls: ProjectionHandle<ReleaseControlState>;
    pressure: ProjectionHandle<PressureState>;
    summary: ProjectionHandle<SessionSummaryState>;
    summaryControls: ProjectionHandle<SessionSummaryControls>;
}

export class ContextCompressionEngine extends BasicCompactionEngine {
    readonly releasePolicy: Readonly<ReleasePolicy>;
    private readonly releaseFreshness: ReleaseFreshness;
    private policyState: EnginePolicySnapshot;
    private readonly policyScope = new AsyncLocalStorage<{
        session: Session;
        snapshot: EnginePolicySnapshot;
    }>();
    private readonly sessionPolicies = new WeakMap<Session, EnginePolicySnapshot>();
    private get policySnapshot() {
        return this.policyScope.getStore()?.snapshot ?? this.policyState;
    }
    profileFor(session?: Session): ResolvedModelProfile {
        const target = session ?? this.policyScope.getStore()?.session;
        const header = target?.requestHeader()?.config;
        const route: SummaryRoute | undefined =
            header?.provider && header.model
                ? { provider: header.provider, model: header.model }
                : undefined;
        return resolveProfileForRoute(this.policySnapshot.settings, route);
    }
    private profileForRoute(provider: string, model: string): ResolvedModelProfile {
        return resolveProfileForRoute(this.policySnapshot.settings, { provider, model });
    }
    private promptBodyFor(profile: ResolvedModelProfile): string {
        return resolveSummaryPrompt(profile.promptId, this.policySnapshot.settings.prompts);
    }
    get summaryPolicy(): Readonly<SummaryPolicy> {
        const p = this.profileFor();
        return resolveSummaryPolicy({
            reasoning: p.summary.inputReasoning,
            images: p.summary.inputImages,
        });
    }
    get schedulingPolicy(): Readonly<SchedulingPolicy> {
        const p = this.profileFor();
        return resolveSchedulingPolicy({
            cacheReadRatio: p.cacheReadRatio,
            attentionBalance: p.attentionBalance,
        });
    }
    get autoEnabled(): boolean {
        return this.profileFor().auto;
    }
    get reminderPolicy(): Readonly<ReminderPolicy> {
        return resolveReminderPolicy({ enabled: this.profileFor().reminders });
    }
    private readonly sessionSummaries: SessionSummaryCoordinator;
    private readonly windowBudgets = new WeakMap<Session, { threshold: number; safety: number }>();
    private readonly preparedSessionSummaries = new WeakMap<
        Session,
        { plan: SessionSummaryPlan; summary: string | null }
    >();
    static async create(ctx: Context, options: EngineOptions): Promise<ContextCompressionEngine> {
        const [ledger, releaseControls, pressure, summary, summaryControls] = await Promise.all([
            ctx.sessionProjections.register(ledgerProjection),
            ctx.sessionProjections.register(releaseControlProjection),
            ctx.sessionProjections.register(createPressureProjection(estimateMessage)),
            ctx.sessionProjections.register(sessionSummaryProjection),
            ctx.sessionProjections.register(sessionSummaryControlsProjection),
        ]);
        return new ContextCompressionEngine(ctx, options, {
            ledger,
            releaseControls,
            pressure,
            summary,
            summaryControls,
        });
    }

    private constructor(
        ctx: Context,
        private readonly options: EngineOptions,
        private readonly projections: EngineProjections,
    ) {
        const initialSettings = structuredClone(options.readSettings());
        const defaultProfile = resolveProfileForRoute(initialSettings);
        // The base owns overflow retry handling, including when ordinary automation is disabled.
        super(ctx, nativeCompactionConfig(defaultProfile.summaryMaxTokens));
        this.releasePolicy = options.releasePolicy;
        this.releaseFreshness = registerReleaseFreshness(ctx);
        this.policyState = { settings: initialSettings };
        registerReleaseControlCleanup(ctx, this, projections.releaseControls);
        this.sessionSummaries = new SessionSummaryCoordinator(
            ctx,
            this,
            projections.summary,
            projections.summaryControls,
        );
    }
    private withPolicy<T>(session: Session, operation: () => T, refresh = true): T {
        if (this.policyScope.getStore()?.session === session) return operation();
        const pinned = this.sessionPolicies.get(session);
        const active =
            this.state(session).activeStart !== null || this.hasSessionSummaryWork(session);
        let snapshot = pinned ?? this.policyState;
        if (!pinned || (refresh && !active)) {
            snapshot = {
                settings: structuredClone(this.options.readSettings()),
            };
            this.sessionPolicies.set(session, snapshot);
            this.policyState = snapshot;
        }
        return this.policyScope.run({ session, snapshot }, operation);
    }
    withSessionPolicy<T>(session: Session, operation: () => T): T {
        return this.withPolicy(session, operation, false);
    }
    override compactRegion(...args: Parameters<BasicCompactionEngine["compactRegion"]>) {
        return this.withPolicy(args[2].session, () => super.compactRegion(...args));
    }
    state(session: Session): LedgerState {
        return this.projections.ledger.stateOf(session);
    }
    sessionSummaryState(session: Session): SessionSummaryState {
        return this.projections.summary.stateOf(session);
    }
    hasSummaryRequest(session: Session): boolean {
        const state = this.state(session);
        return state.summaryRequests.some(
            (request) =>
                (request.status === "queued" ||
                    (request.status === "failed" && request.retryable)) &&
                request.seq > (state.lastSummary?.seq ?? -1),
        );
    }
    sessionSummaryStatus(session: Session) {
        const active = this.sessionSummaryState(session).active;
        if (!active) return null;
        return {
            checkpointId: active.plan.checkpointId,
            phase: active.phase,
            provider: active.plan.provider,
            model: active.plan.model,
            steps: active.steps,
            maxSteps: MAX_SUMMARY_STEPS,
            manual: active.plan.manual,
            messageCount: active.plan.range.messages.length,
            attachmentCount: active.plan.range.attachments.length,
            previousCheckpointCount: active.plan.range.checkpoints.length,
            compactionId: active.compactionId,
            reason: active.reason,
        };
    }
    hasSessionSummaryWork(session: Session): boolean {
        return this.sessionSummaries.pending(session);
    }
    sessionSummaryTarget(agent: Agent) {
        const current = conversationRoute(agent);
        const profile = this.profileForRoute(current.provider, current.model);
        const { sessionTarget } = resolveExecutionPlan(profile, current);
        if (!sessionTarget) return null;
        return {
            ...sessionTarget,
            maxTokens: profile.summaryMaxTokens,
            promptBody: this.promptBodyFor(profile),
        };
    }
    async manualSessionSummaryRange(session: Session, signal?: AbortSignal) {
        using cut = await observeSessionCut(this.ctx, session, signal);
        if (!cut.current(session)) return null;
        const nodes = cut.surface.map(SessionSeq);
        const head = nodes[0] === undefined ? undefined : cut.events.get(nodes[0]);
        const start = head && session.deriveEventMessage(head)?.role === "system" ? 1 : 0;
        if (nodes[start] === undefined || !toolPairingBalancedBefore(session, nodes[start]))
            return null;
        for (let end = nodes.length - 1; end >= start; end--) {
            if (!toolPairingBalancedAfter(session, nodes[end]!)) continue;
            if (this.selectionHasBusinessEvidence(session, nodes[start]!, nodes[end]!, cut))
                return { start: Number(nodes[start]), end: Number(nodes[end]) };
        }
        return null;
    }
    override compactNow(...args: Parameters<BasicCompactionEngine["compactNow"]>) {
        return this.withPolicy(args[0].session, () => this.compactNowWithPolicy(...args));
    }
    private async compactNowWithPolicy(
        agent: Parameters<BasicCompactionEngine["compactNow"]>[0],
        signal: AbortSignal,
        sourceCommandId?: Parameters<BasicCompactionEngine["compactNow"]>[2],
    ) {
        if (!hasSessionDriver(agent) || !this.sessionSummaryTarget(agent))
            return super.compactNow(agent, signal, sourceCommandId);
        const result = await this.sessionSummaries.manual(agent, signal, sourceCommandId);
        if (result !== null)
            return sourceCommandId === undefined ? result : { ...result, sourceCommandId };
        return super.compactNow(agent, signal, sourceCommandId);
    }
    private async compactSelectedRange(
        start: SessionSeq,
        end: SessionSeq,
        agent: Agent,
        signal: AbortSignal,
    ) {
        if (await this.sessionSummaries.prepare(agent, { start, end }, signal)) return null;
        const current = conversationRoute(agent);
        const profile = this.profileForRoute(current.provider, current.model);
        const { fallbackCandidates } = resolveExecutionPlan(profile, current);
        if (fallbackCandidates.length === 0) return null;
        return super.compactRegion(start, end, agent, signal);
    }
    commitSessionSummary(
        agent: Agent,
        plan: SessionSummaryPlan,
        summary: string | null,
        signal: AbortSignal,
    ) {
        return this.withPolicy(agent.session, () =>
            this.commitSessionSummaryWithPolicy(agent, plan, summary, signal),
        );
    }
    private async commitSessionSummaryWithPolicy(
        agent: Agent,
        plan: SessionSummaryPlan,
        summary: string | null,
        signal: AbortSignal,
    ) {
        {
            using cut = await observeSessionCut(this.ctx, agent.session, signal);
            if (!cut.current(agent.session))
                throw new Error("fold-context: checkpoint observation changed");
            const valid = validateSummaryRange(
                agent.session,
                this.state(agent.session).numbering,
                plan.range,
                cut,
            );
            if (!valid.valid)
                throw new Error(`fold-context: checkpoint range changed: ${valid.reason}`);
        }
        signal.throwIfAborted();
        if (this.state(agent.session).activeStart !== null)
            throw new Error("fold-context: another compaction transaction is active");
        this.preparedSessionSummaries.set(agent.session, { plan, summary });
        try {
            const result = await super.compactRegion(
                SessionSeq(plan.range.seqs[0]!),
                SessionSeq(plan.range.seqs.at(-1)!),
                agent,
                signal,
            );
            await this.ctx.sessions.flush(agent.session);
            return result;
        } finally {
            this.preparedSessionSummaries.delete(agent.session);
        }
    }
    override compactIfNeeded(agent: Agent, trigger: CompactionTrigger, signal: AbortSignal) {
        return this.withPolicy(agent.session, () =>
            this.compactIfNeededWithPolicy(agent, trigger, signal),
        );
    }
    private async compactIfNeededWithPolicy(
        agent: Agent,
        trigger: CompactionTrigger,
        signal: AbortSignal,
    ) {
        const continued = await this.sessionSummaries.continue(agent, trigger, signal);
        if (continued.handled) return continued.result;
        signal.throwIfAborted();
        if (trigger === "context-overflow") {
            await this.releaseBatch(agent, signal, "overflow");
            return super.compactIfNeeded(agent, trigger, signal);
        }
        const requested = this.hasSummaryRequest(agent.session);
        const budget = await this.pressureBudget(agent, signal);
        if (budget !== null) this.windowBudgets.set(agent.session, budget);
        else this.windowBudgets.delete(agent.session);
        if (
            budget !== null &&
            this.isSafetyPressure(
                agent.session,
                this.measurement(agent.session).totalTokens,
                budget,
            )
        )
            return this.compactForFoldPressure(agent, signal, requested, budget);
        // Capture independent work BEFORE this batch. Its own replacements cannot
        // prove that the rebuild was already paid when reconsidering a summary.
        let opportunity: ReturnType<ContextCompressionEngine["rebuildEvidence"]>;
        {
            using cut = await observeSessionCut(this.ctx, agent.session, signal);
            if (!cut.current(agent.session)) return null;
            opportunity = this.rebuildEvidence(agent.session, cut);
        }
        // Rebuild credit is per candidate: an original after the invalidated point is
        // free to remove, while one before it still breaks a warm prefix.
        await this.releaseBatch(agent, signal, undefined, opportunity.rebuildStartSeq);
        if (!requested && !this.autoEnabled) return null;
        // Release may have changed pressure. Skip auxiliary planning only when
        // fresh pressure is strictly below both configured threshold and EOQ lower bound.
        if (
            !requested &&
            budget !== null &&
            this.measurement(agent.session).totalTokens <
                this.autoScheduleLowerBound(agent.session, budget) &&
            !this.state(agent.session).entries.some((entry) => entry.status === "queued")
        )
            return null;
        let scheduled = await this.inspectSchedule(agent, signal, opportunity);
        signal.throwIfAborted();
        if (
            scheduled.decision !== "execute" ||
            scheduled.selection === null ||
            agent.session.seq !== scheduled.revision
        )
            return null;
        // Covered marks settle with the summary; do not rewrite the prefix twice.
        return this.compactSelectedRange(
            SessionSeq(scheduled.selection.start),
            SessionSeq(scheduled.selection.end),
            agent,
            signal,
        );
    }
    private cacheEvidence(session: Session, cut: SessionCut) {
        const measurement = this.measurement(session);
        const usageSeq = measurement.usageSeq;
        if (usageSeq === null) return null;
        const event = cut.events.get(usageSeq);
        const routed = session.requestHeader()?.config;
        // A completed primary message binds both route and usage provenance.
        if (
            event?.type !== "assistant/message" ||
            event.data.usage === undefined ||
            !routed?.provider ||
            !routed.model
        )
            return null;
        const source = event.data.message.source;
        if (source.kind !== "model") return null;
        const { inputTokens, cacheReadTokens, cacheWriteTokens } = event.data.usage;
        // Explicit-write providers (e.g. Anthropic) report cacheWriteTokens, so only
        // cacheReadTokens + cacheWriteTokens warm the next prefix. Implicit-caching
        // providers (e.g. DeepSeek, OpenAI, Gemini) omit cacheWriteTokens while
        // automatically caching the sent inputTokens for the next request.
        const cachedPrefixTokens =
            cacheReadTokens === undefined && cacheWriteTokens === undefined
                ? undefined
                : cacheWriteTokens !== undefined
                  ? (cacheReadTokens ?? 0) + cacheWriteTokens
                  : cacheReadTokens! + inputTokens;
        return {
            routeSignature: JSON.stringify([routed.provider, routed.model]),
            usageRouteSignature: JSON.stringify([source.provider, source.model]),
            cacheReadTokens,
            cachedPrefixTokens,
        };
    }
    private isOwnRewrite(cut: SessionCut, seq: number): boolean {
        const event = cut.events.get(seq);
        const preceding = cut.events.get(seq - 1);
        return (
            (preceding?.type === "compaction/prune" && RELEASE_TARGET_KEY in preceding.data) ||
            (event?.type === "developer/message" &&
                (event.data.message.source.kind === RELEASE_CLEANUP_SOURCE ||
                    event.data.message.source.kind === SESSION_SUMMARY_CLEANUP_SOURCE))
        );
    }
    private cacheHitEstimates(session: Session, cut: SessionCut, rebuildStartSeq: number | null) {
        const cache = this.cacheEvidence(session, cut);
        const measurement = this.measurement(session);
        const usageSeq = measurement.usageSeq;
        if (
            cache === null ||
            cache.cachedPrefixTokens === undefined ||
            cache.routeSignature !== cache.usageRouteSignature ||
            usageSeq === null
        )
            return undefined;
        // An older usage sample cannot price newly submitted (or restored) tool results,
        // and our own releases/cleanups must never fabricate zero-hit rebuild credit.
        if (
            measurement.nodes.some(
                ({ seq }) =>
                    seq > usageSeq &&
                    (this.isOwnRewrite(cut, seq) ||
                        (cut.events.get(seq)?.type === "tool/result" &&
                            !this.releaseFreshness.isFresh(session, seq))),
            )
        )
            return undefined;
        const headerTokens = measurement.totalTokens - measurement.surfaceTokens;
        let available = Math.max(0, cache.cachedPrefixTokens - headerTokens);
        const cutoff = measurement.nodes.findIndex((node) => node.seq === rebuildStartSeq);
        const hits = new Map<number, number>();
        for (const [index, node] of measurement.nodes.entries()) {
            if (node.seq >= usageSeq || (cutoff >= 0 && index >= cutoff) || available <= 0) break;
            if (this.releaseFreshness.isFresh(session, node.seq)) break;
            const hit = Math.min(node.tokens, available);
            hits.set(node.seq, hit);
            available -= hit;
        }
        return hits;
    }
    canPruneControlSafely(
        session: Session,
        cut: SessionCut,
        firstSeq: number,
        removedTokens: number,
    ): boolean {
        return this.withPolicy(
            session,
            () => {
                const measurement = this.measurement(session);
                const usageSeq = measurement.usageSeq;
                if (usageSeq === null || firstSeq >= usageSeq) return true;
                const startIndex = cut.surface.indexOf(SessionSeq(firstSeq));
                if (startIndex < 0) return false;
                if (cut.surface.slice(0, startIndex).some((seq) => Number(seq) > usageSeq))
                    return true;
                const r = this.routeCosts(session).cacheReadRatio;
                if (r >= 1) return true;
                const cacheHits = this.cacheHitEstimates(session, cut, null);
                const nodeStart = measurement.nodes.findIndex((node) => node.seq === firstSeq);
                if (nodeStart < 0) return true;
                let lostHits = 0;
                for (let index = nodeStart; index < measurement.nodes.length; index++) {
                    const node = measurement.nodes[index]!;
                    if (cacheHits === undefined) {
                        if (!this.releaseFreshness.isFresh(session, node.seq))
                            lostHits += node.tokens;
                    } else {
                        lostHits += cacheHits.get(node.seq) ?? 0;
                    }
                }
                const costs = this.routeCosts(session);
                const profile = this.profileFor(session);
                const budget = this.windowBudgets.get(session);
                const targetOverride = profile.targetTokens ?? undefined;
                const cycle = planCycleFromWindow({
                    totalTokens: measurement.totalTokens,
                    ...(budget
                        ? { targetTokens: budget.threshold, safetyTokens: budget.safety }
                        : {}),
                    ...(targetOverride !== undefined
                        ? { targetTokensOverride: targetOverride }
                        : {}),
                    growthTokens: this.observedGrowth(session),
                    cacheReadRatio: costs.cacheReadRatio,
                    outputPriceRatio: profile.outputPriceRatio,
                    attentionBalance: costs.attentionBalance,
                    summaryExecution: this.summaryExecutionForSession(session),
                });
                return evaluateReleaseNetUtility({
                    cycle,
                    currentTokens: measurement.totalTokens,
                    savingTokens: removedTokens,
                    lostCacheHitTokens: lostHits,
                    attentionBalance: costs.attentionBalance,
                }).approved;
            },
            false,
        );
    }
    private rebuildEvidence(session: Session, cut: SessionCut) {
        const measured = this.measurement(session);
        const cache = this.cacheEvidence(session, cut);
        let independentRebuildTokens = 0;
        let changed = false;
        let rebuildStartSeq: number | null = null;
        // Price only the observed surface. The public observation owns the raw cut.
        if (
            cache !== null &&
            cache.routeSignature === cache.usageRouteSignature &&
            measured.usageSeq !== null
        ) {
            for (const node of measured.nodes) {
                const event = cut.events.get(node.seq);
                if (
                    !this.isOwnRewrite(cut, node.seq) &&
                    node.seq > measured.usageSeq &&
                    event?.surfaceOp !== undefined &&
                    event.surfaceOp !== "append"
                ) {
                    changed = true;
                    rebuildStartSeq ??= node.seq;
                }
                if (changed) independentRebuildTokens += node.tokens;
            }
        }
        return {
            independentRebuildTokens,
            rebuildStartSeq,
        };
    }
    private buildCacheSuffixLookup(
        session: Session,
        cut: SessionCut,
        measurement: ReturnType<ContextCompressionEngine["measurement"]>,
        rebuildStartSeq: number | null,
    ) {
        const rebuildFrom = rebuildStartSeq == null ? -1 : cut.surface.indexOf(rebuildStartSeq);
        const surfacePositions = new Map(cut.surface.map((seq, index) => [seq, index]));
        const positions = new Map(
            measurement.nodes.map((node, index) => [Number(node.seq), index]),
        );
        const suffixes = new Array<number>(measurement.nodes.length);
        const cacheSuffixes = new Array<number>(measurement.nodes.length);
        const cacheHits = this.cacheHitEstimates(session, cut, rebuildStartSeq ?? null);
        let suffix = 0;
        let cacheSuffix = 0;
        for (let index = measurement.nodes.length - 1; index >= 0; index--) {
            const node = measurement.nodes[index]!;
            suffixes[index] = suffix;
            cacheSuffixes[index] = cacheSuffix;
            suffix += node.tokens;
            const surfaceIndex = surfacePositions.get(Number(node.seq)) ?? -1;
            if (
                cacheHits === undefined &&
                (rebuildFrom < 0 || surfaceIndex < rebuildFrom) &&
                !this.releaseFreshness.isFresh(session, Number(node.seq))
            )
                cacheSuffix += node.tokens;
            else if (cacheHits !== undefined) cacheSuffix += cacheHits.get(node.seq) ?? 0;
        }
        return { positions, suffixes, cacheSuffixes, cacheHits, surfacePositions, rebuildFrom };
    }

    private buildReleaseCandidate(
        session: Session,
        measurement: ReturnType<ContextCompressionEngine["measurement"]>,
        lookup: ReturnType<ContextCompressionEngine["buildCacheSuffixLookup"]>,
        item: { seq: number; beforeTokens: number; afterTokens: number },
    ): ReleaseCandidate | null {
        const index = lookup.positions.get(item.seq);
        if (index === undefined) return null;
        const before = measurement.nodes[index]!.tokens;
        const rawDelta = item.beforeTokens - item.afterTokens;
        const scale = measurement.densityScale;
        const savingTokens =
            rawDelta > 0 ? Math.max(0, Math.min(before, Math.round(rawDelta * scale))) : 0;
        return {
            seq: item.seq,
            savingTokens,
            suffixTokens: lookup.suffixes[index]!,
            cacheSuffixTokens: lookup.cacheSuffixes[index]!,
            fresh: this.releaseFreshness.isFresh(session, item.seq),
            rebuildPaid:
                lookup.rebuildFrom >= 0 &&
                (lookup.surfacePositions.get(item.seq) ?? -1) >= lookup.rebuildFrom,
        };
    }

    private releaseCandidates(
        session: Session,
        state: LedgerState,
        cut: SessionCut,
        rebuildStartSeq: number | null,
        mode: "queued" | "available_tools" = "queued",
        existingLookup?: ReturnType<ContextCompressionEngine["buildCacheSuffixLookup"]>,
        existingMeasurement?: ReturnType<ContextCompressionEngine["measurement"]>,
    ): ReleaseCandidate[] {
        const estimate = estimateInlineReleases(this.ctx, session, state, cut, mode);
        const measurement = existingMeasurement ?? this.measurement(session);
        const lookup =
            existingLookup ??
            this.buildCacheSuffixLookup(session, cut, measurement, rebuildStartSeq);
        return estimate.replacements.flatMap((item) => {
            const candidate = this.buildReleaseCandidate(session, measurement, lookup, item);
            return candidate === null ? [] : [candidate];
        });
    }
    private summaryExecutionForSession(session: Session): "session" | "independent" {
        const route = session.requestHeader()?.config;
        if (!route?.provider || !route.model) return "independent";
        const profile = this.profileForRoute(route.provider, route.model);
        return profile.summary.mode === "session" ? "session" : "independent";
    }
    private isSafetyPressure(
        session: Session,
        totalTokens: number,
        budget: { threshold: number; safety: number },
    ): boolean {
        return (
            totalTokens +
                (this.observedGrowth(session) ?? Math.max(1, Math.ceil(budget.threshold / 64))) >=
            budget.safety
        );
    }
    private autoScheduleLowerBound(
        session: Session,
        budget: { threshold: number; safety: number; configuredTarget?: number | null },
    ): number {
        if (budget.configuredTarget != null) return budget.threshold;
        const measured = this.measurement(session);
        const fixedPrefix =
            Math.max(0, measured.totalTokens - measured.surfaceTokens) +
            (measured.nodes[0]?.tokens ?? 0);
        const costs = this.routeCosts(session);
        const profile = this.profileFor(session);
        const lowerCycle = planCompactionCycle({
            baseTokens: Math.min(budget.safety - 1, fixedPrefix),
            safetyTokens: budget.safety,
            growthTokens: this.observedGrowth(session),
            cacheReadRatio: costs.cacheReadRatio,
            outputPriceRatio: profile.outputPriceRatio,
            attentionBalance: costs.attentionBalance,
            summaryExecution: this.summaryExecutionForSession(session),
            summaryFramingTokens: 0,
            expectedOutputTokens: 400,
            rebuildTokens: 0,
        });
        return Math.min(budget.threshold, lowerCycle.autoCap);
    }
    private releasePlan(
        session: Session,
        cut: SessionCut,
        opportunity?: ReleaseOpportunity,
        rebuildStartSeq?: number | null,
    ): ReleaseBatchPlan {
        const state = this.state(session);
        const budget = this.windowBudgets.get(session);
        const profile = this.profileFor(session);
        const targetOverride = profile.targetTokens ?? undefined;
        return planReleaseBatch(
            {
                revision: cut.revision,
                totalTokens: this.measurement(session).totalTokens,
                ...(budget
                    ? {
                          targetTokens: budget.threshold,
                          safetyTokens: budget.safety,
                          rebuildTokens: Math.round(budget.safety * 0.15),
                      }
                    : {}),
                ...(targetOverride !== undefined ? { targetTokensOverride: targetOverride } : {}),
                growthTokens: this.observedGrowth(session),
                outputPriceRatio: profile.outputPriceRatio,
                summaryExecution: this.summaryExecutionForSession(session),
                candidates: this.releaseCandidates(session, state, cut, rebuildStartSeq ?? null),
                activeCompaction: state.activeStart !== null,
                ...(opportunity === undefined ? {} : { opportunity }),
            },
            this.routeCosts(session),
        );
    }
    private routeCosts(session: Session): Readonly<SchedulingPolicy> {
        const profile = this.profileFor(session);
        return {
            cacheReadRatio: profile.cacheReadRatio,
            attentionBalance: profile.attentionBalance,
        };
    }
    private observedGrowth(session: Session): number | undefined {
        const pressure = this.pressureState(session);
        const route = session.requestHeader()?.config;
        if (
            pressure.route === null ||
            pressure.route.provider !== route?.provider ||
            pressure.route.model !== route?.model
        )
            return undefined;
        if (pressure.growthSamples.length >= 2) {
            const total = pressure.growthSamples.reduce((sum, sample) => sum + sample, 0);
            return Math.max(1, Math.ceil(total / pressure.growthSamples.length));
        }
        return undefined;
    }
    private async releaseBatch(
        agent: Agent,
        signal: AbortSignal,
        opportunity?: ReleaseOpportunity,
        rebuildStartSeq?: number | null,
    ) {
        signal.throwIfAborted();
        const session = agent.session;
        let released = 0;
        {
            using cut = await observeSessionCut(this.ctx, session, signal);
            if (!cut.current(session)) return 0;
            const permit = this.releasePlan(session, cut, opportunity, rebuildStartSeq);
            released = commitInlineReleases(
                this.ctx,
                session,
                this.state(session),
                signal,
                permit,
                cut,
            );
        }
        if (released > 0) {
            await this.ctx.sessions.flush(session);
            signal.throwIfAborted();
        }
        return released;
    }
    private selectionHasBusinessEvidence(
        session: Session,
        start: SessionSeq,
        end: SessionSeq,
        cut: SessionCut,
    ): boolean {
        const nodes = cut.surface;
        const first = nodes.indexOf(start);
        const last = nodes.indexOf(end);
        if (first < 0 || last < first) return false;
        const snapshots = new Map(
            this.pressureState(session).nodes.map((node) => [node.seq, node.snapshotEvidence]),
        );
        const tools = new Map(
            this.state(session).numbering.slots.map((slot) => [slot.currentSeq, slot.tool]),
        );
        return nodes.slice(first, last + 1).some((seq) => {
            const event = cut.events.get(seq);
            const message = event === undefined ? null : session.deriveEventMessage(event);
            return (
                message !== null &&
                hasSummaryBusinessEvidence(
                    message,
                    tools.get(seq) ?? null,
                    snapshots.get(seq) ?? undefined,
                )
            );
        });
    }
    pressureState(session: Session): PressureState {
        return this.projections.pressure.stateOf(session);
    }
    pressureStatus(session: Session) {
        const state = this.pressureState(session);
        const { nodes: _nodes, ...pressure } = planningPressure(
            state,
            this.ctx.tokenMeter.measure(session),
        );
        return { ...pressure, retentionPenalty: state.retentionPenalty, effect: state.effect };
    }
    measurement(session: Session) {
        const native = this.ctx.tokenMeter.measure(session);
        return { ...native, ...planningPressure(this.pressureState(session), native) };
    }
    private modelPressureBudget(window: number | undefined, provider: string, model: string) {
        const profile = this.profileForRoute(provider, model);
        const budget = planPressureBudget(window, {
            ...(profile.targetTokens !== null ? { targetTokens: profile.targetTokens } : {}),
            summaryMaxTokens: profile.summaryMaxTokens,
        });
        return budget === null ? null : { ...budget, retries: 1 };
    }
    private async pressureModelInfo(provider: string, model: string, signal?: AbortSignal) {
        try {
            const info = await this.ctx.llm.resolveModelInfo(provider, model, signal);
            signal?.throwIfAborted();
            return info;
        } catch (error) {
            signal?.throwIfAborted();
            if (error instanceof Error && error.name === "AbortError") throw error;
            return null;
        }
    }
    private async pressureBudget(agent: Agent, signal?: AbortSignal) {
        const header = agent.session.requestHeader()?.config;
        if (!header?.provider || !header.model) return null;
        const revision = agent.session.seq;
        const info = await this.pressureModelInfo(header.provider, header.model, signal);
        if (agent.session.seq !== revision || info === null) return null;
        return this.modelPressureBudget(info.context?.contextWindow, header.provider, header.model);
    }
    private retentionTokens(session: Session, retain: number, threshold: number) {
        const state = this.pressureState(session);
        const effect = state.effect;
        const lowestSinceCompaction =
            effect?.minObservedPromptTokens ?? effect?.observedPromptTokens ?? null;
        const missedTarget =
            lowestSinceCompaction !== null &&
            lowestSinceCompaction >= threshold &&
            effect?.route?.provider === state.route?.provider &&
            effect?.route?.model === state.route?.model;
        // A provider-confirmed budget miss uses the widest balanced prefix on the next pass.
        // Repeating a fixed half-tail can otherwise strand the same expensive replay forever.
        // Once primary pressure drops below threshold, the miss is resolved and normal retention resumes.
        return missedTarget ? 0 : Math.floor(retain / 2 ** state.retentionPenalty);
    }
    private protectedTailStart(session: Session, cut: SessionCut) {
        const nodes = cut.surface;
        const tools = new Map(
            this.state(session).numbering.slots.map((slot) => [slot.currentSeq, slot.tool]),
        );
        const snapshots = new Map(
            this.pressureState(session).nodes.map((node) => [node.seq, node.snapshotEvidence]),
        );
        let latestBusiness = nodes.length - 1;
        let latestHuman = -1;
        let latestBusinessAssistant = -1;
        for (let index = 0; index < nodes.length; index++) {
            const seq = nodes[index]!;
            const event = cut.events.get(seq);
            const message = event === undefined ? null : session.deriveEventMessage(event);
            if (message === null) continue;
            if (message.role === "user" && message.source.kind === "user") latestHuman = index;
            if (
                hasSummaryBusinessEvidence(
                    message,
                    tools.get(seq) ?? null,
                    snapshots.get(seq) ?? undefined,
                )
            ) {
                latestBusiness = index;
                if (message.role === "assistant") latestBusinessAssistant = index;
            }
        }
        return latestHuman > latestBusinessAssistant
            ? Math.min(latestBusiness, latestHuman)
            : latestBusiness;
    }
    private pressureRange(
        session: Session,
        measurement: ReturnType<ContextCompressionEngine["measurement"]>,
        retain: number,
        cut: SessionCut,
        protectedStart = this.protectedTailStart(session, cut),
    ) {
        const allowedCuts = new Set(cut.surface.slice(0, protectedStart + 1));
        const headSeq = measurement.nodes[0]?.seq;
        const headEvent = headSeq === undefined ? undefined : cut.events.get(headSeq);
        const head = headEvent === undefined ? null : session.deriveEventMessage(headEvent);
        return selectScheduledRange({
            nodes: measurement.nodes,
            retainTokens: retain,
            ...(head?.role === "system" && headSeq !== undefined
                ? { firstSystemSeq: headSeq }
                : {}),
            legalCutPredicate: (seq) =>
                allowedCuts.has(SessionSeq(seq)) &&
                toolPairingBalancedBefore(session, SessionSeq(seq)),
        });
    }
    private async compactForFoldPressure(
        agent: Agent,
        signal: AbortSignal,
        requested: boolean,
        budget: NonNullable<Awaited<ReturnType<ContextCompressionEngine["pressureBudget"]>>>,
    ) {
        let opportunity: ReturnType<ContextCompressionEngine["rebuildEvidence"]>;
        {
            using initialCut = await observeSessionCut(this.ctx, agent.session, signal);
            if (!initialCut.current(agent.session)) return null;
            opportunity = this.rebuildEvidence(agent.session, initialCut);
        }
        let measured = this.measurement(agent.session);
        if ((await this.releaseBatch(agent, signal, "pressure")) > 0) {
            const refreshed = await this.pressureBudget(agent, signal);
            if (refreshed === null) return null;
            budget = refreshed;
        }
        measured = this.measurement(agent.session);
        const pruner = this.ctx.get("toolResultPruner");
        if (pruner !== undefined) {
            const beforePruneSeq = agent.session.seq;
            pruner.pruneSession(agent.session);
            measured = this.measurement(agent.session);
            if (agent.session.seq !== beforePruneSeq) {
                using postPruneCut = await observeSessionCut(this.ctx, agent.session, signal);
                if (postPruneCut.current(agent.session))
                    opportunity = this.rebuildEvidence(agent.session, postPruneCut);
            }
        }
        const safetyPressure = () =>
            this.isSafetyPressure(agent.session, measured.totalTokens, budget);
        if (!safetyPressure()) {
            if (
                (!requested &&
                    measured.totalTokens < this.autoScheduleLowerBound(agent.session, budget)) ||
                (!requested && !this.autoEnabled)
            )
                return null;
            const scheduled = await this.inspectSchedule(agent, signal, opportunity);
            signal.throwIfAborted();
            if (
                scheduled.decision !== "execute" ||
                scheduled.selection === null ||
                agent.session.seq !== scheduled.revision
            )
                return null;
            return this.compactSelectedRange(
                SessionSeq(scheduled.selection.start),
                SessionSeq(scheduled.selection.end),
                agent,
                signal,
            );
        }
        let result: Awaited<ReturnType<BasicCompactionEngine["compactRegion"]>> | null = null;
        let retain = this.retentionTokens(agent.session, budget.retain, budget.threshold);
        for (let attempt = 0; attempt <= budget.retries && safetyPressure(); attempt++) {
            signal.throwIfAborted();
            let range: { start: number; end: number };
            let before: number;
            {
                using cut = await observeSessionCut(this.ctx, agent.session, signal);
                if (!cut.current(agent.session)) return result;
                measured = this.measurement(agent.session);
                const selected = this.pressureRange(agent.session, measured, retain, cut);
                if (selected === null) return result;
                if (
                    !(requested && result === null) &&
                    !this.selectionHasBusinessEvidence(
                        agent.session,
                        SessionSeq(selected.start),
                        SessionSeq(selected.end),
                        cut,
                    )
                )
                    return result;
                range = selected;
                before = measured.totalTokens;
            }
            result = await this.compactSelectedRange(
                SessionSeq(range.start),
                SessionSeq(range.end),
                agent,
                signal,
            );
            measured = this.measurement(agent.session);
            if (measured.totalTokens >= before) return result;
            retain = Math.floor(retain / 2);
        }
        return result;
    }
    schedulingStatus(agent: Agent, signal?: AbortSignal, limit = this.releasePolicy.catalogLimit) {
        return this.withPolicy(
            agent.session,
            () => this.schedulingStatusWithPolicy(agent, signal, limit),
            false,
        );
    }
    private async schedulingStatusWithPolicy(
        agent: Agent,
        signal?: AbortSignal,
        limit = this.releasePolicy.catalogLimit,
    ) {
        using cut = await observeSessionCut(this.ctx, agent.session, signal);
        if (!cut.current(agent.session))
            throw new Error("fold-context: scheduling observation changed");
        const pressure = this.pressureStatus(agent.session);
        const opportunity = this.rebuildEvidence(agent.session, cut);
        const snapshot = await this.inspectScheduleCut(agent, cut, signal, opportunity);
        if (snapshot.limits?.safetyTokens)
            this.windowBudgets.set(agent.session, {
                threshold: snapshot.limits.thresholdTokens,
                safety: snapshot.limits.safetyTokens,
            });
        const releaseBatch = this.releasePlan(
            agent.session,
            cut,
            undefined,
            opportunity.rebuildStartSeq,
        );
        const plan = snapshot.plan;
        const bound = Math.max(1, Math.min(128, limit));
        const effect = pressure.effect;
        const threshold = snapshot.thresholdTokens;
        return {
            policy: { ...this.routeCosts(agent.session) },
            window: {
                targetTokens: snapshot.thresholdTokens,
                safetyTokens: snapshot.limits?.safetyTokens ?? null,
                configuredTargetTokens: snapshot.limits?.configuredTargetTokens ?? null,
                targetClamped: snapshot.limits?.targetClamped ?? false,
            },
            auto: this.autoEnabled,
            revision: snapshot.revision,
            decision: snapshot.decision,
            reason: snapshot.reason,
            limits: snapshot.limits === null ? null : { ...snapshot.limits },
            summaryInput: snapshot.summaryInput === null ? null : { ...snapshot.summaryInput },
            releaseBatch: { ...releaseBatch, diagnostic: describeReleaseBatch(releaseBatch) },
            diagnostic: describeScheduling({
                ...snapshot,
                retryAfterSteps: snapshot.failure?.retryAfterSteps ?? 0,
            }),
            selection: snapshot.selection === null ? null : { ...snapshot.selection },
            failure: snapshot.failure === null ? null : { ...snapshot.failure },
            plan:
                plan === null
                    ? null
                    : {
                          ...plan,
                          markedIds: plan.markedIds.slice(0, bound),
                          markedIdsOmitted: Math.max(0, plan.markedIds.length - bound),
                      },
            pressure: {
                ...pressure,
                thresholdTokens: threshold,
                estimatedBelowThreshold:
                    threshold === null ? null : pressure.totalTokens < threshold,
                verification:
                    effect === null
                        ? "no_compaction"
                        : effect.status === "awaiting_usage" ||
                            effect.status === "awaiting_replacement"
                          ? effect.status
                          : effect.status === "route_changed"
                            ? "route_changed"
                            : threshold === null
                              ? "unknown_target"
                              : effect.observedPromptTokens! < threshold
                                ? "below_threshold"
                                : "above_threshold",
            },
            estimates:
                "HEURISTIC planning costs; replay output usage is a conservative estimate; effect remains unverified until a later primary request reports usage",
        };
    }
    releaseReminder(agent: Agent, signal?: AbortSignal) {
        return this.withPolicy(
            agent.session,
            () => this.releaseReminderWithPolicy(agent, signal),
            false,
        );
    }
    private async releaseReminderWithPolicy(agent: Agent, signal?: AbortSignal) {
        signal?.throwIfAborted();
        const session = agent.session;
        const header = session.requestHeader()?.config;
        const info =
            this.reminderPolicy.enabled && header?.provider && header.model
                ? await this.pressureModelInfo(header.provider, header.model, signal)
                : null;
        signal?.throwIfAborted();
        const initialState = this.state(session);
        const compactionBusy =
            initialState.activeStart !== null || this.hasSessionSummaryWork(session);
        const hasCandidates =
            this.reminderPolicy.enabled &&
            !compactionBusy &&
            initialState.entries.some(
                (entry) =>
                    entry.status === "available" &&
                    (entry.role === "tool" || entry.role === "image" || entry.role === "file"),
            );
        using cut = hasCandidates ? await observeSessionCut(this.ctx, session, signal) : null;
        const state = this.state(session);
        if (cut !== null && !cut.current(session)) {
            return {
                shouldEmit: false,
                reason: "no_candidates" as const,
                ids: [] as readonly string[],
                anchors: [] as readonly {
                    readonly id: string;
                    readonly tool: string | null;
                    readonly tokens: number;
                }[],
                totalCandidateTokens: 0,
                pressure: null,
                pressureBand: 0,
                nextState: state.reminderState,
                businessSteps: state.businessSteps,
                thresholdTokens: null,
            };
        }
        const current = session.requestHeader()?.config;
        const resolvedBudget =
            info !== null &&
            header?.provider &&
            header.model &&
            current?.provider === header.provider &&
            current.model === header.model &&
            current.maxTokens === header.maxTokens
                ? this.modelPressureBudget(
                      info.context?.contextWindow,
                      header.provider,
                      header.model,
                  )
                : null;
        if (resolvedBudget !== null) this.windowBudgets.set(session, resolvedBudget);
        const budget = resolvedBudget ?? this.windowBudgets.get(session) ?? null;
        const threshold = resolvedBudget?.threshold ?? null;
        const measurement = this.measurement(session);
        const rebuildStartSeq =
            cut === null ? null : this.rebuildEvidence(session, cut).rebuildStartSeq;
        const cacheLookup =
            cut === null
                ? undefined
                : this.buildCacheSuffixLookup(session, cut, measurement, rebuildStartSeq);
        const replacements =
            cut === null
                ? []
                : this.releaseCandidates(
                      session,
                      state,
                      cut,
                      rebuildStartSeq,
                      "available_tools",
                      cacheLookup,
                      measurement,
                  );
        const releases = new Map(replacements.map((candidate) => [candidate.seq, candidate]));
        const attachmentReleases =
            cut === null
                ? new Map()
                : estimateAvailableAttachmentReleases(this.ctx, session, state, cut);
        const attachmentCacheLookup = attachmentReleases.size > 0 ? cacheLookup : undefined;
        const candidates = state.entries.flatMap((entry) => {
            if (entry.status !== "available" || entry.currentSeq === null) return [];
            if (entry.role === "tool") {
                const release = releases.get(entry.currentSeq);
                if (release === undefined) return [];
                return [
                    {
                        id: entry.id,
                        tool: entry.tool,
                        preview: entry.preview,
                        tokens: release.savingTokens,
                        ageSteps: Math.max(0, state.businessSteps - entry.admittedAtBusinessStep),
                        lostCacheHitTokens: releaseCacheImpact(release).lostHits,
                        seq: release.seq,
                    },
                ];
            }
            if ((entry.role === "image" || entry.role === "file") && attachmentCacheLookup) {
                const priced = attachmentReleases.get(entry.id);
                if (priced === undefined) return [];
                const candidate = this.buildReleaseCandidate(
                    session,
                    measurement,
                    attachmentCacheLookup,
                    priced,
                );
                if (candidate === null) return [];
                return [
                    {
                        id: entry.id,
                        tool: entry.tool,
                        preview: entry.preview,
                        tokens: candidate.savingTokens,
                        ageSteps: Math.max(0, state.businessSteps - entry.admittedAtBusinessStep),
                        lostCacheHitTokens: releaseCacheImpact(candidate).lostHits,
                        seq: candidate.seq,
                    },
                ];
            }
            return [];
        });
        const coveredIds = new Set(state.lastSummary?.ids ?? []);
        const summarySeq = state.entries.some(
            (entry) =>
                (entry.role === "tool" || entry.role === "image" || entry.role === "file") &&
                entry.status === "summarized" &&
                coveredIds.has(entry.id),
        )
            ? state.lastSummary!.seq
            : 0;
        const costs = this.routeCosts(session);
        const profile = this.profileFor(session);
        const targetOverride = profile.targetTokens ?? undefined;
        const plan = planReleaseReminder(
            {
                step: state.businessSteps,
                totalTokens: measurement.totalTokens,
                ...(threshold === null ? {} : { targetTokens: threshold }),
                ...(budget
                    ? {
                          safetyTokens: budget.safety,
                          rebuildTokens: Math.round(budget.safety * 0.15),
                      }
                    : {}),
                ...(targetOverride !== undefined ? { targetTokensOverride: targetOverride } : {}),
                growthTokens: this.observedGrowth(session),
                cacheReadRatio: costs.cacheReadRatio,
                outputPriceRatio: profile.outputPriceRatio,
                attentionBalance: costs.attentionBalance,
                summaryExecution: this.summaryExecutionForSession(session),
                candidates,
                previous: state.reminderState,
                progressSeq: state.lastReleaseProgressSeq,
                summarySeq,
                activeCompaction: state.activeStart !== null || this.hasSessionSummaryWork(session),
                pressure:
                    threshold !== null && threshold > 0
                        ? measurement.totalTokens / threshold
                        : null,
            },
            this.reminderPolicy,
        );
        return { ...plan, businessSteps: state.businessSteps, thresholdTokens: threshold };
    }
    private latestFailure(state: LedgerState): SchedulingSnapshot["failure"] {
        const failure = state.lastSummaryFailure;
        if (failure == null || failure.seq <= (state.lastSummary?.seq ?? -1)) return null;
        const stepsSinceFailure = Math.max(0, state.businessSteps - failure.businessStep);
        const cooldown = 4;
        const freshIntent =
            state.entries.some(
                (entry) => entry.status === "queued" && (entry.queuedAt ?? -1) > failure.seq,
            ) || state.summaryRequests.some((request) => request.seq > failure.seq);
        return {
            seq: failure.seq,
            error: failure.error.slice(0, 1000),
            stepsSinceFailure,
            retryAfterSteps: freshIntent ? 0 : Math.max(0, cooldown - stepsSinceFailure),
        };
    }
    private async inspectSchedule(
        agent: Agent,
        signal?: AbortSignal,
        opportunity?: ReturnType<ContextCompressionEngine["rebuildEvidence"]>,
    ): Promise<SchedulingSnapshot> {
        using cut = await observeSessionCut(this.ctx, agent.session, signal);
        return await this.inspectScheduleCut(agent, cut, signal, opportunity);
    }
    private async inspectScheduleCut(
        agent: Agent,
        cut: SessionCut,
        signal?: AbortSignal,
        opportunity?: ReturnType<ContextCompressionEngine["rebuildEvidence"]>,
    ): Promise<SchedulingSnapshot> {
        signal?.throwIfAborted();
        const session = agent.session;
        const revision = cut.revision;
        let failure: SchedulingSnapshot["failure"] = null;
        const wait = (reason: string): SchedulingSnapshot => ({
            thresholdTokens: null,
            limits: null,
            summaryInput: null,
            revision,
            selection: null,
            plan: null,
            decision: "wait",
            reason,
            failure,
        });
        if (!cut.current(session)) return wait("state_changed");
        const state = this.state(session);
        failure = this.latestFailure(state);
        opportunity ??= this.rebuildEvidence(session, cut);
        if (state.activeStart !== null) return wait("active_compaction");
        const header = session.requestHeader();
        const routed = header?.config;
        if (!routed?.provider || !routed.model) return wait("no_route");
        const info = await this.pressureModelInfo(routed.provider, routed.model, signal);
        if (session.seq !== revision) return wait("state_changed");
        if (info === null) return wait("metadata_unavailable");
        const window = info.context?.contextWindow;
        if (window === undefined) return wait("missing_capacity");
        const budget = this.modelPressureBudget(window, routed.provider, routed.model);
        if (budget === null) return wait("invalid_capacity");
        const { threshold, retain } = budget;
        const measurement = this.measurement(session);
        const headSeq = measurement.nodes[0]?.seq;
        const headEvent = headSeq === undefined ? undefined : cut.events.get(headSeq);
        const head = headEvent === undefined ? null : session.deriveEventMessage(headEvent);
        const firstSystemSeq = head?.role === "system" ? headSeq : undefined;
        const retentionTokens = this.retentionTokens(session, retain, threshold);
        const protectedStart = this.protectedTailStart(session, cut);
        const selection = this.pressureRange(
            session,
            measurement,
            retentionTokens,
            cut,
            protectedStart,
        );
        const headerOverheadTokens = Math.max(
            0,
            measurement.totalTokens - measurement.surfaceTokens,
        );
        const systemHeadTokens = firstSystemSeq === undefined ? 0 : measurement.nodes[0]!.tokens;
        const protectedSeqs = new Set<number>(cut.surface.slice(protectedStart));
        const protectedTailTokens = measurement.nodes.reduce(
            (total, node) =>
                total +
                (node.seq !== firstSystemSeq && protectedSeqs.has(node.seq) ? node.tokens : 0),
            0,
        );
        const limits: SchedulingLimits = {
            heuristic: "HEURISTIC",
            contextWindowTokens: window,
            thresholdTokens: threshold,
            safetyTokens: budget.safety,
            configuredTargetTokens: budget.configuredTarget,
            targetClamped: budget.targetClamped,
            retentionTokens,
            headerOverheadTokens,
            systemHeadTokens,
            protectedTailTokens,
            minimumPromptTokens: headerOverheadTokens + systemHeadTokens + protectedTailTokens,
        };
        if (selection === null) {
            return {
                ...wait("no_selection"),
                thresholdTokens: threshold,
                limits,
            };
        }
        if (
            this.autoEnabled &&
            measurement.totalTokens >= threshold &&
            !this.hasSummaryRequest(session) &&
            !this.selectionHasBusinessEvidence(
                session,
                SessionSeq(selection.start),
                SessionSeq(selection.end),
                cut,
            )
        )
            return {
                ...wait(
                    this.pressureState(session).effect?.status === "ineffective"
                        ? "ineffective_compaction"
                        : "no_business_evidence",
                ),
                thresholdTokens: threshold,
                limits,
                selection,
            };
        const start = measurement.nodes.findIndex((node) => node.seq === selection.start);
        const end = measurement.nodes.findIndex((node) => node.seq === selection.end);
        const selectedNodes = start < 0 ? [] : measurement.nodes.slice(start, end + 1);
        const selected = new Set(selectedNodes.map((node) => node.seq));
        const excluded = selectedExclusions(state, selected, revision, "transcript");
        const region = selectedNodes.flatMap((node) => {
            const event = cut.events.get(node.seq);
            const message = event === undefined ? null : session.deriveEventMessage(event);
            return message === null ? [] : [message];
        });
        const input = firstSystemSeq !== undefined && head !== null ? [head, ...region] : region;
        const current = conversationRoute(agent);
        const profile = this.profileForRoute(current.provider, current.model);
        const executionPlan = resolveExecutionPlan(profile, current);
        if (executionPlan.sessionTarget === null && executionPlan.fallbackCandidates.length === 0)
            return wait("no_matching_summary_model");
        const nativeAdmission =
            selection === null
                ? null
                : await this.sessionSummaries.estimate(
                      agent,
                      { start: selection.start, end: selection.end },
                      signal ?? new AbortController().signal,
                  );
        signal?.throwIfAborted();
        if (session.seq !== revision) return wait("state_changed");
        const target =
            nativeAdmission !== null
                ? executionPlan.sessionTarget!
                : executionPlan.fallbackCandidates[0];
        if (!target) return wait("session_summary_unavailable");
        const currentInputTokens = Math.max(measurement.totalTokens, measurement.surfaceTokens);
        const systemTokens =
            selection === null || firstSystemSeq === undefined
                ? 0
                : this.ctx.tokenMeter.estimateMessage(head!);
        const toolsTokens = this.pressureState(session).toolsTokens;
        let images: "native" | "references" = "native";
        let summaryInput: SummaryInputEstimate | null = null;
        if (nativeAdmission === null) {
            images = await this.summaryImages(
                input.filter((message) => !isSummaryControlNotice(message)),
                target,
                signal,
            );
            signal?.throwIfAborted();
            if (session.seq !== revision) return wait("state_changed");
            if (selection !== null) {
                const projected = this.summaryProjection(input, agent, revision, images).messages;
                const projectedTokens = projected.reduce(
                    (total, message) =>
                        total + priceRouteMessage(this.ctx, message, undefined, target),
                    0,
                );
                const instruction = createUserMessage({
                    source: { kind: "user" },
                    content: [
                        {
                            type: "text",
                            text: independentSummaryInstruction(this.promptBodyFor(profile)),
                        },
                    ],
                });
                const framingTokens = 256 + this.ctx.tokenMeter.estimateMessage(instruction);
                summaryInput = {
                    execution: "independent",
                    historyTokens: Math.max(0, projectedTokens - systemTokens),
                    systemTokens,
                    toolsTokens,
                    framingTokens,
                    totalTokens: projectedTokens + toolsTokens + framingTokens,
                };
            }
        } else {
            const calibratedSystemTokens = systemHeadTokens;
            const calibratedToolsTokens = Math.round(toolsTokens * measurement.densityScale);
            const framingTokens = Math.max(0, nativeAdmission.inputTokens - currentInputTokens);
            summaryInput = {
                execution: "session",
                historyTokens: Math.max(
                    0,
                    currentInputTokens - calibratedSystemTokens - calibratedToolsTokens,
                ),
                systemTokens: calibratedSystemTokens,
                toolsTokens: calibratedToolsTokens,
                framingTokens,
                totalTokens: nativeAdmission.inputTokens,
            };
        }
        const cacheHits = this.cacheHitEstimates(session, cut, opportunity.rebuildStartSeq);
        const usage = this.cacheEvidence(session, cut);
        const cacheState =
            cacheHits === undefined || usage?.cacheReadTokens === undefined
                ? "unknown"
                : usage.cacheReadTokens === 0
                  ? "uncached"
                  : "cached";
        const requested = this.hasSummaryRequest(session);
        const totalTokens = Math.max(measurement.totalTokens, measurement.surfaceTokens);
        const selectedTokens = selectedNodes.reduce((total, node) => total + node.tokens, 0);
        const queuedMarked = excluded.filter((entry) => entry.status === "queued");
        const plan = planScheduledCompaction(
            {
                trigger: requested ? "model_request" : "backlog",
                totalTokens,
                selectedTokens,
                prefixTokens: firstSystemSeq === undefined ? 0 : measurement.nodes[0]!.tokens,
                markedIds: queuedMarked.map((entry) => entry.id),
                summaryExecution: summaryInput?.execution ?? "independent",
                summaryFramingTokens: summaryInput?.framingTokens ?? 0,
                cacheState,
                independentRebuildTokens: opportunity.independentRebuildTokens,
                headerOverheadTokens,
                auto: this.autoEnabled,
                targetTokens: threshold,
                ...(budget.configuredTarget !== null
                    ? { targetTokensOverride: budget.configuredTarget }
                    : {}),
                safetyTokens: budget.safety,
                growthTokens: this.observedGrowth(session),
                summaryMaxTokens: nativeAdmission?.maxTokens ?? profile.summaryMaxTokens,
                outputPriceRatio: profile.outputPriceRatio,
                ...(this.isSafetyPressure(session, totalTokens, budget)
                    ? { safety: "pressure" as const }
                    : {}),
            },
            this.routeCosts(session),
        );
        const cooling =
            plan.reason !== "safety_pressure" && failure !== null && failure.retryAfterSteps > 0;
        return {
            revision,
            thresholdTokens: threshold,
            limits,
            summaryInput,
            selection,
            plan,
            decision: cooling ? "wait" : plan.decision,
            reason: cooling ? "failed_cooldown" : plan.reason,
            failure,
        };
    }
    private async summaryImages(
        messages: readonly Message[],
        target: SummaryCandidate,
        signal?: AbortSignal,
    ) {
        if (
            this.summaryPolicy.images !== "auto" ||
            !messages.some((message) => message.content.some((block) => block.type === "image"))
        )
            return "references" as const;
        try {
            const info = await this.ctx.llm.resolveModelInfo(target.provider, target.model, signal);
            return info.inputModalities?.includes("image")
                ? ("native" as const)
                : ("references" as const);
        } catch (error) {
            signal?.throwIfAborted();
            if (!isSummaryModelFailure(error)) throw error;
            // Capability lookup failure must not prevent later candidates from being attempted.
            return "references" as const;
        }
    }
    private summaryProjection(
        input: readonly Message[],
        agent: Agent,
        cutoff: number,
        images: "native" | "references",
    ) {
        const state = this.state(agent.session);
        const policy = { reasoning: this.summaryPolicy.reasoning, images };
        return { messages: projectSummaryInput(state, input, cutoff, policy), policy };
    }
    protected override async summarize(
        input: SummaryInput,
        agent: Agent,
        signal?: AbortSignal,
    ): Promise<SummaryResult> {
        const state = this.state(agent.session);
        if (state.activeStart === null || state.activeCompactionId === null)
            throw new Error(
                "fold-context: summarization requires an official compaction transaction",
            );
        const prepared = this.preparedSessionSummaries.get(agent.session);
        if (prepared) {
            using cut = await observeSessionCut(this.ctx, agent.session, signal);
            if (
                !cut.current(agent.session) ||
                this.state(agent.session).activeCompactionId !== state.activeCompactionId
            )
                throw new Error("fold-context: prepared summary observation changed");
            const valid = validateSummaryRange(
                agent.session,
                this.state(agent.session).numbering,
                prepared.plan.range,
                cut,
            );
            if (!valid.valid)
                throw new Error(`fold-context: prepared summary range changed: ${valid.reason}`);
            const expected = prepared.plan.range.nodes.flatMap((node) =>
                node.messageId === null ? [] : [node.messageId],
            );
            const first = input.messages[0];
            const actual = input.messages
                .slice(first?.role === "system" && !expected.includes(first.id) ? 1 : 0)
                .map((message) => message.id);
            if (
                actual.length !== expected.length ||
                actual.some((id, index) => id !== expected[index])
            )
                throw new Error(
                    "fold-context: official summary selection differs from the prepared range",
                );
        }
        if (prepared && prepared.summary !== null) {
            return {
                provider: prepared.plan.provider,
                model: prepared.plan.model,
                maxTokens: prepared.plan.maxTokens,
                summary: [
                    {
                        type: "text",
                        text: sessionSummaryStamp(
                            state.activeCompactionId,
                            prepared.plan.checkpointId,
                        ),
                    },
                    { type: "text", text: prepared.summary },
                ],
            };
        }
        const current = conversationRoute(agent);
        const profile = this.profileForRoute(current.provider, current.model);
        const executionPlan = resolveExecutionPlan(profile, current);
        const candidates = executionPlan.fallbackCandidates;
        const cap = profile.summaryMaxTokens;
        const promptBody = prepared
            ? (prepared.plan.promptBody ?? DEFAULT_SUMMARY_PROMPT)
            : this.promptBodyFor(profile);
        const failures: Error[] = [];
        for (const target of candidates) {
            signal?.throwIfAborted();
            try {
                const images = await this.summaryImages(
                    input.messages.filter((message) => !isSummaryControlNotice(message)),
                    target,
                    signal,
                );
                const projected = this.summaryProjection(
                    input.messages,
                    agent,
                    state.activeStart,
                    images,
                );
                const result = await requestSummary(
                    this.ctx,
                    { ...input, messages: projected.messages },
                    agent,
                    target,
                    cap,
                    signal,
                    promptBody,
                );
                signal?.throwIfAborted();
                return {
                    ...result,
                    summary: [
                        {
                            type: "text",
                            text: projectionStamp(
                                projected.policy,
                                state.activeCompactionId,
                                images,
                                prepared?.plan.checkpointId,
                            ),
                        },
                        ...result.summary,
                    ],
                };
            } catch (error) {
                signal?.throwIfAborted();
                if (!isSummaryModelFailure(error)) throw error;
                failures.push(
                    new Error(
                        `${target.provider}/${target.model}${target.reasoningEffort ? ` (${target.reasoningEffort})` : ""}: ${error instanceof Error ? error.message : String(error)}`,
                        { cause: error },
                    ),
                );
            }
        }
        throw new AggregateError(
            failures,
            candidates.length === 0
                ? profile.summary.mode === "session" && profile.summary.fallback === "none"
                    ? "fold-context: session summary unavailable and independent fallback is disabled"
                    : "fold-context: no summary model configured for this session"
                : `fold-context: all summary models failed: ${failures.map((error) => error.message).join("; ")}`,
        );
    }
}
