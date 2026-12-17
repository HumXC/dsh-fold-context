import test from "node:test";
import assert from "node:assert/strict";
import {
    ReleaseFreshness,
    registerReleaseFreshness,
} from "../lib/integration/release-freshness.js";
import { markAgentLoopRequest } from "@deepseek-ai/dsh-llm";
import { planReleaseBatch } from "../lib/domain/scheduler.js";

const appended = (seq, type = "tool/result", surfaceOp = "append") => ({ seq, type, surfaceOp });
const plan = (candidates, policy = {}, extra = {}) =>
    planReleaseBatch(
        {
            revision: 20,
            totalTokens: 10000,
            targetTokens: 20000,
            safetyTokens: 25000,
            activeCompaction: false,
            candidates,
            ...extra,
        },
        policy,
    );

test("only observed append-only tool results have positive freshness evidence", () => {
    const evidence = new ReleaseFreshness();
    const session = { id: "s" };
    assert.equal(evidence.isFresh(session, 1), false);
    evidence.append(session, appended(2));
    evidence.append(session, appended(3, "assistant/message"));
    evidence.append(session, appended(4, "tool/result", { replace: 1 }));
    assert.equal(evidence.isFresh(session, 2), true);
    // A cold Session with the same durable identity must not inherit live evidence.
    assert.equal(evidence.isFresh({ id: "s" }, 2), false);
    assert.equal(evidence.isFresh(session, 3), false);
    assert.equal(evidence.isFresh(session, 4), false);
    evidence.submitted("s");
    assert.equal(evidence.isFresh(session, 2), false);
    evidence.append(session, appended(5));
    assert.equal(evidence.isFresh(session, 5), true);
    evidence.clear();
    assert.equal(evidence.isFresh(session, 5), false);
});

test("primary attempts consume evidence before forwarding, including failure and route change", () => {
    const listeners = new Map();
    let dispose;
    const evidence = registerReleaseFreshness({
        on: (name, fn) => listeners.set(name, fn),
        effect: (fn) => {
            dispose = fn();
        },
    });
    const session = { id: "s" };
    listeners.get("session/event")(session, appended(2));
    const request = { sessionId: "s", provider: "other", model: "changed", messages: [] };
    listeners.get("llm/stream")(request, () => null); // auxiliary call
    assert.equal(evidence.isFresh(session, 2), true);
    assert.throws(
        () =>
            listeners.get("llm/stream")(markAgentLoopRequest(request), () => {
                assert.equal(evidence.isFresh(session, 2), false);
                throw new Error("failed before response");
            }),
        /failed before response/,
    );
    listeners.get("session/event")(session, appended(3));
    listeners.get("session/disposed")(session);
    assert.equal(evidence.isFresh(session, 3), false);
    dispose();
});

test("large new suffix does not inflate cache loss but historical suffix still blocks", () => {
    const original = { seq: 1, savingTokens: 900, suffixTokens: 7059 };
    assert.equal(plan([original], { attentionBalance: 0 }).decision, "wait");
    const result = plan([{ ...original, cacheSuffixTokens: 500 }], { attentionBalance: 50 });
    assert.equal(result.decision, "execute");
    assert.equal(result.savingTokens, 900);
    assert.equal(result.lostCacheHitTokens, 500);
    assert.equal(
        plan([{ ...original, cacheSuffixTokens: 5000 }], { attentionBalance: 0 }).decision,
        "wait",
    );
});

test("fresh deletion incurs zero cache rebuild cost and executes even at attentionBalance=0", () => {
    const result = plan(
        [
            {
                seq: 1,
                savingTokens: 500,
                suffixTokens: 30000,
                cacheSuffixTokens: 30000,
                fresh: true,
            },
        ],
        { attentionBalance: 0 },
    );
    assert.equal(result.decision, "execute");
    assert.equal(result.lostCacheHitTokens, 0);
    assert.equal(result.utility.rebuildCost, 0);
});

test("mixed batches aggregate positive savings and max cached suffix loss", () => {
    const result = plan(
        [
            {
                seq: 1,
                savingTokens: 100,
                suffixTokens: 1600,
                cacheSuffixTokens: 600,
            },
            {
                seq: 2,
                savingTokens: 990,
                suffixTokens: 600,
                cacheSuffixTokens: 600,
                fresh: true,
            },
        ],
        {},
        { opportunity: "pressure" },
    );
    assert.equal(result.savingTokens, 1090);
    assert.equal(result.lostCacheHitTokens, 600);
});

test("waiting diagnostics retain evaluated rows and distinguish no saving and active compaction", () => {
    const original = { seq: 1, savingTokens: 20, suffixTokens: 10000 };
    const result = plan([original], { attentionBalance: 0 });
    assert.equal(result.reason, "cache_cost");
    assert.equal(result.pendingReasons[1], "cache_cost");
    assert.equal(result.lostCacheHitTokens, 0);
    assert.equal(result.evaluated[0].lostCacheHitTokens, 10000);
    assert.equal(plan([{ ...original, savingTokens: 0 }]).reason, "no_net_saving");
    const protectedPlan = plan(
        [{ ...original, fresh: true, cacheSuffixTokens: 0 }],
        {},
        { activeCompaction: true },
    );
    assert.equal(protectedPlan.decision, "wait");
    assert.equal(protectedPlan.pendingReasons[1], "active_compaction");
    assert.equal(protectedPlan.savingTokens, 0);
});
