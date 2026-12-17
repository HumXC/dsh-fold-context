import test from "node:test";
import assert from "node:assert/strict";
import backend from "../lib/backend.js";
import { parseTokenCount } from "../lib/domain/token-count.js";
import {
    normalizeModelProfiles,
    normalizeProfileSettings,
    resolveProfileForRoute,
} from "../lib/domain/settings-catalog.js";

test("decimal token quantities are exact and normalize across defaults and per-model profiles", () => {
    for (const [input, expected] of [
        [2000, 2000],
        ["2000", 2000],
        ["2k", 2000],
        ["20K", 20000],
        ["1m", 1000000],
        ["1.5M", 1500000],
        [" 2 k ", 2000],
        ["0.001k", 1],
        ["1.001000k", 1001],
        ["9007199254740.991k", Number.MAX_SAFE_INTEGER],
    ]) {
        assert.equal(parseTokenCount(input), expected);
        assert.equal(normalizeProfileSettings({ targetTokens: input }).targetTokens, expected);
        assert.equal(
            normalizeModelProfiles([{ provider: "p", model: "m", targetTokens: input }])[0]
                .targetTokens,
            expected,
        );
        assert.equal(
            backend.Config({ defaults: { targetTokens: input } }).defaults.get().targetTokens,
            expected,
        );
    }
});

test("token quantities reject malformed, fractional and unsafe values", () => {
    for (const input of [
        true,
        {},
        [],
        "",
        " ",
        "2kabc",
        "1e3",
        "0x10",
        "1,000",
        "1g",
        "-2k",
        "2KiB",
        "1.0001k",
        "0.0000001m",
        "1.5",
        -1,
        1.5,
        Infinity,
        NaN,
        "9007199254740992",
        "9007199254740.992k",
    ]) {
        assert.throws(() => parseTokenCount(input), String(input));
        assert.throws(() => backend.Config({ defaults: { targetTokens: input } }), String(input));
    }
    assert.throws(() => parseTokenCount(null));
});

test("model targetTokens supports null to override a generic cap back to EOQ auto, and rejects zero", () => {
    const settings = {
        defaults: normalizeProfileSettings({ targetTokens: "120k" }),
        models: normalizeModelProfiles([
            { provider: "p", model: "auto-model", targetTokens: null },
            { provider: "p", model: "small-model", targetTokens: "24k" },
        ]),
    };
    assert.equal(
        resolveProfileForRoute(settings, { provider: "p", model: "other" }).targetTokens,
        120000,
    );
    assert.equal(
        resolveProfileForRoute(settings, { provider: "p", model: "auto-model" }).targetTokens,
        null,
    );
    assert.equal(
        resolveProfileForRoute(settings, { provider: "p", model: "small-model" }).targetTokens,
        24000,
    );
    assert.equal(parseTokenCount(0), 0);
    for (const value of [0, "0", "0k"]) {
        assert.throws(() => backend.Config({ defaults: { targetTokens: value } }));
    }
});
