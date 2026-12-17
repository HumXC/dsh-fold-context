import test from "node:test";
import assert from "node:assert/strict";
import { planReleaseBatch } from "../lib/domain/scheduler.js";
import { estimateInlineReleases } from "../lib/integration/inline-release.js";
import { withSessionCut } from "../lib/integration/session-cut.js";
import { fixture } from "./fixture.mjs";

const candidate = (patch = {}) => ({
    revision: 42,
    totalTokens: 100000,
    targetTokens: 170000,
    safetyTokens: 220000,
    activeCompaction: false,
    candidates: [{ seq: 10, savingTokens: 3000, suffixTokens: 50000 }],
    ...patch,
});

test("older expensive releases defer for cost; recent releases settle promptly", () => {
    assert.equal(planReleaseBatch(candidate(), { attentionBalance: 0 }).reason, "cache_cost");
    const mixed = planReleaseBatch(
        candidate({
            candidates: [
                { seq: 10, savingTokens: 3000, suffixTokens: 50000 },
                { seq: 20, savingTokens: 2000, suffixTokens: 100 },
            ],
        }),
        { attentionBalance: 0 },
    );
    assert.equal(mixed.decision, "execute");
    assert.deepEqual(mixed.selectedSeqs, [20]);
    assert.deepEqual(mixed.deferredSeqs, [10]);
    assert.equal(mixed.savingTokens, 2000);
    assert.equal(mixed.lostCacheHitTokens, 100);
});

test("safety opportunities release positive candidates while active compaction protects them", () => {
    for (const [opportunity, expectedReason] of [
        ["pressure", "safety_pressure"],
        ["overflow", "safety_overflow"],
    ]) {
        const plan = planReleaseBatch(candidate({ opportunity }));
        assert.equal(plan.decision, "execute");
        assert.equal(plan.reason, expectedReason);
        assert.deepEqual(plan.selectedSeqs, [10]);
        assert.equal(
            planReleaseBatch(candidate({ opportunity, activeCompaction: true })).decision,
            "wait",
        );
    }
    assert.equal(planReleaseBatch(candidate({ candidates: [] })).reason, "no_releases");
});

test("zero saving is never committed, even during pressure", () => {
    const plan = planReleaseBatch(
        candidate({
            opportunity: "pressure",
            candidates: [{ seq: 1, savingTokens: 0, suffixTokens: 0 }],
        }),
    );
    assert.equal(plan.decision, "wait");
    assert.equal(plan.reason, "no_net_saving");
});

test("mixed batches defer nonpositive replacements even when release is otherwise allowed", () => {
    const candidates = [
        { seq: 2, savingTokens: 0, suffixTokens: 0 },
        { seq: 1, savingTokens: 20, suffixTokens: 1 },
    ];
    for (const opportunity of [undefined, "pressure", "overflow"]) {
        const plan = planReleaseBatch(candidate({ candidates, opportunity }));
        assert.equal(plan.decision, "execute");
        assert.deepEqual(plan.selectedSeqs, [1]);
        assert.deepEqual(plan.deferredSeqs, [2]);
        assert.equal(plan.pendingReasons[2], "no_net_saving");
    }
});

test("real short tool results do not piggyback negative savings onto a profitable release", async () => {
    const f = await fixture();
    try {
        const profitable = f.toolRound("read", "x".repeat(80));
        const growing = f.toolRound("read", "ok");
        const profitableId = f.idFor(profitable);
        const growingId = f.idFor(growing);
        await f.invoke("context_release", {
            ids: [profitableId, growingId],
            reason: "Consumed evidence",
        });
        const { estimate, plan } = await withSessionCut(f.ctx, f.session, (cut) => ({
            estimate: estimateInlineReleases(f.ctx, f.session, f.engine.state(f.session), cut),
            plan: f.engine.releasePlan(f.session, cut, "pressure"),
        }));
        const positive = estimate.replacements.filter(
            (item) => item.beforeTokens > item.afterTokens,
        );
        assert.equal(positive.length, 1);
        assert.deepEqual(
            plan.selectedSeqs,
            positive.map((item) => item.seq),
        );
        assert.equal(plan.deferredSeqs.length, 1);
        assert.equal(
            await f.engine.releaseBatch(f.agent, new AbortController().signal, "pressure"),
            1,
        );
        const entries = f.engine.state(f.session).entries;
        assert.equal(entries.find((entry) => entry.id === profitableId)?.status, "released");
        assert.equal(entries.find((entry) => entry.id === growingId)?.status, "queued");
    } finally {
        await f.close();
    }
});

test("fresh and rebuildPaid candidates incur zero cache rebuild cost", () => {
    const freshPlan = planReleaseBatch(
        candidate({
            candidates: [{ seq: 10, savingTokens: 2000, suffixTokens: 90000, fresh: true }],
        }),
        { attentionBalance: 0 },
    );
    assert.equal(freshPlan.decision, "execute");
    assert.equal(freshPlan.lostCacheHitTokens, 0);

    const paidPlan = planReleaseBatch(
        candidate({
            candidates: [{ seq: 10, savingTokens: 2000, suffixTokens: 90000, rebuildPaid: true }],
        }),
        { attentionBalance: 0 },
    );
    assert.equal(paidPlan.decision, "execute");
    assert.equal(paidPlan.lostCacheHitTokens, 0);
});

test("higher attentionBalance monotonically expands or preserves selected suffix size", () => {
    const input = candidate({
        totalTokens: 105000,
        safetyTokens: 226800,
        growthTokens: 2000,
        candidates: [
            { seq: 10, savingTokens: 4000, suffixTokens: 60000 },
            { seq: 20, savingTokens: 6000, suffixTokens: 20000 },
            { seq: 30, savingTokens: 5000, suffixTokens: 5000 },
        ],
    });
    let prevCount = 0;
    for (const attentionBalance of [0, 25, 50, 75, 100]) {
        const plan = planReleaseBatch(input, { cacheReadRatio: 0.1, attentionBalance });
        assert.ok(plan.selectedSeqs.length >= prevCount, `at attentionBalance=${attentionBalance}`);
        prevCount = plan.selectedSeqs.length;
    }
    assert.equal(prevCount, 3);
});
