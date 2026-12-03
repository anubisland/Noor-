// Arabic-Indic digits and number-agreeing count labels shared by the book-sourced sections.

export const toArabicDigits = (value: number | string): string =>
  String(value).replace(/[0-9]/g, (d) => '٠١٢٣٤٥٦٧٨٩'[Number(d)]);

interface CountWords {
  one: string;
  two: string;
  /** Plural used with 3–10. */
  few: string;
  /** Singular (accusative) used with 11+. */
  many: string;
}

/** Arabic number agreement: واحد، اثنان، ٣–١٠ جمع، ١١+ مفرد منصوب. */
function countLabel(n: number, words: CountWords): string {
  if (n === 1) return words.one;
  if (n === 2) return words.two;
  const rest = n % 100;
  return `${toArabicDigits(n)} ${rest >= 3 && rest <= 10 ? words.few : words.many}`;
}

export const placesLabel = (n: number) =>
  countLabel(n, { one: 'موضع واحد', two: 'موضعان', few: 'مواضع', many: 'موضعًا' });

export const formsLabel = (n: number) =>
  countLabel(n, { one: 'صيغة واحدة', two: 'صيغتان', few: 'صيغ', many: 'صيغة' });
