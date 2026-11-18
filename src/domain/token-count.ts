/** Decimal token units; kept self-contained for the Client build's function injection. */
export function parseTokenCount(value: unknown): number {
    if (typeof value === "number") {
        if (Number.isSafeInteger(value) && value >= 0) return value;
        throw new RangeError("Expected a nonnegative safe integer token count");
    }
    if (typeof value !== "string") throw new TypeError("Expected a token count or k/m quantity");
    const match = /^(\d+)(?:\.(\d+))?\s*([km])?$/i.exec(value.trim());
    if (!match) throw new RangeError("Invalid token quantity");
    const fraction = match[2] ?? "";
    const scale = match[3]?.toLowerCase() === "k" ? 3 : match[3]?.toLowerCase() === "m" ? 6 : 0;
    // Remove insignificant zeroes before checking precision; never round fractional tokens.
    const significantFraction = fraction.replace(/0+$/, "");
    if (significantFraction.length > scale) throw new RangeError("Fractional token count");
    const digits = (match[1]! + significantFraction.padEnd(scale, "0")).replace(/^0+/, "") || "0";
    if (digits.length > 16) throw new RangeError("Token count exceeds safe integer range");
    const result = Number(digits);
    if (!Number.isSafeInteger(result))
        throw new RangeError("Token count exceeds safe integer range");
    return result;
}
