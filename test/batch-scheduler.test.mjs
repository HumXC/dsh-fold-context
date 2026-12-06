import test from "node:test";
import assert from "node:assert/strict";
import { planReleaseBatch } from "../lib/domain/scheduler.js";
import { estimateInlineReleases } from "../lib/integration/inline-release.js";
import { withSessionCut } from "../lib/integration/session-cut.js";
import { fixture } from "./fixture.mjs";
import { markAgentLoopRequest } from "@deepseek-ai/dsh-llm";

function observePrimaryRequest(f) {
    // These fixtures synthesize history rather than running AgentLoop. Model the request boundary.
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

const candidate = (patch = {}) => ({
    revision: 42,
    totalTokens: 100000,
    targetTokens: 170000,
    safetyTokens: 220000,
    candidates: [{ seq: 10, savingTokens: 3000, replacementTokens: 10, suffixTokens: 50000 }],
    ...patch,
});
test("older expensive releases defer for cost; recent releases settle promptly", () => {
    assert.equal(planReleaseBatch(candidate()).reason, "cache_cost");
    const mixed = planReleaseBatch(
        candidate({
            candidates: [
                { seq: 10, savingTokens: 3000, replacementTokens: 10, suffixTokens: 50000 },
                { seq: 20, savingTokens: 2000, replacementTokens: 10, suffixTokens: 100 },
            ],
        }),
    );
    assert.equal(mixed.decision, "execute");
    assert.deepEqual(mixed.selectedSeqs, [20]);
    assert.equal(mixed.deferredCount, 1);
    assert.equal(mixed.releaseTokens, 2000);
    assert.equal(mixed.rebuildTokens, 110);
});
test("a batch charges the suffix once and deducts already removed bodies", () => {
    const plan = planReleaseBatch(
        candidate({
            opportunity: "pressure",
            candidates: [
                { seq: 10, savingTokens: 3000, replacementTokens: 10, suffixTokens: 3000 },
                { seq: 20, savingTokens: 2000, replacementTokens: 10, suffixTokens: 100 },
            ],
        }),
    );
    assert.equal(plan.releaseTokens, 5000);
    assert.equal(plan.rebuildTokens, 1010);
    assert.deepEqual(plan.selectedSeqs, [20, 10]);
});
test("independent opportunities release older evidence but active transactions protect it", () => {
    for (const opportunity of ["pressure", "overflow"]) {
        const plan = planReleaseBatch(candidate({ opportunity }));
        assert.equal(plan.decision, "execute");
        assert.equal(plan.reason, "opportunity_" + opportunity);
        assert.equal(
            planReleaseBatch(candidate({ opportunity, activeCompaction: true })).decision,
            "wait",
        );
    }
    assert.equal(planReleaseBatch(candidate({ candidates: [] })).reason, "no_releases");
});
test("zero saving is never committed, even during pressure", () => {
    assert.equal(
        planReleaseBatch(
            candidate({
                opportunity: "pressure",
                candidates: [{ seq: 1, savingTokens: 0, replacementTokens: 10, suffixTokens: 0 }],
            }),
        ).decision,
        "wait",
    );
});
test("mixed batches defer nonpositive replacements even when release is otherwise allowed", () => {
    const candidates = [
        { seq: 2, savingTokens: 0, replacementTokens: 100, suffixTokens: 0 },
        { seq: 1, savingTokens: 20, replacementTokens: 10, suffixTokens: 1 },
    ];
    for (const opportunity of [undefined, "summary", "rebuild", "pressure", "overflow"]) {
        const plan = planReleaseBatch(candidate({ candidates, opportunity }));
        assert.equal(plan.decision, "execute");
        assert.deepEqual(plan.selectedSeqs, [1]);
        assert.equal(plan.releaseCount, 1);
        assert.equal(plan.deferredCount, 1);
        assert.equal(plan.deferredTokens, 0);
        assert.equal(plan.releaseTokens, 20);
        // The skipped newest body stays at its original one token, not its 100-token replacement.
        assert.equal(plan.rebuildTokens, 11);
    }
});
test("skipped replacements stay in suffix costs between profitable batch members", () => {
    const plan = planReleaseBatch(
        candidate({
            opportunity: "pressure",
            candidates: [
                { seq: 10, savingTokens: 90, replacementTokens: 10, suffixTokens: 47 },
                { seq: 20, savingTokens: 0, replacementTokens: 11, suffixTokens: 36 },
                { seq: 30, savingTokens: 30, replacementTokens: 1, suffixTokens: 5 },
                { seq: 40, savingTokens: 0, replacementTokens: 15, suffixTokens: 0 },
            ],
        }),
    );
    assert.deepEqual(plan.selectedSeqs, [30, 10]);
    assert.equal(plan.releaseTokens, 120);
    assert.equal(plan.deferredCount, 2);
    assert.equal(plan.deferredTokens, 0);
    // New selected bodies (10 + 1), unchanged middle body (11), unchanged newest body (5).
    assert.equal(plan.rebuildTokens, 27);
    assert.equal(plan.rebuildCost, 27 * 0.9);
});
test("an unchanged zero-saving suffix can still make a positive replacement uneconomical", () => {
    const plan = planReleaseBatch(
        candidate({
            candidates: [
                { seq: 2, savingTokens: 0, replacementTokens: 100, suffixTokens: 0 },
                { seq: 1, savingTokens: 10, replacementTokens: 10, suffixTokens: 5000 },
            ],
        }),
    );
    assert.equal(plan.decision, "wait");
    assert.deepEqual(plan.selectedSeqs, []);
    assert.equal(plan.deferredCount, 2);
    assert.equal(plan.deferredTokens, 10);
});
test("real short tool results do not piggyback negative savings onto a profitable release", async () => {
    const f = await fixture();
    try {
        const profitable = f.toolRound("read", "x".repeat(16));
        const growing = f.toolRound("read", "ok");
        const profitableId = f.idFor(profitable);
        const growingId = f.idFor(growing);
        await f.invoke("context_release", {
            ids: [Number(profitableId), Number(growingId)],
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
        assert.ok(estimate.beforeTokens < estimate.afterTokens, "replacing both would grow input");
        assert.deepEqual(
            plan.selectedSeqs,
            positive.map((item) => item.seq),
        );
        assert.equal(plan.releaseTokens, positive[0].beforeTokens - positive[0].afterTokens);
        assert.equal(plan.deferredCount, 1);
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
test("preference monotonically expands the eligible suffix batch", () => {
    const input = candidate({
        candidates: [
            { seq: 10, savingTokens: 100, replacementTokens: 10, suffixTokens: 1090 },
            { seq: 20, savingTokens: 100, replacementTokens: 10, suffixTokens: 190 },
        ],
    });
    // Newest alone: marginal cost = 0.5/tok (p >= 1/3 -> 34).
    // Adding older: marginal extra rebuild = 400, marginal saving = 50, D = 100 -> marginal cost = 3.5/tok (p >= 7/9 -> 78).
    for (let releasePreference = 0; releasePreference <= 100; releasePreference++) {
        const plan = planReleaseBatch(input, { cacheReadRatio: 0.5, releasePreference });
        const expected = releasePreference < 34 ? [] : releasePreference < 78 ? [20] : [20, 10];
        assert.deepEqual(plan.selectedSeqs, expected, `preference ${releasePreference}`);
        assert.equal(plan.deferredCount, 2 - expected.length);
        assert.deepEqual(plan.evaluated.inputCost, {
            netInputTokensRemoved: 200,
            lostCacheHitTokens: 1200,
            firstRequestSaving: -400,
            warmRequestSaving: 100,
        });
    }
});

test("a profitable recent candidate never cross-subsidizes a value-destroying older cache break", () => {
    const input = candidate({
        candidates: [
            {
                seq: 10,
                savingTokens: 10,
                replacementTokens: 10,
                suffixTokens: 10980,
                cacheableOriginalTokens: 20,
                cacheSuffixTokens: 10980,
            },
            {
                seq: 20,
                savingTokens: 10000,
                replacementTokens: 10,
                suffixTokens: 0,
                fresh: true,
            },
        ],
    });
    const plan = planReleaseBatch(input, { cacheReadRatio: 0.1, releasePreference: 0 });
    assert.equal(plan.decision, "execute");
    assert.deepEqual(plan.selectedSeqs, [20]);
    assert.equal(plan.releaseTokens, 10000);
    assert.equal(plan.rebuildTokens, 0);
    assert.equal(plan.pendingReasons[20], "scheduled_at_boundary");
    assert.equal(plan.pendingReasons[10], "cache_cost");
});

test("default preference includes break-even, with urgency discounting only rebuild cost", () => {
    for (const [totalTokens, suffixTokens] of [
        [100000, 90],
        [195000, 190],
    ]) {
        const input = candidate({
            totalTokens,
            candidates: [{ seq: 10, savingTokens: 100, replacementTokens: 10, suffixTokens }],
        });
        const plan = planReleaseBatch(input, { cacheReadRatio: 0 });
        assert.equal(plan.releasePreference, 50);
        assert.equal(plan.evaluated.weightedRebuildCost, 50);
        assert.equal(plan.evaluated.weightedSavingValue, 50);
        assert.equal(plan.reason, "preference_release");
        assert.equal(
            planReleaseBatch(input, { cacheReadRatio: 0, releasePreference: 49 }).decision,
            "wait",
        );
    }
});
test("cost and window pressure can release an older candidate without an artificial wait counter", () => {
    assert.equal(planReleaseBatch(candidate(), { cacheReadRatio: 1 }).decision, "execute");
    assert.equal(planReleaseBatch(candidate({ totalTokens: 220000 })).decision, "execute");
});
test("invalid identities, estimates and obsolete policy are rejected", () => {
    for (const patch of [
        { revision: -1 },
        { totalTokens: Infinity },
        { candidates: [{ seq: -1, savingTokens: 1, replacementTokens: 1, suffixTokens: 1 }] },
        {
            candidates: [
                { seq: 1, savingTokens: 1, replacementTokens: 1, suffixTokens: 1 },
                { seq: 1, savingTokens: 1, replacementTokens: 1, suffixTokens: 1 },
            ],
        },
    ])
        assert.throws(() => planReleaseBatch(candidate(patch)));
    for (const policy of [
        { releaseMaxWaitSteps: 16 },
        { cacheTtlMs: 0 },
        { immediateReleaseSuffixTokens: 0 },
    ])
        assert.throws(() => planReleaseBatch(candidate(), policy));
    for (const releasePreference of [-1, 0.5, 101, NaN, Infinity, "50"])
        assert.throws(() => planReleaseBatch(candidate(), { releasePreference }));
});
test("a paid rebuild never blocks a candidate outside the invalidated suffix", () => {
    const plan = planReleaseBatch(
        candidate({
            candidates: [
                {
                    seq: 20,
                    savingTokens: 1000,
                    replacementTokens: 10,
                    suffixTokens: 40000,
                    rebuildPaid: true,
                },
                { seq: 10, savingTokens: 1000, replacementTokens: 10, suffixTokens: 40000 },
            ],
        }),
    );
    assert.equal(plan.decision, "execute");
    assert.deepEqual(plan.selectedSeqs, [20]);
    assert.equal(plan.rebuildTokens, 0);
    assert.equal(plan.rebuildCost, 0);
    assert.equal(plan.pendingReasons[10], "cache_cost");
    assert.equal(plan.pendingReasons[20], "scheduled_at_boundary");
});
test("a paid rebuild cannot bypass a summary transaction or create saving", () => {
    const paid = {
        seq: 5,
        savingTokens: 100,
        replacementTokens: 10,
        suffixTokens: 1000,
        rebuildPaid: true,
    };
    const policy = { releasePreference: 100 };
    const busy = planReleaseBatch(
        candidate({ activeCompaction: true, candidates: [paid], opportunity: "overflow" }),
        policy,
    );
    assert.equal(busy.decision, "wait");
    assert.equal(busy.pendingReasons[5], "summary_in_progress");
    assert.deepEqual(busy.selectedSeqs, []);
    const free = planReleaseBatch(
        candidate({ candidates: [{ ...paid, savingTokens: 0 }] }),
        policy,
    );
    assert.equal(free.reason, "no_net_saving");
    assert.equal(free.decision, "wait");
});
test("rebuild evidence credits only the candidates inside the invalidated suffix", async () => {
    const f = await fixture();
    try {
        f.appendUser("Keep the task objective.");
        const older = f.toolRound("read_older", "older evidence ".repeat(600));
        const newer = f.toolRound("read_newer", "newer evidence ".repeat(600));
        f.toolRound("read_trailing", "trailing retained evidence ".repeat(4000));
        observePrimaryRequest(f);
        const olderId = Number(f.idFor(older));
        const newerId = Number(f.idFor(newer));
        await f.invoke("context_release", { ids: [olderId, newerId], reason: "Consumed evidence" });
        const { plain, mixed, whole } = await withSessionCut(f.ctx, f.session, (cut) => ({
            plain: f.engine.releasePlan(f.session, cut),
            mixed: f.engine.releasePlan(
                f.session,
                cut,
                undefined,
                cut.surface[cut.surface.indexOf(older.seq) + 1],
            ),
            whole: f.engine.releasePlan(f.session, cut, undefined, Number(older.seq)),
        }));
        assert.equal(plain.decision, "wait");
        assert.deepEqual(mixed.selectedSeqs, [Number(newer.seq), Number(older.seq)]);
        assert.equal(mixed.rebuildTokens, 11);
        assert.equal(mixed.pendingReasons[Number(older.seq)], "scheduled_at_boundary");
        assert.deepEqual(whole.selectedSeqs, [Number(newer.seq), Number(older.seq)]);
        assert.equal(whole.rebuildTokens, 0);
    } finally {
        await f.close();
    }
});
