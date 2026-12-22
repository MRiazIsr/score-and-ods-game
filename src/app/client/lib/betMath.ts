/** Odds are text with two decimals, so the product is exact when counted in hundredths. */
const hundredths = (odds: string) => BigInt(odds.replace(".", ""));

function scaled(odds: string[]): { product: bigint; scale: bigint } {
    return {
        product: odds.reduce((p, o) => p * hundredths(o), BigInt(1)),
        scale: BigInt(100) ** BigInt(odds.length),
    };
}

/** Combined odds of a slip for display, rounded down to two decimals. */
export function totalOdds(odds: string[]): string {
    const { product, scale } = scaled(odds);
    const cents = (product * BigInt(100)) / scale;
    return `${cents / BigInt(100)}.${String(cents % BigInt(100)).padStart(2, "0")}`;
}

/** The same rule as settleSlip on the server. */
export function possiblePayout(stake: number, odds: string[], maxPayout: number): number {
    const { product, scale } = scaled(odds);
    const payout = (BigInt(stake) * product) / scale;
    return Math.max(stake, payout > BigInt(maxPayout) ? maxPayout : Number(payout));
}
