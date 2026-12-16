import test from "node:test";
import assert from "node:assert/strict";
import {
    createAssistantMessage,
    createDeveloperMessage,
    createToolResultMessage,
    markAgentLoopRequest,
} from "@deepseek-ai/dsh-llm";
import { fixture } from "./fixture.mjs";
import { admit, attachmentFixture, attachmentSlots, png } from "./attachment-fixture.mjs";
import { estimateInlineReleases } from "../lib/integration/inline-release.js";
import { withSessionCut } from "../lib/integration/session-cut.js";
import { RELEASE_REPORT_KEY } from "../lib/domain/release-report.js";
import { planScheduledCompaction } from "../lib/domain/scheduler.js";
import { normalizePolicyOverrides } from "../lib/domain/settings-catalog.js";

const signal = () => new AbortController().signal;

function observePrimaryRequest(f) {
    f.ctx.waterfall(
        "llm/stream",
        markAgentLoopRequest({
            ...f.session.requestHeader().config,
            sessionId: f.session.id,
            messages: f.session.deriveMessages(),
        }),
        () => (async function* () {})(),
    );
}

function appendPrimaryAnswer(f, step, text, usage, extraBlocks = []) {
    f.advanceSteps(step);
    f.session.append("step/start", { turn: 1, step });
    const event = f.session.append(
        "assistant/message",
        {
            turn: 1,
            step,
            stream: [],
            message: createAssistantMessage({
                source: { provider: "test", model: "fixture" },
                content: [...extraBlocks, { type: "text", text }],
            }),
            ...(usage === undefined ? {} : { usage }),
        },
        { surfaceOp: "append" },
    );
    f.session.append("step/end", { turn: 1, step });
    return event;
}

test("implicit-caching providers (no cacheWriteTokens) protect the sent turn as warm cache", async (t) => {
    const f = await fixture({
        compaction: { auto: false, targetTokens: 100000, cacheReadRatio: 0.1 },
        scheduling: { releasePreference: 0 },
    });
    t.after(f.close);
    f.session.append("turn/start", { turn: 1 });
    f.appendUser("Objective.");
    const older = f.toolRound("read_old", "Old evidence. ".repeat(300));
    const olderId = f.idFor(older);
    f.appendUser("Large trailing work sent on request 1. ".repeat(1500));
    observePrimaryRequest(f);
    const sentTokens = f.meter.measure(f.session).totalTokens;
    // DeepSeek/OpenAI/Gemini style: cacheReadTokens=0, cacheWriteTokens=undefined, inputTokens=sentTokens.
    appendPrimaryAnswer(f, 10, "Analyzed request 1.", {
        inputTokens: sentTokens,
        outputTokens: 16,
        cacheReadTokens: 0,
    });
    await f.invoke("context_release", { ids: [Number(olderId)], reason: "Done with old file" });
    const { releaseBatch } = await f.engine.schedulingStatus(f.agent);
    assert.equal(releaseBatch.decision, "wait");
    assert.equal(releaseBatch.reason, "cache_cost");
    assert.ok(releaseBatch.evaluated.inputCost.lostCacheHitTokens > sentTokens * 0.5);
});

test("route visual token pricing is used for image release economics and release report", async (t) => {
    const f = await attachmentFixture(t, {
        compaction: { auto: false, targetTokens: 100000, cacheReadRatio: 0.1 },
        scheduling: { releasePreference: 50 },
    });
    f.llm.imageRequestPricing = () => ({
        priceImages: (images) => images.map(() => ({ visualTokens: 1600, text: "[image]" })),
    });
    f.session.append("turn/start", { turn: 1 });
    const ref = await f.store.saveImage({
        data: png(),
        mediaType: "image/png",
        width: 1920,
        height: 1080,
        name: "screenshot.png",
    });
    await admit(f, [
        { type: "text", text: "Inspect this screenshot." },
        { type: "image", attachment: ref },
    ]);
    const imageId = attachmentSlots(f)[0].id;
    await f.invoke("context_release", { ids: [Number(imageId)], reason: "Screenshot analyzed" });
    const { estimate, plan } = await withSessionCut(f.ctx, f.session, (cut) => ({
        estimate: estimateInlineReleases(f.ctx, f.session, f.engine.state(f.session), cut),
        plan: f.engine.releasePlan(f.session, cut),
    }));
    assert.ok(estimate.beforeTokens >= 1600, `expected >=1600, got ${estimate.beforeTokens}`);
    assert.ok(estimate.beforeTokens - estimate.afterTokens >= 1500);
    assert.equal(plan.decision, "execute");
    assert.ok(
        plan.releaseTokens >= 1500,
        `expected releaseTokens >= 1500, got ${plan.releaseTokens}`,
    );
    assert.ok(
        plan.rebuildTokens < 200,
        `placeholder should not inherit visual tokens: ${plan.rebuildTokens}`,
    );
    assert.equal(await f.engine.compactIfNeeded(f.agent, "pressure", signal()), null);
    const prune = f.session
        .snapshotEvents()
        .find((event) => event.type === "compaction/prune" && RELEASE_REPORT_KEY in event.data);
    assert.ok(prune);
    const report = prune.data[RELEASE_REPORT_KEY];
    assert.ok(report.tokenEstimate.beforeTokens >= 1600);
    assert.ok(report.tokenEstimate.beforeTokens - report.tokenEstimate.afterTokens >= 1500);
});

test("density calibration separates CJK/code underestimation from fixed header overhead and drops bias after compaction", async (t) => {
    const f = await fixture({
        compaction: { auto: true, targetTokens: 80000 },
    });
    t.after(f.close);
    f.llm.resolveModelInfo = async () => ({ context: { contextWindow: 128000 } });
    f.session.append("turn/start", { turn: 1 });
    for (let step = 0; step < 5; step++) {
        f.toolRound("read_zh", "中文业务证据内容分析结果记录。".repeat(400));
    }
    f.appendUser("保持当前中文任务上下文。".repeat(200));
    const rawSurface = f.meter.measure(f.session).surfaceTokens;
    assert.ok(rawSurface > 5000);
    // Provider reports ~2x real tokens vs chars/4 heuristic.
    const providerPrompt = rawSurface * 2;
    appendPrimaryAnswer(f, 20, "已完成中文文档分析。", {
        inputTokens: providerPrompt,
        outputTokens: 64,
        cacheReadTokens: 0,
    });
    const beforeStatus = await f.engine.schedulingStatus(f.agent);
    assert.ok(
        beforeStatus.pressure.densityScale > 1.8 && beforeStatus.pressure.densityScale <= 2.1,
    );
    assert.ok(
        beforeStatus.limits.headerOverheadTokens < 1000,
        `message bias must not masquerade as headerOverheadTokens: ${beforeStatus.limits.headerOverheadTokens}`,
    );
    assert.equal(
        beforeStatus.diagnostic.constraints.some((c) => c.code === "fixed_overhead"),
        false,
    );
    // Compact older 80% of history and confirm totalTokens drops proportionally (not stuck with +rawSurface bias).
    const nodes = f.session.surface.nodes;
    const endIdx = nodes.length - 3;
    await f.engine.compactRegion(nodes[0], nodes[endIdx], f.agent, signal());
    const afterPressure = f.engine.pressureStatus(f.session);
    assert.ok(
        afterPressure.totalTokens < providerPrompt * 0.5,
        `expected proportional drop below ${providerPrompt * 0.5}, got ${afterPressure.totalTokens}`,
    );
});

test("observedGrowth works in the first compaction cycle and ignores control-only steps and compaction transitions", async (t) => {
    const f = await fixture({
        compaction: { auto: true, targetTokens: 50000 },
    });
    t.after(f.close);
    f.llm.resolveModelInfo = async () => ({ context: { contextWindow: 128000 } });
    f.session.append("turn/start", { turn: 1 });
    f.appendUser("Start long investigation. ".repeat(200));
    appendPrimaryAnswer(f, 1, "Step 1 complete.", { inputTokens: 2000, outputTokens: 50 });
    f.toolRound("read_a", "File A content. ".repeat(500));
    appendPrimaryAnswer(f, 2, "Step 2 complete.", { inputTokens: 6000, outputTokens: 50 });
    f.toolRound("read_b", "File B content. ".repeat(500));
    appendPrimaryAnswer(f, 3, "Step 3 complete.", { inputTokens: 10000, outputTokens: 50 });
    // Before any compaction, growth should already be observed_growth (~4000/step).
    const status = await f.engine.schedulingStatus(f.agent);
    assert.equal(status.plan.confidence, "observed_growth");
    assert.equal(status.plan.growthTokens, 4000);

    // Step 3 -> Step 4 includes real business work (+4000), while Step 4 itself is a
    // control-only call (context_status). Step 4 -> Step 5 (+50 control chatter) must not dilute growth.
    f.toolRound("read_c", "File C content. ".repeat(500));
    f.session.append("step/start", { turn: 1, step: 4 });
    f.session.append(
        "assistant/message",
        {
            turn: 1,
            step: 4,
            stream: [],
            message: createAssistantMessage({
                source: { provider: "test", model: "fixture" },
                content: [
                    { type: "tool-call", id: "ctrl-1", name: "context_status", arguments: "{}" },
                ],
            }),
            usage: { inputTokens: 14000, outputTokens: 20 },
        },
        { surfaceOp: "append" },
    );
    f.session.append("tool/call", {
        turn: 1,
        step: 4,
        callId: "ctrl-1",
        name: "context_status",
        arguments: "{}",
    });
    f.session.append(
        "tool/result",
        {
            turn: 1,
            step: 4,
            message: createToolResultMessage({
                callId: "ctrl-1",
                content: [{ type: "text", text: "{}" }],
                isError: false,
            }),
        },
        { surfaceOp: "append" },
    );
    f.session.append("step/end", { turn: 1, step: 4 });
    appendPrimaryAnswer(f, 5, "Resumed after status.", { inputTokens: 14050, outputTokens: 20 });
    const afterControl = await f.engine.schedulingStatus(f.agent);
    assert.equal(afterControl.plan.growthTokens, 4000);
});

test("compactPressure preserves explicit context_compact when release clears safety pressure", async (t) => {
    const f = await fixture({
        compaction: { auto: false, targetTokens: 20000, cacheReadRatio: 1 },
        scheduling: { releasePreference: 0 },
    });
    t.after(f.close);
    f.llm.resolveModelInfo = async () => ({ context: { contextWindow: 30000 } });
    f.session.append("turn/start", { turn: 1 });
    f.appendUser("Historical evidence to summarize. ".repeat(1200));
    const big = f.toolRound("read_big", "RELEASABLE_BIG_RESULT ".repeat(3000));
    const bigId = f.idFor(big);
    await f.invoke("context_release", { ids: [Number(bigId)], reason: "Consumed" });
    await f.invoke("context_compact", { reason: "Explicit model checkpoint request" });
    f.appendUser("Current active task. ".repeat(400));
    observePrimaryRequest(f);
    // Force safety pressure initially, then let release bring total below targetTokens.
    const statusBefore = f.engine.pressureStatus(f.session);
    f.llm.resolveModelInfo = async () => ({
        context: { contextWindow: Math.ceil(statusBefore.totalTokens * 1.05) },
    });
    let inspected = false;
    const origInspect = f.engine.inspectSchedule.bind(f.engine);
    f.engine.inspectSchedule = async (...args) => {
        inspected = true;
        return origInspect(...args);
    };
    await f.engine.compactIfNeeded(f.agent, "pressure", signal());
    assert.equal(f.engine.state(f.session).entries.find((e) => e.id === bigId)?.status, "released");
    assert.equal(
        inspected,
        true,
        "explicit context_compact must still be evaluated after release clears safety pressure",
    );
});

test("safety pressure does not open a doomed transaction when only session-only summary model is configured and unavailable", async (t) => {
    const f = await fixture({
        compaction: { auto: true, targetTokens: 2048 },
        summaryModels: [{ provider: "test", model: "fixture", onlyWhenSessionMatches: true }],
    });
    t.after(f.close);
    f.llm.resolveModelInfo = async () => ({ context: { contextWindow: 4096 } });
    f.session.append("turn/start", { turn: 1 });
    f.appendUser("Large history exceeding safety boundary. ".repeat(600));
    f.appendUser("Current task. ".repeat(100));
    const beforeSeq = f.session.seq;
    const result = await f.engine.compactIfNeeded(f.agent, "pressure", signal());
    assert.equal(result, null);
    assert.equal(f.calls.length, 0);
    assert.equal(
        f.session.snapshotEvents().some((e) => e.type === "compaction/start"),
        false,
        "must not open a doomed compaction transaction",
    );
    assert.equal(f.session.seq, beforeSeq);
});

test("delayed release-control cleanup defers when buried under warm KV cache", async (t) => {
    const f = await fixture({
        compaction: { auto: false, targetTokens: 100000, cacheReadRatio: 0.1 },
        scheduling: { releasePreference: 0 },
    });
    t.after(f.close);
    f.session.append("turn/start", { turn: 1 });
    const target = f.toolRound("read", "Target content. ".repeat(200));
    const id = f.idFor(target);
    // Simulate a direct context_release call that is already settled before a subsequent cached turn.
    f.session.append("step/start", { turn: 1, step: 5 });
    const callAssistant = f.session.append(
        "assistant/message",
        {
            turn: 1,
            step: 5,
            stream: [],
            message: createAssistantMessage({
                source: { provider: "test", model: "fixture" },
                content: [
                    {
                        type: "tool-call",
                        id: "rel-1",
                        name: "context_release",
                        arguments: JSON.stringify({ ids: [Number(id)], reason: "Done" }),
                    },
                ],
            }),
        },
        { surfaceOp: "append" },
    );
    f.session.append("tool/call", {
        turn: 1,
        step: 5,
        callId: "rel-1",
        name: "context_release",
        arguments: JSON.stringify({ ids: [Number(id)], reason: "Done" }),
    });
    const outcome = await f.execute({
        name: "context_release",
        arguments: { ids: [Number(id)], reason: "Done" },
        callId: "rel-1",
        agent: f.agent,
        signal: signal(),
    });
    f.session.append(
        "tool/result",
        {
            turn: 1,
            step: 5,
            message: createToolResultMessage({
                callId: "rel-1",
                content: outcome.content,
                isError: false,
            }),
            meta: outcome.meta,
        },
        { surfaceOp: "append" },
    );
    f.session.append("step/end", { turn: 1, step: 5 });
    // Release the target now, then warm a large cached suffix after the release-control group.
    await f.engine.releaseBatch(f.agent, signal(), "pressure");
    f.appendUser("Massive subsequent conversation cached after release call. ".repeat(2000));
    observePrimaryRequest(f);
    const total = f.meter.measure(f.session).totalTokens;
    appendPrimaryAnswer(f, 6, "Warmed cache over everything.", {
        inputTokens: 0,
        outputTokens: 20,
        cacheReadTokens: total,
    });
    // Now run agent/request: pruning callAssistant (~50 tokens) would bust >20k cached tokens!
    f.session.append("step/start", { turn: 1, step: 7 });
    await f.ctx.waterfall(
        "agent/request",
        { agent: f.agent, turn: 1, step: 7, signal: signal() },
        async () => ({ provider: "test", model: "fixture" }),
    );
    f.session.append("step/end", { turn: 1, step: 7 });
    assert.ok(
        f.session.surface.nodes.includes(callAssistant.seq),
        "buried release-control group must stay to protect warm KV cache",
    );
});

test("missedTarget resets normal retention once primary prompt drops below threshold", async (t) => {
    const f = await fixture({
        compaction: { auto: true, targetTokens: 8000 },
    });
    t.after(f.close);
    f.llm.resolveModelInfo = async () => ({ context: { contextWindow: 16000 } });
    f.session.append("turn/start", { turn: 1 });
    f.appendUser("Old work. ".repeat(600));
    f.appendUser("Tail work. ".repeat(200));
    await f.engine.compactRegion(
        f.session.surface.nodes[0],
        f.session.surface.nodes[0],
        f.agent,
        signal(),
    );
    // First observation after compaction is above threshold -> missedTarget = true -> retentionTokens = 0.
    appendPrimaryAnswer(f, 2, "Still above target.", { inputTokens: 9000, outputTokens: 20 });
    assert.equal((await f.engine.schedulingStatus(f.agent)).limits.retentionTokens, 0);
    // Later observation drops below threshold -> missedTarget resolved -> normal retention restored!
    appendPrimaryAnswer(f, 3, "Dropped below target.", { inputTokens: 5000, outputTokens: 20 });
    assert.ok((await f.engine.schedulingStatus(f.agent)).limits.retentionTokens > 0);
    // Even if pressure grows above threshold again later, retention stays normal!
    appendPrimaryAnswer(f, 4, "Grew back up naturally.", { inputTokens: 8500, outputTokens: 20 });
    assert.ok((await f.engine.schedulingStatus(f.agent)).limits.retentionTokens > 0);
});

test("releaseReminder suppresses conflicting reminders during session summary preparation and includes releasable user images", async (t) => {
    const f = await attachmentFixture(t, {
        compaction: { auto: false, targetTokens: 10000, cacheReadRatio: 0.1 },
        summaryModels: [{ provider: "test", model: "fixture", useSessionAgent: true }],
    });
    f.llm.imageRequestPricing = () => ({
        priceImages: (images) => images.map(() => ({ visualTokens: 3000, text: "[image]" })),
    });
    Object.assign(f.agent, { steer() {}, inject() {}, whenIdle() {} });
    f.llm.prepareCall = async (config) => ({
        config,
        context: { contextWindow: 131072 },
    });
    f.session.append("turn/start", { turn: 1 });
    const ref = await f.store.saveImage({
        data: png(),
        mediaType: "image/png",
        width: 1920,
        height: 1080,
        name: "large-diagram.png",
    });
    await admit(
        f,
        [
            { type: "text", text: "See this diagram." },
            { type: "image", attachment: ref },
        ],
        1,
    );
    // Age 4 business steps so the user image attachment becomes reminder-eligible at low pressure.
    appendPrimaryAnswer(f, 2, "Analyzed part 1.");
    appendPrimaryAnswer(f, 3, "Analyzed part 2.");
    appendPrimaryAnswer(f, 4, "Analyzed part 3.");
    // Mark prompt explicitly uncached so firstRequestSaving > 0 triggers "benefit" reminder.
    observePrimaryRequest(f);
    appendPrimaryAnswer(f, 5, "Analyzed part 4.", {
        inputTokens: f.meter.measure(f.session).totalTokens,
        outputTokens: 10,
        cacheReadTokens: 0,
        cacheWriteTokens: 0,
    });
    const reminder = await f.engine.releaseReminder(f.agent, signal());
    const imageId = attachmentSlots(f)[0].id;
    assert.equal(reminder.decision, "remind");
    assert.ok(
        reminder.candidates.some((c) => c.id === imageId && c.tokens >= 2500),
        `expected user image ${imageId} in reminder candidates: ${JSON.stringify(reminder.candidates)}`,
    );

    // Now start session summary preparation: reminder must be suppressed with active_compaction.
    const nodes = f.session.surface.nodes;
    const prepared = await f.engine.sessionSummaries.prepare(
        f.agent,
        { start: nodes[0], end: nodes[0] },
        signal(),
    );
    assert.ok(prepared);
    const duringPrep = await f.engine.releaseReminder(f.agent, signal());
    assert.equal(duringPrep.decision, "wait");
    assert.equal(duringPrep.reason, "active_compaction");
});

test("SessionSummaryCoordinator.admit uses calibrated engine measurement rather than raw tokenMeter", async (t) => {
    const f = await fixture({
        compaction: { auto: false, targetTokens: 100000 },
        summaryModels: [{ provider: "test", model: "fixture", useSessionAgent: true }],
    });
    t.after(f.close);
    Object.assign(f.agent, { steer() {}, inject() {}, whenIdle() {} });
    f.llm.prepareCall = async (config) => ({
        config,
        context: { contextWindow: 12000 },
    });
    f.session.append("turn/start", { turn: 1 });
    f.appendUser("中文历史消息。".repeat(300));
    f.appendUser("中文当前任务。".repeat(300));
    const rawTotal = f.meter.measure(f.session).totalTokens;
    assert.ok(rawTotal < 4000, `raw tokenMeter should be small: ${rawTotal}`);
    // Provider reports calibrated prompt = 11,500 tokens (won't fit in 12,000 window with 8192 maxTokens!).
    appendPrimaryAnswer(f, 1, "已收到。", { inputTokens: 11500, outputTokens: 20 });
    const nodes = f.session.surface.nodes;
    const estimate = await f.engine.sessionSummaries.estimate(
        f.agent,
        { start: nodes[0], end: nodes[0] },
        signal(),
    );
    assert.equal(
        estimate,
        null,
        "calibrated pressure must prevent admitting an overflowing session summary",
    );
});

test("context_status isolates pinned session policy from concurrent idle session refreshes", async (t) => {
    const profile = {
        summaryModels: [{ provider: "test", model: "fixture" }],
        policy: normalizePolicyOverrides({
            compaction: { auto: false },
            summary: { reasoning: "preserve", images: "auto" },
            reminders: { enabled: true },
        }),
    };
    const f = await fixture({ profileSettings: profile, presetPolicy: {} });
    t.after(f.close);
    f.session.append("turn/start", { turn: 1 });
    const start = f.appendUser("Historical evidence. ".repeat(200));
    f.appendUser("Current task.");
    const entered = Promise.withResolvers();
    const resume = Promise.withResolvers();
    t.after(() => resume.resolve());
    const origImages = f.engine.summaryImages.bind(f.engine);
    f.engine.summaryImages = async (...args) => {
        entered.resolve();
        await resume.promise;
        return origImages(...args);
    };
    const pending = f.engine.compactRegion(start.seq, start.seq, f.agent, signal());
    try {
        await entered.promise;
        profile.policy.summary.reasoning = "omit-from-summary";
        profile.policy.reminders.enabled = false;
        const second = f.sessions.create();
        second.append("request/header", {
            header: { config: { provider: "test", model: "fixture", maxTokens: 1024 } },
            reason: "initial",
        });
        await f.engine.compactIfNeeded({ ...f.agent, session: second }, "pressure", signal());
        const statusResult = await f.execute({
            name: "context_status",
            arguments: {},
            callId: "status-during-compaction",
            agent: f.agent,
            signal: signal(),
        });
        assert.equal(statusResult.isError, false);
        const payload = JSON.parse(statusResult.content[0].text);
        assert.equal(payload.summaryPolicy.reasoning, "preserve");
        assert.equal(payload.reminders.policy.enabled, true);
    } finally {
        resume.resolve();
    }
    await pending;
});

test("empty developer/message records price at zero tokens and failed attempts do not finalize compaction effect", async (t) => {
    const f = await fixture({ summary: "Compact summary." });
    t.after(f.close);
    f.session.append("turn/start", { turn: 1 });
    f.appendUser("Historical work. ".repeat(200));
    f.appendUser("Current task.");
    const emptyDev = f.session.append(
        "developer/message",
        {
            turn: 1,
            step: 1,
            message: createDeveloperMessage({
                content: [],
                source: { kind: "fold-context-release-cleanup" },
            }),
        },
        { surfaceOp: "append" },
    );
    const pressureNode = f.engine.measurement(f.session).nodes.find((n) => n.seq === emptyDev.seq);
    assert.equal(pressureNode.tokens, 0);

    await f.engine.compactRegion(
        f.session.surface.nodes[0],
        f.session.surface.nodes[0],
        f.agent,
        signal(),
    );
    assert.equal(f.engine.pressureStatus(f.session).effect.status, "awaiting_usage");
    // A failed assistant/attempt with partial usage must NOT prematurely resolve compaction effect.
    f.session.append("step/start", { turn: 1, step: 2 });
    f.session.append("assistant/attempt", {
        turn: 1,
        step: 2,
        stream: [
            {
                type: "chunk",
                time: 2,
                chunk: { type: "usage", usage: { inputTokens: 99999, outputTokens: 0 } },
            },
            { type: "chunk", time: 2, chunk: { type: "finish", reason: "error" } },
        ],
    });
    f.session.append("step/end", { turn: 1, step: 2 });
    assert.equal(f.engine.pressureStatus(f.session).effect.status, "awaiting_usage");
});

test("session execution summary call cost accounts for cache read plus uncached framing and output", () => {
    const base = {
        trigger: "model_request",
        totalTokens: 50000,
        targetTokens: 100000,
        safetyTokens: 140000,
        selectedTokens: 25000,
        summarySourceTokens: 25000,
        prefixTokens: 5000,
        filterInputTokens: 52000,
        markedIds: [],
        growthTokens: 2000,
    };
    const independent = planScheduledCompaction(
        { ...base, summaryExecution: "independent" },
        { cacheReadRatio: 0.1 },
    );
    const session = planScheduledCompaction(
        { ...base, summaryExecution: "session", summaryFramingTokens: 600 },
        { cacheReadRatio: 0.1 },
    );
    assert.ok(session.summaryCallCost > 0);
    assert.ok(
        session.summaryCallCost < independent.summaryCallCost,
        "session execution reuses warm KV cache so its call cost is lower than uncached independent call",
    );
});
