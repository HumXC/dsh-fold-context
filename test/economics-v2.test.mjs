import test from "node:test";
import assert from "node:assert/strict";
import {
    attentionLambda,
    evaluateReleaseNetUtility,
    planCompactionCycle,
    selectOptimalReleaseSuffix,
    shouldAllowModelCompact,
} from "../lib/domain/economics.js";
import { planReleaseBatch, planScheduledCompaction } from "../lib/domain/scheduler.js";
import { initialReminderState, planReleaseReminder } from "../lib/domain/reminder.js";
import { releaseReminderNoticeText } from "../lib/domain/allocation-notice.js";
import {
    normalizeModelProfiles,
    normalizeProfileSettings,
} from "../lib/domain/settings-catalog.js";

test("Theorem 2: EOQ optimal compaction cycle is strictly convex and monotonic in attentionBalance", () => {
    const c0 = planCompactionCycle({
        baseTokens: 85000,
        safetyTokens: 226800,
        growthTokens: 2000,
        cacheReadRatio: 0.1,
        attentionBalance: 0,
        summaryExecution: "session",
        rebuildTokens: 44000,
    });
    const c50 = planCompactionCycle({
        baseTokens: 85000,
        safetyTokens: 226800,
        growthTokens: 2000,
        cacheReadRatio: 0.1,
        attentionBalance: 50,
        summaryExecution: "session",
        rebuildTokens: 44000,
    });
    const c95 = planCompactionCycle({
        baseTokens: 85000,
        safetyTokens: 226800,
        growthTokens: 2000,
        cacheReadRatio: 0.1,
        attentionBalance: 95,
        summaryExecution: "session",
        rebuildTokens: 44000,
    });
    assert.ok(c0.optimalCapacity > c50.optimalCapacity);
    assert.ok(c50.optimalCapacity > c95.optimalCapacity);
    assert.ok(Math.abs(c0.phiCtx) < 1e-3, `Expected phiCtx ~ 0 at K*, got ${c0.phiCtx}`);
    assert.ok(c0.effectiveCap > c50.effectiveCap && c50.effectiveCap > c95.effectiveCap);
});

test("Theorem 3: closed-form release net utility matches exact discrete trajectory to 1e-6", () => {
    const L0 = 85000;
    const g = 2000;
    const r = 0.1;
    const gamma = 0.1;
    const prep = 600;
    const output = 2000;
    const rebuild = 44000;
    const lam = attentionLambda(50);
    const rCtx = r + 0.2 * lam;
    const rRel = r + lam;
    const Fc = gamma * L0 + prep + 4 * output + (1 - r) * rebuild;
    const Kstar = Math.sqrt((2 * g * Fc) / rCtx);
    const N = Math.round(Kstar / g);
    const Kd = N * g;
    const Lcap = L0 + Kd;

    const cycle = planCompactionCycle({
        baseTokens: L0,
        safetyTokens: 226800,
        growthTokens: g,
        cacheReadRatio: r,
        attentionBalance: 50,
        summaryExecution: "session",
        summaryFramingTokens: prep,
        expectedOutputTokens: output,
        rebuildTokens: rebuild,
        targetTokensOverride: Lcap,
    });

    let cycleCost = (1 - r) * rebuild + gamma * Lcap + prep + 4 * output;
    for (let k = 0; k < N; k++) cycleCost += rCtx * (L0 + k * g) + (1 - r) * g;
    const Jctx = cycleCost / Kd;

    const H = Math.floor(N / 2);
    const L = Lcap - H * g;
    const Delta = 10000;
    const S = 25000;

    let C0 = gamma * Lcap + prep + 4 * output + (1 - r) * rebuild;
    for (let k = 0; k < H; k++) C0 += rCtx * (L - Delta + k * g) + rRel * Delta + (1 - r) * g;

    const dH = Delta / g;
    let C1 = (1 - r) * S + gamma * Lcap + prep + 4 * output + (1 - r) * rebuild;
    for (let k = 0; k < H + dH; k++) C1 += rCtx * (L - Delta + k * g) + (1 - r) * g;

    const exact = C0 + Delta * Jctx - C1;
    const res = evaluateReleaseNetUtility({
        cycle,
        currentTokens: L,
        savingTokens: Delta,
        lostCacheHitTokens: S,
        attentionBalance: 50,
    });

    assert.ok(
        Math.abs(exact - res.netUtility) < 1e-6,
        `Exact=${exact} vs formula=${res.netUtility}`,
    );
    assert.equal(res.approved, true);
});

test("Theorem 4: O(m) optimal suffix matches brute-force 2^m subset optimum", () => {
    const cycle = planCompactionCycle({
        baseTokens: 85000,
        safetyTokens: 226800,
        growthTokens: 2000,
        cacheReadRatio: 0.1,
        attentionBalance: 25,
        summaryExecution: "session",
        rebuildTokens: 44000,
    });
    const candidates = [
        { seq: 10, savingTokens: 2000, lostCacheHitTokens: 60000 },
        { seq: 20, savingTokens: 3000, lostCacheHitTokens: 45000 },
        { seq: 30, savingTokens: 8000, lostCacheHitTokens: 18000 },
        { seq: 40, savingTokens: 5000, lostCacheHitTokens: 9000 },
        { seq: 50, savingTokens: 6000, lostCacheHitTokens: 0 },
    ];
    const evalFn = (savingTokens, lostCacheHitTokens) =>
        evaluateReleaseNetUtility({
            cycle,
            currentTokens: 105000,
            savingTokens,
            lostCacheHitTokens,
            attentionBalance: 25,
        });

    const suffixOpt = selectOptimalReleaseSuffix(candidates, evalFn);

    let bestMask = 0;
    let bestUtil = 0;
    for (let mask = 1; mask < 1 << candidates.length; mask++) {
        let delta = 0;
        let maxS = 0;
        for (let i = 0; i < candidates.length; i++) {
            if (mask & (1 << i)) {
                delta += candidates[i].savingTokens;
                maxS = Math.max(maxS, candidates[i].lostCacheHitTokens);
            }
        }
        const u = evalFn(delta, maxS);
        if (u.approved && u.netUtility > bestUtil) {
            bestUtil = u.netUtility;
            bestMask = mask;
        }
    }
    const bruteSeqs = candidates.filter((_, i) => (bestMask & (1 << i)) !== 0).map((c) => c.seq);
    assert.deepEqual(
        suffixOpt.selected.map((c) => c.seq),
        bruteSeqs,
    );
});

test("Theorem 5 & integration: planReleaseBatch, model_request compact, reminder, and policy validation", () => {
    const batch = planReleaseBatch(
        {
            revision: 10,
            totalTokens: 105000,
            safetyTokens: 226800,
            growthTokens: 2000,
            activeCompaction: false,
            candidates: [
                {
                    seq: 100,
                    savingTokens: 12000,
                    replacementTokens: 12,
                    suffixTokens: 60000,
                    cacheSuffixTokens: 60000,
                },
                {
                    seq: 200,
                    savingTokens: 10000,
                    replacementTokens: 12,
                    suffixTokens: 12000,
                    cacheSuffixTokens: 12000,
                },
            ],
        },
        { cacheReadRatio: 0.1, attentionBalance: 0 },
    );
    assert.equal(batch.decision, "execute");
    assert.deepEqual(batch.selectedSeqs, [200]);
    assert.deepEqual(batch.deferredSeqs, [100]);

    assert.equal(
        shouldAllowModelCompact({
            currentTokens: 100000,
            baseTokens: 85000,
            optimalCapacity: 40000,
        }),
        true,
    );
    const compact = planScheduledCompaction(
        {
            trigger: "model_request",
            totalTokens: 110000,
            selectedTokens: 25000,
            prefixTokens: 41000,
            filterInputTokens: 111000,
            summarySourceTokens: 25000,
            markedIds: [],
            summaryExecution: "session",
            routeSignature: "test",
            cacheState: "cached",
            auto: true,
            safetyTokens: 226800,
            growthTokens: 2000,
        },
        { cacheReadRatio: 0.1, attentionBalance: 50 },
    );
    assert.equal(compact.decision, "execute");
    assert.equal(compact.reason, "model_request");

    const rem = planReleaseReminder({
        step: 5,
        totalTokens: 115000,
        safetyTokens: 226800,
        growthTokens: 2000,
        cacheReadRatio: 0.1,
        attentionBalance: 50,
        candidates: [
            {
                id: "42",
                tool: "read_file",
                preview: "file",
                tokens: 9000,
                ageSteps: 1,
                lostCacheHitTokens: 5000,
                seq: 10,
            },
        ],
        previous: initialReminderState(),
        progressSeq: 0,
        summarySeq: 0,
        activeCompaction: false,
        pressure: 0.85,
    });
    assert.equal(rem.shouldEmit, true);
    assert.deepEqual(rem.ids, ["42"]);
    const notice = releaseReminderNoticeText(rem);
    assert.match(notice, /try_release: 42/);
    assert.doesNotMatch(notice, /optional review|skip if unsure/i);

    const normalizedDefaults = normalizeProfileSettings({
        cacheReadRatio: 0.1,
        attentionBalance: 50,
    });
    const normalizedModels = normalizeModelProfiles([
        { provider: "sub2api", model: "gpt-6.3-astra", attentionBalance: 70 },
    ]);
    assert.equal(normalizedDefaults.attentionBalance, 50);
    assert.equal(normalizedModels[0].attentionBalance, 70);
    assert.throws(() => normalizeProfileSettings({ releasePreference: 25 }));
});

test("Regression: attentionBalance=100 releases all positive-saving candidates regardless of suffix cost", () => {
    const batch = planReleaseBatch(
        {
            revision: 1,
            totalTokens: 120000,
            safetyTokens: 200000,
            growthTokens: 2000,
            activeCompaction: false,
            candidates: [
                { seq: 10, savingTokens: 500, suffixTokens: 150000, cacheSuffixTokens: 150000 },
                { seq: 20, savingTokens: 8000, suffixTokens: 0, cacheSuffixTokens: 0 },
                { seq: 30, savingTokens: 0, suffixTokens: 0, cacheSuffixTokens: 0 },
            ],
        },
        { cacheReadRatio: 0.1, attentionBalance: 100 },
    );
    assert.equal(batch.decision, "execute");
    assert.deepEqual(batch.selectedSeqs, [10, 20]);
    assert.deepEqual(batch.deferredSeqs, [30]);
});

test("Regression: extreme targetTokensOverride preserves Theorem 4 monotonicity and overshoot continuity", () => {
    // Large override where K >> K* makes phiCtx < 0; utility must still be non-decreasing in delta.
    const hugeOverride = planCompactionCycle({
        baseTokens: 20000,
        safetyTokens: 1000000,
        growthTokens: 2000,
        cacheReadRatio: 0.1,
        attentionBalance: 0,
        summaryExecution: "session",
        rebuildTokens: 5000,
        targetTokensOverride: 900000,
    });
    assert.ok(hugeOverride.phiCtx < 0);
    const uSmall = evaluateReleaseNetUtility({
        cycle: hugeOverride,
        currentTokens: 890000,
        savingTokens: 2000,
        lostCacheHitTokens: 0,
        attentionBalance: 0,
    });
    const uLarge = evaluateReleaseNetUtility({
        cycle: hugeOverride,
        currentTokens: 890000,
        savingTokens: 10000,
        lostCacheHitTokens: 0,
        attentionBalance: 0,
    });
    assert.ok(uLarge.netUtility >= uSmall.netUtility);
    assert.equal(uLarge.approved, true);

    // Continuity across delta = overshoot when currentTokens > effectiveCap.
    const cycle = planCompactionCycle({
        baseTokens: 50000,
        safetyTokens: 200000,
        growthTokens: 2000,
        cacheReadRatio: 0.1,
        attentionBalance: 50,
        summaryExecution: "session",
        rebuildTokens: 20000,
    });
    const overshoot = 5000;
    const currentTokens = cycle.effectiveCap + overshoot;
    const atOvershoot = evaluateReleaseNetUtility({
        cycle,
        currentTokens,
        savingTokens: overshoot,
        lostCacheHitTokens: 0,
        attentionBalance: 50,
    });
    const justAbove = evaluateReleaseNetUtility({
        cycle,
        currentTokens,
        savingTokens: overshoot + 1,
        lostCacheHitTokens: 0,
        attentionBalance: 50,
    });
    assert.ok(
        Math.abs(justAbove.netUtility - atOvershoot.netUtility) < 1,
        `discontinuous jump at overshoot: ${atOvershoot.netUtility} -> ${justAbove.netUtility}`,
    );
    assert.ok(justAbove.netUtility >= atOvershoot.netUtility);
});
