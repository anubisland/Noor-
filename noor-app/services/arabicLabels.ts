// Arabic-Indic digits and number-agreeing count labels shared by the book-sourced sections.

export const toArabicDigits = (value: number | string): string =>
  String(value).replace(/[0-9]/g, (d) => '٠١٢٣٤٥٦٧٨٩'[Number(d)]);

/** «موضع» with Arabic number agreement: موضع واحد، موضعان، ٣–١٠ مواضع، ١١+ موضعًا. */
export function placesLabel(n: number): string {
  if (n === 1) return 'موضع واحد';
  if (n === 2) return 'موضعان';
  const rest = n % 100;
  return `${toArabicDigits(n)} ${rest >= 3 && rest <= 10 ? 'مواضع' : 'موضعًا'}`;
}
