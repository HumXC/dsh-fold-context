import test from "node:test";
import assert from "node:assert/strict";
import { LlmError } from "@deepseek-ai/dsh-llm";
import { requestSummary, SummaryModelFailure } from "../lib/integration/summarizer.js";

test("independent summaries retain custom provider failure facts", async () => {
    const failure = {
        message: "Provider rejected the summary request",
        code: "PROVIDER_TEMPORARILY_CLOSED",
        status: 503,
        providerRetryAfterMs: 300,
        requestId: "summary-request-123",
    };
    const ctx = {
        llm: {
            resolveModelInfo: async () => ({}),
            async *stream() {
                yield { type: "finish", reason: { kind: "error", failure } };
            },
        },
    };
    const agent = { session: { toolHistory: () => [] } };
    await assert.rejects(
        requestSummary(ctx, { messages: [] }, agent, { provider: "test", model: "mock" }, 128),
        (error) => {
            assert.ok(error instanceof SummaryModelFailure);
            assert.ok(error.cause instanceof LlmError);
            assert.deepEqual(error.cause.failure, failure);
            return true;
        },
    );
});
