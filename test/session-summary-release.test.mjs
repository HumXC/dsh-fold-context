import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { LlmError } from "@deepseek-ai/dsh-llm";
import { assertTestRoot, call, loopFixture } from "./loop-fixture.mjs";
import { SUBMIT_SUMMARY_TOOL } from "../lib/domain/session-summary.js";

const reply = (text) => ({ blocks: [{ type: "text", text }] });
const evidence = "UNSUMMARIZED_TAIL_EVIDENCE ".repeat(900);
const business = "Preserve verified evidence and the unfinished user objective. ".repeat(400);
const signal = () => new AbortController().signal;
const summaryState = (world, handle) => world.engine.sessionSummaryState(handle.agent.session);

for (const terminal of ["committed", "failed", "cancelled"]) {
    const scenarios = [
        { reopen: false, costBlocked: false },
        { reopen: true, costBlocked: false },
        ...(terminal === "committed" ? [] : [{ reopen: false, costBlocked: true }]),
    ];
    for (const { reopen, costBlocked } of scenarios) {
        test(
            `queued tail is reevaluated after ${terminal} (${reopen ? "JSONL resume" : "live"}, ${costBlocked ? "cost wait" : "economical"})`,
            { timeout: 15000 },
            async (t) => {
                const root = await mkdtemp(join(tmpdir(), "fold-context-test-"));
                let handle, id, sourceSeq, plan;
                const entry = () =>
                    world.engine.state(handle.agent.session).entries.find((item) => item.id === id);
                const world = await loopFixture(root, {
                    compaction: {
                        auto: false,
                        targetTokens: 100000,
                        cacheReadRatio: 0,
                    },
                    scheduling: { attentionBalance: costBlocked ? 0 : 100 },
                    ...(costBlocked
                        ? { usage: { inputTokens: 0, outputTokens: 8, cacheReadTokens: 16000 } }
                        : {}),
                    summaryModels: [{ provider: "test", model: "mock", useSessionAgent: true }],
                    failSummary: terminal === "failed",
                    tools: {
                        tail_probe: () =>
                            costBlocked ? "UNSUMMARIZED_TAIL_EVIDENCE ".repeat(5) : evidence,
                    },
                    responses: [
                        reply("Initial evidence verified."),
                        (_request, fixture) => {
                            plan = summaryState(fixture, handle).active.plan;
                            return call("tail_probe", {}, "tail-probe");
                        },
                        (_request, fixture) => {
                            const result = handle.agent.session
                                .snapshotEvents()
                                .find(
                                    (event) =>
                                        event.type === "tool/result" &&
                                        event.data.message.source.callId === "tail-probe",
                                );
                            sourceSeq = result.seq;
                            id = fixture.engine
                                .state(handle.agent.session)
                                .entries.find((item) => item.sourceSeq === sourceSeq).id;
                            assert.equal(plan.range.seqs.includes(sourceSeq), false);
                            return call("context_release", {
                                ids: [id],
                                reason: "Tail evidence consumed; conclusion retained.",
                            });
                        },
                        (request, fixture) => {
                            assert.equal(summaryState(fixture, handle).active.phase, "requested");
                            assert.equal(entry().status, "queued");
                            assert.ok(
                                JSON.stringify(request.messages).includes(
                                    "UNSUMMARIZED_TAIL_EVIDENCE",
                                ),
                            );
                            if (terminal === "failed")
                                throw new LlmError(
                                    "Helper failed after marking tail",
                                    "ADAPTER_ERROR",
                                );
                            return call(SUBMIT_SUMMARY_TOOL, {
                                checkpointId: plan.checkpointId,
                                summary: "Keep verified findings and continue the pending task.",
                            });
                        },
                        async (request, fixture) => {
                            assert.equal(
                                fixture.engine.hasSessionSummaryWork(handle.agent.session),
                                false,
                            );
                            assert.equal(entry().status, costBlocked ? "queued" : "released");
                            assert.equal(
                                JSON.stringify(request.messages).includes(
                                    "UNSUMMARIZED_TAIL_EVIDENCE",
                                ),
                                costBlocked,
                            );
                            if (costBlocked) {
                                const status = await fixture.engine.schedulingStatus(handle.agent);
                                assert.equal(status.releaseBatch.reason, "cache_cost");
                                assert.equal(
                                    status.releaseBatch.pendingReasons[sourceSeq],
                                    "cache_cost",
                                );
                            }
                            return reply("Continued the business task.");
                        },
                    ],
                });
                t.after(async () => {
                    try {
                        await world.close();
                    } finally {
                        await assertTestRoot(root);
                        await rm(root, { recursive: true, force: true });
                    }
                });
                handle = await world.create({
                    agentOptions: { provider: "test", model: "mock", maxTokens: 512 },
                });
                await world.followup(handle, business);
                if (terminal === "cancelled") {
                    world.ctx.on(
                        "agent/turn-stopping",
                        ({ agent }) => {
                            if (summaryState(world, handle).active?.phase === "submitted")
                                agent.cancel({ kind: "user" });
                        },
                        { prepend: true },
                    );
                }
                const completion = world.engine.compactNow(handle.agent, signal());
                if (terminal === "committed") assert.ok(await completion);
                else await assert.rejects(completion);
                await handle.agent.whenIdle();
                assert.equal(summaryState(world, handle).active.phase, terminal);
                assert.equal(world.engine.hasSessionSummaryWork(handle.agent.session), false);
                assert.equal(entry().status, "queued");
                assert.ok(handle.agent.session.surface.nodes.includes(sourceSeq));
                if (reopen) {
                    const sessionId = handle.agent.id;
                    await world.flush(handle);
                    await handle.dispose();
                    handle = await world.resume(sessionId, {
                        agentOptions: { provider: "test", model: "mock", maxTokens: 512 },
                    });
                    assert.equal(summaryState(world, handle).active.phase, terminal);
                    assert.equal(entry().status, "queued");
                }
                await world.followup(handle, "Continue using the retained conclusion.");
                assert.equal(entry().status, costBlocked ? "queued" : "released");
                assert.equal(handle.agent.session.surface.nodes.includes(sourceSeq), costBlocked);
                const original = handle.agent.session
                    .snapshotEvents()
                    .find((event) => event.seq === sourceSeq);
                assert.ok(JSON.stringify(original).includes("UNSUMMARIZED_TAIL_EVIDENCE"));
            },
        );
    }
}
