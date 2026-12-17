import assert from "node:assert/strict";
import test from "node:test";
import { analyzeSessionSavings } from "../lib/domain/session-savings.js";

function stepEvent(
    seq,
    turn,
    step,
    { inputTokens, cacheReadTokens = 0, outputTokens = 200, text = "" },
) {
    return {
        seq,
        type: "assistant/message",
        data: {
            turn,
            step,
            usage: { inputTokens, cacheReadTokens, outputTokens },
            message: {
                role: "assistant",
                content: text ? [{ type: "text", text }] : [],
            },
        },
    };
}

test("idle session with no compactions or releases reports idle and cache hit rate", () => {
    const events = [
        stepEvent(1, 1, 1, { inputTokens: 10000, cacheReadTokens: 0, outputTokens: 300 }),
        stepEvent(2, 1, 2, { inputTokens: 1000, cacheReadTokens: 10000, outputTokens: 200 }),
    ];
    const res = analyzeSessionSavings(events, { cacheReadRatio: 0.1 });
    assert.equal(res.status, "idle");
    assert.equal(res.stepCount, 2);
    assert.equal(res.netEquivTokens, 0);
    assert.equal(res.compaction.count, 0);
    assert.equal(res.release.batchCount, 0);
    assert.ok(res.cache.latestHitRate > 0.9);
    assert.ok(res.cache.sessionHitRate > 0.45);
});

test("compaction with no subsequent step reports pending", () => {
    const events = [
        stepEvent(1, 1, 1, { inputTokens: 150000, cacheReadTokens: 0 }),
        {
            seq: 2,
            type: "compaction/summary",
            data: { summary: [{ type: "text", text: "short summary" }] },
        },
    ];
    const res = analyzeSessionSavings(events, { cacheReadRatio: 0.1 });
    assert.equal(res.status, "pending");
    assert.equal(res.compaction.count, 1);
    assert.equal(res.compaction.pendingCount, 1);
});

test("profitable compaction over 30 steps yields net positive savings", () => {
    const events = [
        stepEvent(1, 1, 1, { inputTokens: 2000, cacheReadTokens: 198000 }),
        {
            seq: 2,
            type: "compaction/summary",
            data: { summary: [{ type: "text", text: "a".repeat(3500) }] },
        },
        // Cold rebuild step after compaction: context dropped from 200k to 40k
        stepEvent(3, 1, 2, { inputTokens: 38000, cacheReadTokens: 2000 }),
    ];
    for (let i = 0; i < 29; i++) {
        events.push(
            stepEvent(4 + i, 1, 3 + i, { inputTokens: 1000, cacheReadTokens: 40000 + i * 500 }),
        );
    }
    const res = analyzeSessionSavings(events, { cacheReadRatio: 0.1 });
    assert.equal(res.status, "saved");
    assert.equal(res.compaction.count, 1);
    assert.equal(res.compaction.totalContextDrop, 160000);
    assert.equal(res.compaction.stepsBenefited, 30);
    // Gross = 160k * 30 * 0.1 = 480k; summary ≈ 161k + 4k = 165k; cold rebuild = 38k * 0.9 = 34.2k; net ≈ +280.8k
    assert.ok(res.compaction.netEquivTokens > 250000);
    assert.ok(res.savingsPercent > 0);
});

test("short-horizon compaction with only 2 post steps reports net extra cost", () => {
    const events = [
        stepEvent(1, 1, 1, { inputTokens: 2000, cacheReadTokens: 198000 }),
        {
            seq: 2,
            type: "compaction/summary",
            data: { summary: [{ type: "text", text: "a".repeat(3500) }] },
        },
        stepEvent(3, 1, 2, { inputTokens: 38000, cacheReadTokens: 2000 }),
        stepEvent(4, 1, 3, { inputTokens: 1000, cacheReadTokens: 40000 }),
    ];
    const res = analyzeSessionSavings(events, { cacheReadRatio: 0.1 });
    assert.equal(res.status, "cost");
    assert.ok(res.netEquivTokens < 0);
    assert.ok(res.savingsPercent < 0);
});

test("inline context_release detects pure release step and caps benefit at next compaction", () => {
    const events = [
        stepEvent(1, 1, 1, { inputTokens: 1000, cacheReadTokens: 50000 }),
        // Pure release step (turn 1, step 2)
        stepEvent(2, 1, 2, { inputTokens: 1000, cacheReadTokens: 51000, outputTokens: 100 }),
        {
            seq: 3,
            type: "tool/call",
            data: { turn: 1, step: 2, callId: "c1", name: "context_release" },
        },
        {
            seq: 4,
            type: "compaction/prune",
            data: {
                shadowedTokenCount: 10015,
                foldContextReleaseTarget: { version: 8, sourceSeq: 1, ids: ["t1"], blocks: [] },
            },
        },
        // 10 post steps before a compaction
        ...Array.from({ length: 10 }, (_, i) =>
            stepEvent(5 + i, 1, 3 + i, {
                inputTokens: i === 0 ? 5000 : 1000,
                cacheReadTokens: 41000,
            }),
        ),
        { seq: 20, type: "compaction/summary", data: { summary: [{ type: "text", text: "sum" }] } },
        stepEvent(21, 1, 13, { inputTokens: 10000, cacheReadTokens: 2000 }),
    ];
    const res = analyzeSessionSavings(events, { cacheReadRatio: 0.1 });
    assert.equal(res.release.batchCount, 1);
    assert.equal(res.release.itemCount, 1);
    assert.equal(res.release.pureReleaseSteps, 1);
    assert.equal(res.release.tokensReleased, 10000);
    assert.equal(res.release.stepsBenefited, 10);
    assert.equal(res.release.rawInputSaved, 100000);
    assert.equal(res.release.grossEquivSaved, 10000);
    assert.ok(res.release.pureStepCostEquiv > 0);
    assert.ok(res.release.cachePenaltyEquiv > 0);
});

test("session-execution compaction uses preStep cost without double counting actualEquivTokens", () => {
    const stamp = JSON.stringify({
        reasoning: "preserve",
        images: "native",
        execution: "session",
        compactionId: "cmp-1",
        checkpointId: "chk-1",
    });
    const events = [
        // The session-agent summary step itself (cached prefix hit!)
        stepEvent(1, 1, 1, { inputTokens: 1000, cacheReadTokens: 199000, outputTokens: 1000 }),
        {
            seq: 2,
            type: "compaction/summary",
            data: {
                compactionId: "cmp-1",
                summary: [
                    { type: "text", text: `[fold-context-projection:3 ${stamp}]` },
                    { type: "text", text: "a".repeat(3500) },
                ],
            },
        },
        stepEvent(3, 1, 2, { inputTokens: 38000, cacheReadTokens: 2000 }),
        ...Array.from({ length: 10 }, (_, i) =>
            stepEvent(4 + i, 1, 3 + i, { inputTokens: 1000, cacheReadTokens: 40000 }),
        ),
    ];
    const res = analyzeSessionSavings(events, { cacheReadRatio: 0.1 });
    // preStep equivCost = 1000 + 199000*0.1 + 1000*4 = 24900 (NOT 165k uncached!)
    assert.equal(res.compaction.summaryCostEquiv, 24900);
    assert.equal(res.status, "saved");
    // actualEquivTokens should equal sum of steps without adding summaryCostEquiv twice.
    const stepSum = 24900 + (38000 + 2000 * 0.1 + 200 * 4) + 10 * (1000 + 40000 * 0.1 + 200 * 4);
    assert.equal(res.actualEquivTokens, Math.round(stepSum));
});

test("mixed direct context_release and pure run_code context_release in same step stays pureReleaseStep", () => {
    const events = [
        stepEvent(1, 1, 1, { inputTokens: 1000, cacheReadTokens: 50000, outputTokens: 100 }),
        {
            seq: 2,
            type: "tool/call",
            data: { turn: 1, step: 1, callId: "direct-rel", name: "context_release" },
        },
        {
            seq: 3,
            type: "tool/call",
            data: { turn: 1, step: 1, callId: "ptc-root", name: "run_code" },
        },
        {
            seq: 4,
            type: "tool/ptc-dispatch",
            data: { rootCallId: "ptc-root", name: "context_release" },
        },
        {
            seq: 5,
            type: "compaction/prune",
            data: {
                shadowedTokenCount: 10015,
                foldContextReleaseTarget: { version: 8, sourceSeq: 1, ids: ["t1"], blocks: [] },
            },
        },
        stepEvent(6, 1, 2, { inputTokens: 2000, cacheReadTokens: 40000 }),
    ];
    const res = analyzeSessionSavings(events, { cacheReadRatio: 0.1 });
    assert.equal(res.release.pureReleaseSteps, 1);
});

test("extreme extra cost retains negative savingsPercent instead of reporting 0%", () => {
    const events = [
        stepEvent(1, 1, 1, { inputTokens: 1000, cacheReadTokens: 199000, outputTokens: 100 }),
        {
            seq: 2,
            type: "compaction/summary",
            data: { summary: [{ type: "text", text: "a".repeat(3500) }] },
        },
        stepEvent(3, 1, 2, { inputTokens: 100000, cacheReadTokens: 0, outputTokens: 100 }),
    ];
    const res = analyzeSessionSavings(events, { cacheReadRatio: 0.1 });
    assert.equal(res.status, "cost");
    assert.ok(
        res.savingsPercent < 0,
        `expected negative savingsPercent, got ${res.savingsPercent}`,
    );
});

test("standalone compaction uses recorded usage and cross-model inputPricePer1M exchange rate", () => {
    const events = [
        {
            seq: 1,
            type: "request/header",
            data: { header: { config: { provider: "anthropic", model: "claude-opus" } } },
        },
        stepEvent(2, 1, 1, { inputTokens: 2000, cacheReadTokens: 198000, outputTokens: 200 }),
        {
            seq: 3,
            type: "compaction/summary",
            data: {
                provider: "google",
                model: "gemini-flash",
                usage: { inputTokens: 100000, outputTokens: 1000 },
                summary: [{ type: "text", text: "a".repeat(3500) }],
            },
        },
        stepEvent(4, 1, 2, { inputTokens: 22000, cacheReadTokens: 2000, outputTokens: 200 }),
        ...Array.from({ length: 10 }, (_, i) =>
            stepEvent(5 + i, 1, 3 + i, {
                inputTokens: 1000,
                cacheReadTokens: 24000,
                outputTokens: 200,
            }),
        ),
    ];
    const res = analyzeSessionSavings(events, {
        resolveRoutePricing: (route) => {
            if (route?.model === "gemini-flash") {
                return {
                    cacheReadRatio: 0.1,
                    cacheWriteRatio: 1,
                    outputPriceRatio: 4,
                    inputPricePer1M: 0.3,
                };
            }
            return {
                cacheReadRatio: 0.1,
                cacheWriteRatio: 1.25,
                outputPriceRatio: 5,
                inputPricePer1M: 15,
            };
        },
    });
    // Flash summary raw equiv = 100k + 1k*4 = 104k at $0.3/1M => converted to Opus ($15/1M): 104k * (0.3/15) = 2080
    assert.equal(res.compaction.summaryCostEquiv, 2080);
    assert.ok(res.currency !== null);
    assert.equal(res.currency.inputPricePer1M, 15);
    assert.ok(res.currency.actualUsd > 0);
    assert.ok(res.currency.netSavedUsd > 0);
});

test("idle cache TTL expiry after compaction is excluded from cold rebuild penalty", () => {
    const t0 = 1_700_000_000_000;
    const events = [
        {
            ...stepEvent(1, 1, 1, { inputTokens: 2000, cacheReadTokens: 198000 }),
            time: t0,
        },
        {
            seq: 2,
            time: t0 + 5_000,
            type: "compaction/summary",
            data: {
                usage: { inputTokens: 50000, outputTokens: 1000 },
                summary: [{ type: "text", text: "summary" }],
            },
        },
        // 10 minutes later: cache naturally expired while user was away
        {
            ...stepEvent(3, 2, 1, { inputTokens: 40000, cacheReadTokens: 0 }),
            time: t0 + 10 * 60 * 1000,
        },
    ];
    const res = analyzeSessionSavings(events, { cacheReadRatio: 0.1, idleTtlMs: 5 * 60 * 1000 });
    assert.equal(res.idleTtlExpiries, 1);
    assert.equal(res.compaction.coldRebuildCostEquiv, 0);
});

test("plugin overhead counts prompt, tool schemas, inline tags, reminders, and mixed control/recovery without double counting pure release steps", () => {
    const events = [
        {
            seq: 1,
            type: "system/message",
            data: {
                message: {
                    role: "system",
                    content: [
                        {
                            type: "text",
                            text: 'Keep long sessions focused with context_release and <ctx-ref id="t1"/> tags.',
                        },
                    ],
                },
            },
        },
        {
            seq: 2,
            type: "request/header",
            data: {
                header: {
                    config: { provider: "deepseek", model: "chat" },
                    tools: [
                        { name: "read", description: "Read a file" },
                        { name: "context_release", description: "x".repeat(700) },
                        { name: "context_expand", description: "y".repeat(700) },
                    ],
                },
            },
        },
        {
            seq: 3,
            type: "user/message",
            data: {
                message: {
                    role: "user",
                    content: [
                        { type: "text", text: "Hello" },
                        { type: "image", mimeType: "image/png" },
                    ],
                },
            },
        },
        {
            seq: 4,
            type: "user/message",
            data: {
                message: {
                    role: "user",
                    source: { kind: "fold-context-allocation" },
                    content: [
                        {
                            type: "text",
                            text: "<system-reminder>\ntry_release: t1\n</system-reminder>",
                        },
                    ],
                },
            },
        },
        stepEvent(5, 1, 1, {
            inputTokens: 2000,
            cacheReadTokens: 0,
            outputTokens: 200,
            text: "Working",
        }),
        {
            seq: 6,
            type: "tool/call",
            data: { turn: 1, step: 1, callId: "rec-1", name: "context_expand", args: { id: "t1" } },
        },
        {
            seq: 7,
            type: "tool/result",
            data: {
                callId: "rec-1",
                name: "context_expand",
                content: [{ type: "text", text: "z".repeat(700) }],
            },
        },
        // Step 2: pure release step (already fully accounted in release.pureStepCostEquiv)
        stepEvent(8, 1, 2, { inputTokens: 500, cacheReadTokens: 2500, outputTokens: 80 }),
        {
            seq: 9,
            type: "tool/call",
            data: {
                turn: 1,
                step: 2,
                callId: "rel-pure",
                name: "context_release",
                args: { ids: ["t1"], reason: "done" },
            },
        },
        stepEvent(10, 1, 3, {
            inputTokens: 300,
            cacheReadTokens: 2700,
            outputTokens: 100,
            text: "Done",
        }),
    ];
    const res = analyzeSessionSavings(events, { cacheReadRatio: 0.1, outputPriceRatio: 4 });
    assert.ok(res.overhead.promptAndToolsTokens > 400);
    assert.ok(res.overhead.promptAndToolsEquiv > 0);
    assert.equal(res.overhead.inlineTagsCount, 2); // 1 user msg + 1 image attachment
    assert.ok(res.overhead.inlineTagsEquiv > 0);
    assert.equal(res.overhead.reminderCount, 1);
    assert.ok(res.overhead.remindersEquiv > 0);
    assert.equal(res.overhead.recoveryCalls, 1);
    assert.equal(res.overhead.controlCalls, 0); // pure release step excluded from controlCalls
    assert.ok(res.overhead.controlAndRecoveryEquiv > 0);
    assert.equal(
        res.overhead.totalEquivTokens,
        Math.round(
            res.overhead.promptAndToolsEquiv +
                res.overhead.inlineTagsEquiv +
                res.overhead.remindersEquiv +
                res.overhead.controlAndRecoveryEquiv,
        ),
    );
    // Idle session still reflects negative plugin overhead in netEquivTokens
    assert.equal(res.status, "idle");
    assert.equal(res.netEquivTokens, -res.overhead.totalEquivTokens);
});
