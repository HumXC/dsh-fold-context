import { PtcToolRegistry } from "@deepseek-ai/dsh-tool-registry-ptc";

/** Supply the real PTC executor with a deterministic, in-process program runtime. */
export function installPtcStub(ctx, program, cwd) {
    ctx.provide("workingDirectory", {
        ensure: async (_agent, signal) => {
            signal.throwIfAborted();
            return cwd;
        },
    });
    ctx.provide("ptcRuntime", {
        language: "typescript",
        programFormat: "function-body",
        retainsState: false,
        release: async () => {},
        resolve: (request) => ({ ...request, timeoutMs: null }),
        run: async (spec) => {
            const tools = spec.bindings.find((binding) => binding.global === "tools").functions;
            return { logs: [], ...(await program(tools, spec)) };
        },
    });
    const registry = new PtcToolRegistry(ctx, { name: "run_code" });
    registry.mountRoot();
    return registry;
}
