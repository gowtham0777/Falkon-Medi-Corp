/* eslint-disable @typescript-eslint/restrict-template-expressions */
const SMALL = [
  "",
  "One",
  "Two",
  "Three",
  "Four",
  "Five",
  "Six",
  "Seven",
  "Eight",
  "Nine",
  "Ten",
  "Eleven",
  "Twelve",
  "Thirteen",
  "Fourteen",
  "Fifteen",
  "Sixteen",
  "Seventeen",
  "Eighteen",
  "Nineteen"
];

const TENS = ["", "", "Twenty", "Thirty", "Forty", "Fifty", "Sixty", "Seventy", "Eighty", "Ninety"];

function toWordsBelowHundred(value: number): string {
  if (value < 20) {
    return SMALL[value] ?? "";
  }

  const tens = TENS[Math.floor(value / 10)] ?? "";
  const unit = value % 10;
  return unit ? `${tens} ${SMALL[unit]}` : tens;
}

function toWordsBelowThousand(value: number): string {
  const hundreds = Math.floor(value / 100);
  const remainder = value % 100;
  const pieces: string[] = [];

  if (hundreds) {
    pieces.push(`${SMALL[hundreds]} Hundred`);
  }

  if (remainder) {
    pieces.push(`${hundreds ? "and " : ""}${toWordsBelowHundred(remainder)}`);
  }

  return pieces.join(" ").trim();
}

export function amountToWords(amount: number): string {
  if (!Number.isFinite(amount)) {
    return "Rupees Zero Only";
  }

  const rounded = Math.max(0, Math.round(amount));
  if (rounded === 0) {
    return "Rupees Zero Only";
  }

  const crores = Math.floor(rounded / 10_000_000);
  const lakhs = Math.floor((rounded % 10_000_000) / 100_000);
  const thousands = Math.floor((rounded % 100_000) / 1_000);
  const hundreds = rounded % 1_000;
  const parts: string[] = [];

  if (crores) {
    parts.push(`${toWordsBelowThousand(crores)} Crore`);
  }

  if (lakhs) {
    parts.push(`${toWordsBelowThousand(lakhs)} Lakh`);
  }

  if (thousands) {
    parts.push(`${toWordsBelowThousand(thousands)} Thousand`);
  }

  if (hundreds) {
    parts.push(toWordsBelowThousand(hundreds));
  }

  return `Rupees ${parts.join(" ").replace(/\s+/g, " ").trim()} Only`;
}
