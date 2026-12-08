// Zero-dependency OOXML (.docx) generator with full Arabic RTL support.
// Works identically on Web and React Native (Android / iOS).

export interface DocxAyahItem {
  ayahNumber: number;
  arabicText?: string;
  translation?: string;
  tafsirs?: { sourceName: string; text: string }[];
}

export interface DocxSurahDocument {
  title: string;
  subtitle: string;
  bismillah?: string;
  footerNote?: string;
  items: DocxAyahItem[];
}

const toArabicDigits = (num: number | string): string =>
  String(num).replace(/[0-9]/g, (d) => '٠١٢٣٤٥٦٧٨٩'[parseInt(d, 10)]);

// Strip characters disallowed in XML 1.0 and escape XML entities.
function escapeXml(str: string): string {
  return str
    .replace(/[\x00-\x08\x0B\x0C\x0E-\x1F\x7F]/g, '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function utf8Encode(str: string): Uint8Array {
  if (typeof TextEncoder !== 'undefined') {
    return new TextEncoder().encode(str);
  }
  const bytes: number[] = [];
  for (let i = 0; i < str.length; i++) {
    let code = str.charCodeAt(i);
    if (code >= 0xd800 && code <= 0xdbff && i + 1 < str.length) {
      const next = str.charCodeAt(i + 1);
      if (next >= 0xdc00 && next <= 0xdfff) {
        code = ((code - 0xd800) << 10) + (next - 0xdc00) + 0x10000;
        i++;
      }
    }
    if (code < 0x80) {
      bytes.push(code);
    } else if (code < 0x800) {
      bytes.push(0xc0 | (code >> 6), 0x80 | (code & 0x3f));
    } else if (code < 0x10000) {
      bytes.push(0xe0 | (code >> 12), 0x80 | ((code >> 6) & 0x3f), 0x80 | (code & 0x3f));
    } else {
      bytes.push(
        0xf0 | (code >> 18),
        0x80 | ((code >> 12) & 0x3f),
        0x80 | ((code >> 6) & 0x3f),
        0x80 | (code & 0x3f)
      );
    }
  }
  return new Uint8Array(bytes);
}

const BASE64_CHARS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';

export function uint8ToBase64(bytes: Uint8Array): string {
  const parts: string[] = [];
  const len = bytes.length;
  for (let i = 0; i < len; i += 3) {
    const b0 = bytes[i];
    const b1 = i + 1 < len ? bytes[i + 1] : 0;
    const b2 = i + 2 < len ? bytes[i + 2] : 0;
    const triplet = (b0 << 16) | (b1 << 8) | b2;
    parts.push(
      BASE64_CHARS[(triplet >> 18) & 63],
      BASE64_CHARS[(triplet >> 12) & 63],
      i + 1 < len ? BASE64_CHARS[(triplet >> 6) & 63] : '=',
      i + 2 < len ? BASE64_CHARS[triplet & 63] : '='
    );
  }
  return parts.join('');
}

// Standard IEEE 802.3 CRC-32 table
const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let i = 0; i < 256; i++) {
    let c = i;
    for (let k = 0; k < 8; k++) {
      c = (c & 1) !== 0 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    table[i] = c >>> 0;
  }
  return table;
})();

function crc32(data: Uint8Array): number {
  let crc = 0xffffffff;
  for (let i = 0; i < data.length; i++) {
    crc = CRC_TABLE[(crc ^ data[i]) & 0xff] ^ (crc >>> 8);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

// Minimal Store-mode (uncompressed) ZIP packager
function buildZip(files: { name: string; data: Uint8Array }[]): Uint8Array {
  const localParts: Uint8Array[] = [];
  const centralParts: Uint8Array[] = [];
  let offset = 0;

  for (const file of files) {
    const nameBytes = utf8Encode(file.name);
    const data = file.data;
    const crc = crc32(data);
    const size = data.length;

    // Local File Header (30 bytes + name)
    const localHeader = new Uint8Array(30 + nameBytes.length);
    const lv = new DataView(localHeader.buffer);
    lv.setUint32(0, 0x04034b50, true); // signature
    lv.setUint16(4, 20, true);         // version needed
    lv.setUint16(6, 0x0800, true);     // UTF-8 flag
    lv.setUint16(8, 0, true);          // method: store
    lv.setUint16(10, 0, true);         // mod time
    lv.setUint16(12, 0x0021, true);    // mod date
    lv.setUint32(14, crc, true);
    lv.setUint32(18, size, true);
    lv.setUint32(22, size, true);
    lv.setUint16(26, nameBytes.length, true);
    lv.setUint16(28, 0, true);
    localHeader.set(nameBytes, 30);

    localParts.push(localHeader, data);

    // Central Directory Header (46 bytes + name)
    const centralHeader = new Uint8Array(46 + nameBytes.length);
    const cv = new DataView(centralHeader.buffer);
    cv.setUint32(0, 0x02014b50, true); // signature
    cv.setUint16(4, 20, true);         // version made by
    cv.setUint16(6, 20, true);         // version needed
    cv.setUint16(8, 0x0800, true);     // UTF-8 flag
    cv.setUint16(10, 0, true);         // method: store
    cv.setUint16(12, 0, true);         // mod time
    cv.setUint16(14, 0x0021, true);    // mod date
    cv.setUint32(16, crc, true);
    cv.setUint32(20, size, true);
    cv.setUint32(24, size, true);
    cv.setUint16(28, nameBytes.length, true);
    cv.setUint16(30, 0, true);         // extra len
    cv.setUint16(32, 0, true);         // comment len
    cv.setUint16(34, 0, true);         // disk number
    cv.setUint16(36, 0, true);         // internal attr
    cv.setUint32(38, 0, true);         // external attr
    cv.setUint32(42, offset, true);    // local header offset
    centralHeader.set(nameBytes, 46);

    centralParts.push(centralHeader);
    offset += localHeader.length + data.length;
  }

  let centralSize = 0;
  for (const part of centralParts) centralSize += part.length;

  // End of Central Directory Record (22 bytes)
  const eocd = new Uint8Array(22);
  const ev = new DataView(eocd.buffer);
  ev.setUint32(0, 0x06054b50, true);
  ev.setUint16(4, 0, true);
  ev.setUint16(6, 0, true);
  ev.setUint16(8, files.length, true);
  ev.setUint16(10, files.length, true);
  ev.setUint32(12, centralSize, true);
  ev.setUint32(16, offset, true);
  ev.setUint16(20, 0, true);

  const totalSize = offset + centralSize + eocd.length;
  const out = new Uint8Array(totalSize);
  let pos = 0;
  for (const part of localParts) {
    out.set(part, pos);
    pos += part.length;
  }
  for (const part of centralParts) {
    out.set(part, pos);
    pos += part.length;
  }
  out.set(eocd, pos);
  return out;
}

function rtlParagraph(
  text: string,
  opts: {
    sizeHalfPt?: number;
    bold?: boolean;
    color?: string;
    align?: 'right' | 'center' | 'left' | 'both';
    spaceBefore?: number;
    spaceAfter?: number;
    lineSpacing?: number;
    shadingFill?: string;
    borderBottomColor?: string;
    font?: string;
    ltr?: boolean;
  } = {}
): string {
  const {
    sizeHalfPt = 28, // 14pt
    bold = false,
    color = '111827',
    align = opts.ltr ? 'left' : 'right',
    spaceBefore = 0,
    spaceAfter = 120,
    lineSpacing = 340,
    shadingFill,
    borderBottomColor,
    font = opts.ltr ? 'Calibri' : 'Traditional Arabic',
    ltr = false,
  } = opts;

  const pPrParts: string[] = [];
  if (!ltr) pPrParts.push('<w:bidi/>');
  pPrParts.push(`<w:jc w:val="${align}"/>`);
  pPrParts.push(
    `<w:spacing w:before="${spaceBefore}" w:after="${spaceAfter}" w:line="${lineSpacing}" w:lineRule="auto"/>`
  );
  if (shadingFill) {
    pPrParts.push(`<w:shd w:val="clear" w:color="auto" w:fill="${shadingFill}"/>`);
  }
  if (borderBottomColor) {
    pPrParts.push(
      `<w:pBdr><w:bottom w:val="single" w:sz="6" w:space="4" w:color="${borderBottomColor}"/></w:pBdr>`
    );
  }

  const rPrParts: string[] = [
    `<w:rFonts w:ascii="${font}" w:hAnsi="${font}" w:cs="${font}"/>`,
    `<w:color w:val="${color}"/>`,
    `<w:sz w:val="${sizeHalfPt}"/>`,
    `<w:szCs w:val="${sizeHalfPt}"/>`,
  ];
  if (bold) rPrParts.push('<w:b/><w:bCs/>');
  if (!ltr) {
    rPrParts.push('<w:rtl/>');
    rPrParts.push('<w:lang w:bidi="ar-SA"/>');
  } else {
    rPrParts.push('<w:lang w:val="en-US"/>');
  }

  const safeText = escapeXml(text);
  return `<w:p><w:pPr>${pPrParts.join('')}</w:pPr><w:r><w:rPr>${rPrParts.join(
    ''
  )}</w:rPr><w:t xml:space="preserve">${safeText}</w:t></w:r></w:p>`;
}

export function buildSurahDocx(doc: DocxSurahDocument): Uint8Array {
  const bodyParts: string[] = [];

  // Title banner
  bodyParts.push(
    rtlParagraph(doc.title, {
      sizeHalfPt: 44, // 22pt
      bold: true,
      color: '0D7C5F',
      align: 'center',
      spaceBefore: 0,
      spaceAfter: 80,
      lineSpacing: 360,
      font: 'Arial',
    })
  );

  if (doc.subtitle) {
    bodyParts.push(
      rtlParagraph(doc.subtitle, {
        sizeHalfPt: 24, // 12pt
        bold: false,
        color: '4B5563',
        align: 'center',
        spaceBefore: 0,
        spaceAfter: 200,
        lineSpacing: 300,
        borderBottomColor: 'C6E7D0',
        font: 'Arial',
      })
    );
  }

  if (doc.bismillah) {
    bodyParts.push(
      rtlParagraph(doc.bismillah, {
        sizeHalfPt: 36, // 18pt
        bold: true,
        color: '0D7C5F',
        align: 'center',
        spaceBefore: 100,
        spaceAfter: 200,
        lineSpacing: 380,
        shadingFill: 'EAF6EE',
        font: 'Traditional Arabic',
      })
    );
  }

  for (const item of doc.items) {
    // Ayah header badge
    bodyParts.push(
      rtlParagraph(`الآية ${toArabicDigits(item.ayahNumber)}`, {
        sizeHalfPt: 26, // 13pt
        bold: true,
        color: '0D7C5F',
        align: 'right',
        spaceBefore: 200,
        spaceAfter: 80,
        lineSpacing: 280,
        borderBottomColor: 'E2E8F0',
        font: 'Arial',
      })
    );

    // Quranic verse text
    if (item.arabicText) {
      bodyParts.push(
        rtlParagraph(`${item.arabicText} ﴿${toArabicDigits(item.ayahNumber)}﴾`, {
          sizeHalfPt: 38, // 19pt
          bold: true,
          color: '090A0F',
          align: 'center',
          spaceBefore: 60,
          spaceAfter: 120,
          lineSpacing: 420,
          shadingFill: 'F4FBF7',
          font: 'Traditional Arabic',
        })
      );
    }

    // English translation
    if (item.translation) {
      bodyParts.push(
        rtlParagraph(item.translation, {
          sizeHalfPt: 22, // 11pt
          bold: false,
          color: '334155',
          align: 'left',
          spaceBefore: 40,
          spaceAfter: 120,
          lineSpacing: 300,
          ltr: true,
        })
      );
    }

    // Tafsir blocks
    if (item.tafsirs && item.tafsirs.length > 0) {
      for (const t of item.tafsirs) {
        bodyParts.push(
          rtlParagraph(`تفسير ${t.sourceName}:`, {
            sizeHalfPt: 26, // 13pt
            bold: true,
            color: '9A7320',
            align: 'right',
            spaceBefore: 80,
            spaceAfter: 40,
            lineSpacing: 280,
            font: 'Arial',
          })
        );

        const paragraphs = t.text
          .split(/\r?\n+/)
          .map((p) => p.trim())
          .filter(Boolean);

        for (const para of paragraphs) {
          bodyParts.push(
            rtlParagraph(para, {
              sizeHalfPt: 28, // 14pt
              bold: false,
              color: '1F2937',
              align: 'both',
              spaceBefore: 0,
              spaceAfter: 100,
              lineSpacing: 360,
              font: 'Traditional Arabic',
            })
          );
        }
      }
    }
  }

  if (doc.footerNote) {
    bodyParts.push(
      rtlParagraph(doc.footerNote, {
        sizeHalfPt: 20, // 10pt
        bold: false,
        color: '6B7280',
        align: 'center',
        spaceBefore: 240,
        spaceAfter: 0,
        lineSpacing: 260,
        font: 'Arial',
      })
    );
  }

  const contentTypesXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
  <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
  <Default Extension="xml" ContentType="application/xml"/>
  <Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>
  <Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/>
</Types>`;

  const rootRelsXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/>
</Relationships>`;

  const docRelsXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>
</Relationships>`;

  const stylesXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:styles xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
  <w:docDefaults>
    <w:rPrDefault>
      <w:rPr>
        <w:rFonts w:ascii="Traditional Arabic" w:hAnsi="Traditional Arabic" w:cs="Traditional Arabic"/>
        <w:sz w:val="28"/>
        <w:szCs w:val="28"/>
        <w:lang w:val="en-US" w:bidi="ar-SA"/>
      </w:rPr>
    </w:rPrDefault>
  </w:docDefaults>
</w:styles>`;

  const documentXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
  <w:body>
    ${bodyParts.join('\n    ')}
    <w:sectPr>
      <w:bidi/>
      <w:pgSz w:w="11906" w:h="16838"/>
      <w:pgMar w:top="1134" w:right="1134" w:bottom="1134" w:left="1134" w:header="708" w:footer="708" w:gutter="0"/>
    </w:sectPr>
  </w:body>
</w:document>`;

  return buildZip([
    { name: '[Content_Types].xml', data: utf8Encode(contentTypesXml) },
    { name: '_rels/.rels', data: utf8Encode(rootRelsXml) },
    { name: 'word/_rels/document.xml.rels', data: utf8Encode(docRelsXml) },
    { name: 'word/styles.xml', data: utf8Encode(stylesXml) },
    { name: 'word/document.xml', data: utf8Encode(documentXml) },
  ]);
}

function escapeHtml(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

/**
 * Generates a clean, self-contained RTL Arabic HTML document that opens
 * as an editable document in Microsoft Word, Google Docs, and browsers,
 * and is permitted by mobile browsers' Web Share API.
 */
export function buildSurahHtml(doc: DocxSurahDocument): string {
  const sections: string[] = [];

  sections.push(`<h1 class="title">${escapeHtml(doc.title)}</h1>`);
  if (doc.subtitle) {
    sections.push(`<p class="subtitle">${escapeHtml(doc.subtitle)}</p>`);
  }
  if (doc.bismillah) {
    sections.push(`<div class="bismillah">${escapeHtml(doc.bismillah)}</div>`);
  }

  for (const item of doc.items) {
    const parts: string[] = [];
    parts.push(`<div class="ayah-label">الآية ${toArabicDigits(item.ayahNumber)}</div>`);
    if (item.arabicText) {
      parts.push(
        `<div class="ayah-text">${escapeHtml(item.arabicText)} ﴿${toArabicDigits(
          item.ayahNumber
        )}﴾</div>`
      );
    }
    if (item.translation) {
      parts.push(`<p class="translation" dir="ltr">${escapeHtml(item.translation)}</p>`);
    }
    if (item.tafsirs && item.tafsirs.length > 0) {
      for (const t of item.tafsirs) {
        parts.push(`<div class="tafsir-source">تفسير ${escapeHtml(t.sourceName)}:</div>`);
        const paras = t.text
          .split(/\r?\n+/)
          .map((p) => p.trim())
          .filter(Boolean);
        for (const p of paras) {
          parts.push(`<p class="tafsir-body">${escapeHtml(p)}</p>`);
        }
      }
    }
    sections.push(`<section class="ayah-block">${parts.join('\n')}</section>`);
  }

  if (doc.footerNote) {
    sections.push(`<footer class="footer">${escapeHtml(doc.footerNote)}</footer>`);
  }

  return `<!DOCTYPE html>
<html lang="ar" dir="rtl">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${escapeHtml(doc.title)}</title>
  <style>
    body {
      font-family: "Traditional Arabic", "Amiri", "Segoe UI", Tahoma, Arial, sans-serif;
      direction: rtl;
      text-align: right;
      color: #111827;
      background: #ffffff;
      max-width: 820px;
      margin: 24px auto;
      padding: 0 20px 40px;
      line-height: 1.9;
      font-size: 18px;
    }
    .title {
      text-align: center;
      color: #0D7C5F;
      font-size: 28px;
      margin-bottom: 6px;
    }
    .subtitle {
      text-align: center;
      color: #4B5563;
      font-size: 15px;
      margin-top: 0;
      padding-bottom: 12px;
      border-bottom: 2px solid #C6E7D0;
    }
    .bismillah {
      text-align: center;
      color: #0D7C5F;
      background: #EAF6EE;
      padding: 10px 16px;
      border-radius: 8px;
      font-size: 22px;
      font-weight: bold;
      margin: 16px 0 20px;
    }
    .ayah-block {
      margin-bottom: 22px;
      padding-bottom: 14px;
      border-bottom: 1px solid #E5E7EB;
    }
    .ayah-label {
      color: #0D7C5F;
      font-weight: bold;
      font-size: 15px;
      margin-bottom: 6px;
    }
    .ayah-text {
      background: #F4FBF7;
      padding: 12px 16px;
      border-radius: 8px;
      text-align: center;
      font-size: 23px;
      font-weight: bold;
      color: #090A0F;
      margin-bottom: 10px;
    }
    .translation {
      direction: ltr;
      text-align: left;
      color: #334155;
      font-family: Calibri, Arial, sans-serif;
      font-size: 14px;
      line-height: 1.6;
      margin: 6px 0 10px;
    }
    .tafsir-source {
      color: #9A7320;
      font-weight: bold;
      font-size: 16px;
      margin: 8px 0 4px;
    }
    .tafsir-body {
      margin: 0 0 8px;
      text-align: justify;
      color: #1F2937;
    }
    .footer {
      text-align: center;
      color: #6B7280;
      font-size: 13px;
      margin-top: 28px;
    }
  </style>
</head>
<body>
${sections.join('\n')}
</body>
</html>`;
}
