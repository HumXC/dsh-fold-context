import assert from "node:assert/strict";
import test from "node:test";
import {
    aggregateSessionSavings,
    analyzeSessionSavings,
    measureSessionSavings,
} from "../lib/domain/session-savings.js";

function step(seq, inputTokens, cacheReadTokens = 0) {
    return {
        seq,
        type: "assistant/message",
        data: { turn: 1, step: seq, usage: { inputTokens, cacheReadTokens } },
    };
}

function header(model) {
    return {
        seq: 1,
        type: "request/header",
        data: { header: { config: { provider: "example", model } } },
    };
}

function release(tokens) {
    return {
        seq: 3,
        type: "compaction/prune",
        data: {
            shadowedTokenCount: tokens + 15,
            foldContextReleaseTarget: { version: 8, sourceSeq: 1, ids: ["t1"], blocks: [] },
        },
    };
}

const prices = { inputPricePer1M: 2, cacheReadRatio: 0.1 };

test("aggregation requires a main session and preserves the empty single-session contract", () => {
    assert.throws(() => aggregateSessionSavings([]), RangeError);
    const empty = analyzeSessionSavings([], prices);
    assert.equal(empty.currency, null);
    assert.equal(empty.status, "idle");
    assert.equal(empty.cache.sessionHitRate, null);
    assert.deepEqual(aggregateSessionSavings([empty, empty]), empty);
    const main = analyzeSessionSavings([step(1, 20, 80)], prices);
    assert.deepEqual(aggregateSessionSavings([main, measureSessionSavings([])]), main);
});

test("raw token counts weight cache hits while costs use the main route price", () => {
    const main = measureSessionSavings([header("main"), step(2, 100, 900)], prices);
    const child = measureSessionSavings(
        [header("child"), step(2, 100), release(500), step(4, 0, 100)],
        { ...prices, inputPricePer1M: 6 },
    );
    const total = aggregateSessionSavings([main, child]);
    assert.equal(total.stepCount, 3);
    assert.equal(total.status, "saved");
    assert.equal(total.assumptions.routeLabel, "example/main");
    assert.equal(total.assumptions.multiModel, true);
    assert.equal(total.cache.sessionHitRate, 1000 / 1200);
    assert.equal(total.cache.latestHitRate, 0.9);
    assert.equal(total.cache.totalUncachedTokens, 200);
    assert.equal(total.rawInputSaved, 500);
    assert.equal(total.release.tokensReleased, 500);
    assert.equal(total.release.stepsBenefited, 1);
    assert.equal(total.release.netEquivTokens, 150);
    assert.equal(total.actualEquivTokens, 520);
    assert.equal(total.netEquivTokens, 150);
    assert.equal(total.counterfactualEquivTokens, 670);
    assert.equal(total.savingsPercent, 22.4);
    assert.equal(total.currency.inputPricePer1M, 2);
    assert.equal(total.currency.actualUsd, main.currency.actualUsd + child.currency.actualUsd);
    assert.equal(total.currency.netSavedUsd, child.currency.netSavedUsd);
});

test("fractional costs and savings are rounded once after combining independent sessions", () => {
    const events = [step(2, 1), release(4), step(4, 0, 4)];
    const single = analyzeSessionSavings(events, prices);
    assert.equal(single.status, "neutral");
    assert.equal(single.netEquivTokens, 0);
    assert.deepEqual(aggregateSessionSavings([single]), single);
    const total = aggregateSessionSavings([
        measureSessionSavings(events, prices),
        measureSessionSavings(events, prices),
    ]);
    assert.equal(total.status, "saved");
    assert.equal(total.netEquivTokens, 1);
    assert.equal(total.actualEquivTokens, 3);
    assert.equal(total.release.grossEquivSaved, 1);
    assert.equal(total.savingsPercent, 22.2);
});

test("pending activities remain independent and a child with missing prices suppresses USD", () => {
    const pending = measureSessionSavings(
        [step(1, 10), { seq: 2, type: "compaction/summary", data: { summary: "not settled" } }],
        prices,
    );
    const unpriced = measureSessionSavings([step(1, 20)]);
    const total = aggregateSessionSavings([pending, unpriced]);
    assert.equal(total.currency, null);
    assert.equal(total.status, "pending");
    assert.equal(total.compaction.count, 1);
    assert.equal(total.compaction.pendingCount, 1);
    assert.equal(total.compaction.stepsBenefited, 0);
    assert.equal(total.actualEquivTokens, 30);
    assert.equal(total.rawInputSaved, 0);
    assert.equal(aggregateSessionSavings([unpriced, pending]).currency, null);
});

test("mixed price coverage is converted per step regardless of the last child model", () => {
    const main = measureSessionSavings([step(1, 100)], { inputPricePer1M: 1 });
    const pricing = {
        resolveRoutePricing: (route) => ({ inputPricePer1M: route?.model === "paid" ? 10 : null }),
    };
    for (const [first, last] of [
        ["paid", "unknown"],
        ["unknown", "paid"],
    ]) {
        const child = measureSessionSavings(
            [header(first), step(2, 100), { ...header(last), seq: 3 }, step(4, 100)],
            pricing,
        );
        const total = aggregateSessionSavings([main, child]);
        assert.equal(total.actualEquivTokens, 1200);
        assert.equal(total.currency, null);
        assert.equal(
            aggregateSessionSavings([measureSessionSavings([]), child]).actualEquivTokens,
            200,
        );
    }
});

test("independent summary usage is charged once before savings can be estimated", () => {
    const summary = {
        seq: 2,
        type: "compaction/summary",
        data: { summary: "compressed", usage: { inputTokens: 10000 } },
    };
    const before = step(1, 1000);
    const after = step(3, 500);
    const main = measureSessionSavings([before], prices);
    for (const events of [
        [before, summary],
        [summary, after],
        [summary],
        [before, summary, after],
    ]) {
        const child = measureSessionSavings(events, prices);
        const total = aggregateSessionSavings([main, child]);
        const expected =
            11000 + (events.includes(before) ? 1000 : 0) + (events.includes(after) ? 500 : 0);
        assert.equal(total.actualEquivTokens, expected);
        assert.equal(total.currency.actualUsd, (expected * 2) / 1000000);
        assert.equal(total.compaction.summaryCostEquiv, 10000);
        assert.equal(total.compaction.pendingCount, events.length < 3 ? 1 : 0);
    }
});

test("priced plugin overhead offsets settled savings even for an otherwise idle child", () => {
    const main = measureSessionSavings([step(2, 1), release(500), step(4, 0, 100)], prices);
    const child = measureSessionSavings(
        [
            { seq: 1, type: "system/message", data: { content: "context_release <ctx-ref" } },
            step(2, 3000),
        ],
        { ...prices, inputPricePer1M: 4 },
    );
    assert.equal(child.status, "idle");
    assert.ok(child.overhead.promptAndToolsTokens > 0);
    const total = aggregateSessionSavings([main, child]);
    assert.equal(total.status, "cost");
    assert.equal(total.overhead.promptAndToolsTokens, main.overhead.promptAndToolsTokens);
    assert.equal(total.overhead.promptAndToolsEquiv, 2 * child.overhead.promptAndToolsEquiv);
    assert.equal(total.netEquivTokens, 50 - total.overhead.totalEquivTokens);
    assert.equal(total.currency.overheadUsd, child.currency.overheadUsd);
    assert.equal(
        total.currency.netSavedUsd,
        main.currency.netSavedUsd + child.currency.netSavedUsd,
    );
});
