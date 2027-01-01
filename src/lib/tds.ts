export const TDS_PERCENT = 10;

/** TDS and net amount of a payment; nothing is deducted unless TDS applies. */
export function splitTds(amount: number, tdsApplicable?: boolean | null) {
  const tdsAmount = tdsApplicable ? Math.round(amount * TDS_PERCENT) / 100 : 0;
  return { tdsAmount, netAmount: Math.round((amount - tdsAmount) * 100) / 100 };
}
