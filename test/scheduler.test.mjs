import test from "node:test";
import assert from "node:assert/strict";
import {
    planScheduledCompaction,
    resolveSchedulingPolicy,
    schedulingPolicySchema,
    selectScheduledRange,
} from "../lib/domain/scheduler.js";

function candidate(overrides = {}) {
    return {
        trigger: "backlog",
        totalTokens: 120000,
        targetTokens: 168000,
        safetyTokens: 226800,
        growthTokens: 2000,
        selectedTokens: 30000,
        prefixTokens: 40000,
        markedIds: ["t17"],
        cacheState: "cached",
        auto: true,
        ...overrides,
    };
}

function frozenNodes(values) {
    return Object.freeze(values.map(([seq, tokens]) => Object.freeze({ seq, tokens })));
}

test("retention is positional and moves an illegal tool-result boundary back to its call", () => {
    const nodes = frozenNodes([
        [50, 1000],
        [80, 3500],
        [4, 1500],
        [9, 1200],
        [10, 1200],
        [3, 1600],
    ]);
    const legalCuts = new Set([80, 4, 9, 3]);
    const input = { nodes, retainTokens: 2500, firstSystemSeq: 50, legalCuts };
    const range = selectScheduledRange(input);
    assert.deepEqual(range, { start: 80, end: 4 });
    const endIndex = nodes.findIndex((node) => node.seq === range.end);
    const retained = nodes.slice(endIndex + 1);
    assert.ok(retained.reduce((sum, node) => sum + node.tokens, 0) >= input.retainTokens);
    assert.deepEqual(
        retained.map((node) => node.seq),
        [9, 10, 3],
    );
    assert.deepEqual(
        selectScheduledRange({
            nodes,
            retainTokens: 2500,
            firstSystemSeq: 50,
            legalCutPredicate: (seq) => legalCuts.has(seq),
        }),
        range,
    );
});

test("no system head permits node zero; missing legality or mismatched head fails closed", () => {
    const nodes = frozenNodes([
        [90, 1000],
        [2, 1000],
        [7, 1000],
    ]);
    assert.deepEqual(selectScheduledRange({ nodes, retainTokens: 1000, legalCuts: new Set([7]) }), {
        start: 90,
        end: 2,
    });
    assert.equal(selectScheduledRange({ nodes, retainTokens: 1000 }), null);
    assert.equal(selectScheduledRange({ nodes, retainTokens: 1000, legalCuts: new Set() }), null);
    assert.equal(
        selectScheduledRange({
            nodes,
            retainTokens: 1000,
            firstSystemSeq: 2,
            legalCuts: new Set([7]),
        }),
        null,
    );
    assert.equal(
        selectScheduledRange({
            nodes,
            retainTokens: 1000,
            legalCuts: new Set([7]),
            legalCutPredicate: () => false,
        }),
        null,
    );
    assert.equal(
        selectScheduledRange({ nodes, retainTokens: 3000, legalCuts: new Set([7]) }),
        null,
    );
    assert.equal(
        selectScheduledRange({ nodes: [], retainTokens: 1000, legalCuts: new Set() }),
        null,
    );
    assert.deepEqual(
        selectScheduledRange({
            nodes: frozenNodes([
                [0, 100],
                [2, 1000],
                [3, 0],
            ]),
            retainTokens: 0,
            firstSystemSeq: 0,
            legalCuts: new Set([3]),
        }),
        { start: 2, end: 2 },
    );
    assert.equal(
        selectScheduledRange({
            nodes: [{ seq: 1, tokens: 0 }],
            retainTokens: 1,
            legalCuts: new Set([1]),
        }),
        null,
    );
});

test("selector rejects unsafe identities and budgets instead of guessing a range", () => {
    const valid = {
        nodes: [
            { seq: 1, tokens: 1000 },
            { seq: 2, tokens: 1000 },
        ],
        retainTokens: 1000,
        legalCuts: new Set([2]),
    };
    for (const retainTokens of [-1, 0.5, NaN, Infinity, Number.MAX_SAFE_INTEGER + 1]) {
        assert.throws(() => selectScheduledRange({ ...valid, retainTokens }), RangeError);
    }
    for (const seq of [-1, 1.5, Number.MAX_SAFE_INTEGER + 1]) {
        assert.throws(
            () => selectScheduledRange({ ...valid, nodes: [{ seq, tokens: 10 }] }),
            RangeError,
        );
    }
    assert.throws(
        () => selectScheduledRange({ ...valid, nodes: [{ seq: 1, tokens: -1 }] }),
        RangeError,
    );
    assert.throws(
        () =>
            selectScheduledRange({
                ...valid,
                nodes: [
                    { seq: 1, tokens: 10 },
                    { seq: 1, tokens: 20 },
                ],
            }),
        /duplicate surface seq/,
    );
    assert.throws(
        () =>
            selectScheduledRange({
                ...valid,
                nodes: [
                    { seq: 1, tokens: Number.MAX_SAFE_INTEGER },
                    { seq: 2, tokens: 1 },
                ],
            }),
        /surfaceTokens/,
    );
});

test("scheduling policy validates attentionBalance and cacheReadRatio strictly", () => {
    assert.deepEqual(resolveSchedulingPolicy(), { cacheReadRatio: 0.1, attentionBalance: 50 });
    assert.equal(schedulingPolicySchema.safeParse({ releasePreference: 50 }).success, false);
    assert.equal(schedulingPolicySchema.safeParse({ attentionBalance: 101 }).success, false);
    assert.equal(schedulingPolicySchema.safeParse({ cacheReadRatio: -0.1 }).success, false);
});

test("planScheduledCompaction obeys safety, no_savings, disabled, model_request, and EOQ watermark", () => {
    assert.equal(
        planScheduledCompaction(candidate({ safety: "overflow" })).reason,
        "safety_overflow",
    );
    assert.equal(
        planScheduledCompaction(candidate({ safety: "pressure" })).reason,
        "safety_pressure",
    );
    assert.equal(planScheduledCompaction(candidate({ selectedTokens: 0 })).reason, "no_savings");
    assert.equal(planScheduledCompaction(candidate({ auto: false })).reason, "disabled");

    const modelReq = planScheduledCompaction(
        candidate({
            trigger: "model_request",
            auto: false,
            totalTokens: 120000,
            selectedTokens: 30000,
        }),
    );
    assert.equal(modelReq.decision, "execute");
    assert.equal(modelReq.reason, "model_request");

    const tinyModelReq = planScheduledCompaction(
        candidate({ trigger: "model_request", totalTokens: 50000, selectedTokens: 1000 }),
    );
    assert.equal(tinyModelReq.decision, "wait");
    assert.equal(tinyModelReq.reason, "below_optimum");

    const aboveEoq = planScheduledCompaction(
        candidate({ totalTokens: 200000, selectedTokens: 100000, summaryExecution: "session" }),
        { cacheReadRatio: 0.1, attentionBalance: 50 },
    );
    assert.equal(aboveEoq.decision, "execute");
    assert.equal(aboveEoq.reason, "eoq_optimum");
});
