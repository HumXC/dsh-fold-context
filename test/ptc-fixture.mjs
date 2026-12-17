import { PtcToolRegistry } from "@deepseek-ai/dsh-tool-registry-ptc";

/** Supply the real PTC executor with a deterministic, in-process program runtime. */
export function installPtcStub(ctx, program, cwd, options = {}) {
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
            const rawTools = spec.bindings.find((binding) => binding.global === "tools").functions;
            const tools = Object.fromEntries(
                Object.entries(rawTools).map(([name, fn]) => [
                    name,
                    async (...args) => {
                        const out = await fn(...args);
                        return out &&
                            typeof out === "object" &&
                            out.constructor?.name === "PtcInspectableValue" &&
                            "value" in out
                            ? out.value
                            : out;
                    },
                ]),
            );
            const res = await program(tools, spec);
            const output =
                res?.output ??
                (Array.isArray(res?.logs)
                    ? res.logs.map((line) => ({ type: "text", text: `${line}\n` }))
                    : []);
            return { output, ...res };
        },
    });
    const registry = new PtcToolRegistry(ctx, { name: "run_code" });
    if (options.mountRoot !== false) registry.mountRoot();
    return registry;
}
