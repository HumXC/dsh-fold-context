import test from "node:test";
import assert from "node:assert/strict";
import {
    initialReminderState,
    planReleaseReminder,
    reminderPolicySchema,
    resolveReminderPolicy,
} from "../lib/domain/reminder.js";

const candidate = (overrides = {}) => ({
    id: "t1",
    tool: "read",
    preview: "consumed evidence",
    tokens: 16000,
    ageSteps: 2,
    lostCacheHitTokens: 0,
    seq: 1,
    ...overrides,
});

const input = (overrides = {}) => ({
    step: 5,
    totalTokens: 115000,
    safetyTokens: 226800,
    growthTokens: 2000,
    cacheReadRatio: 0.1,
    attentionBalance: 50,
    candidates: [candidate()],
    previous: initialReminderState(),
    progressSeq: 0,
    summarySeq: 0,
    activeCompaction: false,
    pressure: 0.6,
    ...overrides,
});

test("reminder policy defaults to enabled and rejects unknown fields", () => {
    assert.deepEqual(resolveReminderPolicy(), { enabled: true });
    assert.equal(reminderPolicySchema.safeParse({ minAgeSteps: 2 }).success, false);
});

test("disabled policy and active compaction suppress reminders without mutating state", () => {
    const disabled = planReleaseReminder(input(), { enabled: false });
    assert.equal(disabled.shouldEmit, false);
    assert.equal(disabled.reason, "disabled");
    assert.deepEqual(disabled.anchors, []);

    const active = planReleaseReminder(input({ activeCompaction: true }));
    assert.equal(active.shouldEmit, false);
    assert.equal(active.reason, "active_compaction");
});

test("reminder emits top economic candidates with calibrated anchors and respects cooldown backoff", () => {
    const first = planReleaseReminder(
        input({
            step: 5,
            candidates: [
                candidate({ id: "t1", tool: "read", tokens: 6000, seq: 1 }),
                candidate({ id: "t2", tool: "grep", tokens: 12000, seq: 2 }),
                candidate({ id: "t3", tool: "read", tokens: 500, seq: 3 }), // below MIN_CANDIDATE_TOKENS
                candidate({ id: "t4", tool: "read", tokens: 10000, ageSteps: 0, seq: 4 }), // too fresh
            ],
        }),
    );
    assert.equal(first.shouldEmit, true);
    assert.equal(first.reason, "eligible_backlog");
    assert.deepEqual(first.ids, ["t2", "t1"]);
    assert.deepEqual(first.anchors, [
        { id: "t2", tool: "grep", tokens: 12000 },
        { id: "t1", tool: "read", tokens: 6000 },
    ]);

    // Immediate next step with same candidates is suppressed by cooldown.
    const unchanged = planReleaseReminder(
        input({
            step: 6,
            previous: first.nextState,
            candidates: [
                candidate({ id: "t2", tokens: 12000 }),
                candidate({ id: "t1", tokens: 6000 }),
            ],
        }),
    );
    assert.equal(unchanged.shouldEmit, false);
    assert.equal(unchanged.reason, "unchanged");

    // Progress (e.g. a release or summary) resets cooldown immediately.
    const rearmed = planReleaseReminder(
        input({ step: 6, previous: first.nextState, summarySeq: 10 }),
    );
    assert.equal(rearmed.shouldEmit, true);
    assert.equal(rearmed.nextState.ignores, 0);

    // Higher pressure band overrides cooldown and switches reason to high_pressure.
    const highPressure = planReleaseReminder(
        input({ step: 6, previous: first.nextState, pressure: 0.8 }),
    );
    assert.equal(highPressure.shouldEmit, true);
    assert.equal(highPressure.reason, "high_pressure");
    assert.equal(highPressure.pressureBand, 1);
});

test("candidates blocked by cache rebuild cost are not recommended", () => {
    const plan = planReleaseReminder(
        input({
            attentionBalance: 0,
            candidates: [candidate({ id: "t1", tokens: 2000, lostCacheHitTokens: 150000 })],
        }),
    );
    assert.equal(plan.shouldEmit, false);
    assert.equal(plan.reason, "no_candidates");
});
