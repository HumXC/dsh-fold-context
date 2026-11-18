import type { Context } from "@deepseek-ai/cordis";
import type { ToolExecutionToken } from "@deepseek-ai/dsh-tools";
import { parse, type AnyNode } from "acorn";
import { RELEASE_TOOL } from "../domain/protocol.js";

const PTC_TOOL = "run_code";

const SEPARATE_RELEASE =
    "Call context_release directly, or put it in a separate run_code program with no other tools.";
const MIXED_STATIC_REASON =
    "Mixed context_release program rejected before execution; no tool in this program ran. " +
    SEPARATE_RELEASE;
const MIXED_LATE_RELEASE_REASON =
    "context_release was not executed because another tool was already admitted in this program. " +
    "Earlier calls may have completed and are not rolled back. " +
    SEPARATE_RELEASE;

function mixedEarlyCallReason(name: string): string {
    return (
        `${name} was not executed because context_release was already admitted in this program. ` +
        "Earlier calls may have completed; successful release marks remain queued. " +
        "Run the remaining business tools in a separate program."
    );
}

function isNode(value: unknown): value is AnyNode {
    return (
        value !== null &&
        typeof value === "object" &&
        "type" in value &&
        typeof value.type === "string"
    );
}

export interface PtcVerdict {
    readonly allowed: boolean;
    readonly reason?: string;
}

const ALLOWED: PtcVerdict = Object.freeze({ allowed: true });

/** Recognize direct calls syntactically; aliases and computed access are checked at dispatch. */
export function ptcVerdict(code: string): PtcVerdict {
    let tree;
    try {
        tree = parse(code, {
            ecmaVersion: "latest",
            allowAwaitOutsideFunction: true,
            allowReturnOutsideFunction: true,
        });
    } catch (error) {
        // The executor owns syntax support and diagnostics. Its per-dispatch guard still
        // enforces purity if it accepts syntax that this parser does not understand.
        if (error instanceof SyntaxError) return ALLOWED;
        throw error;
    }
    const pending: AnyNode[] = [tree];
    const calls = new Set<string>();
    while (pending.length > 0) {
        const node = pending.pop()!;
        if (node.type === "CallExpression") {
            const callee = node.callee;
            if (
                callee.type === "MemberExpression" &&
                !callee.computed &&
                callee.object.type === "Identifier" &&
                callee.object.name === "tools" &&
                callee.property.type === "Identifier"
            )
                calls.add(callee.property.name);
        }
        for (const value of Object.values(node)) {
            if (isNode(value)) pending.push(value);
            else if (Array.isArray(value)) {
                for (const child of value) if (isNode(child)) pending.push(child);
            }
        }
    }
    return calls.has(RELEASE_TOOL) && calls.size > 1
        ? { allowed: false, reason: MIXED_STATIC_REASON }
        : ALLOWED;
}

interface RunState {
    release: boolean;
    other: boolean;
}

/**
 * Deny a `run_code` program that mixes context_release with other tool calls. The whole call is
 * rejected before dispatch when the program text shows the mix; programs whose tool use only
 * appears at runtime are rejected per sub-dispatch, without rolling back settled siblings.
 */
export function registerPtcPurity(ctx: Context) {
    const runs = new Map<ToolExecutionToken, RunState>();
    ctx.tools.guard((exec) => {
        if (exec.name === PTC_TOOL && exec.parent === undefined) {
            const args = exec.arguments as { code?: unknown } | null | undefined;
            if (typeof args?.code === "string") {
                const verdict = ptcVerdict(args.code);
                if (!verdict.allowed) return verdict.reason ?? MIXED_STATIC_REASON;
            }
            runs.set(exec.token, { release: false, other: false });
            return;
        }
        const state = exec.parent === undefined ? undefined : runs.get(exec.parent);
        if (state === undefined) return;
        // Reserve synchronously at admission, before concurrent siblings can dispatch.
        // A later failure does not turn a mixed program into a pure one.
        if (exec.name === RELEASE_TOOL) {
            if (state.other) return MIXED_LATE_RELEASE_REASON;
            state.release = true;
            return;
        }
        if (state.release) return mixedEarlyCallReason(exec.name);
        state.other = true;
    });
    ctx.on("tools/result", (exec) => {
        if (exec.name === PTC_TOOL && exec.parent === undefined) runs.delete(exec.token);
    });
}
