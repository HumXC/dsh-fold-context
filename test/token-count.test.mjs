import test from "node:test";
import assert from "node:assert/strict";
import fold from "../lib/index.js";
import { parseTokenCount } from "../lib/domain/token-count.js";
import { normalizePolicyOverrides } from "../lib/domain/settings-catalog.js";
import { selectPolicyOverrides } from "../lib/settings-config.js";

const key = "targetTokens";
test("decimal token quantities are exact and normalize across preset and profile config", () => {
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
        const policy = { compaction: { [key]: input } };
        assert.equal(normalizePolicyOverrides(policy).compaction[key], expected);
        assert.equal(fold.Config({ policy }).policy.compaction[key], expected);
        assert.equal(
            fold.Config({ policyOverrides: policy }).policyOverrides.get().compaction[key],
            expected,
        );
    }
});

test("token quantities reject malformed, fractional and unsafe values", () => {
    for (const input of [
        null,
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
        for (const field of ["policy", "policyOverrides"])
            assert.throws(
                () => fold.Config({ [field]: { compaction: { [key]: input } } }),
                String(input),
            );
    }
});

test("token window overrides inherit presets and reject zero below the window minimum", () => {
    const base = fold.Config({ policy: { compaction: { [key]: "20k" } } }).policy;
    assert.equal(selectPolicyOverrides(base, {}).compaction[key], 20000);
    assert.equal(
        selectPolicyOverrides(base, { compaction: { [key]: "2k" } }).compaction[key],
        2000,
    );
    assert.equal(parseTokenCount(0), 0);
    for (const value of [0, "0", "0k"])
        for (const field of ["policy", "policyOverrides"])
            assert.throws(() => fold.Config({ [field]: { compaction: { [key]: value } } }));
});
