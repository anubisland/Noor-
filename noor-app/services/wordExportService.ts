import { Platform, Linking } from 'react-native';
import * as FileSystem from 'expo-file-system';
import * as Sharing from 'expo-sharing';
import { quranData } from '../data/quran';
import { surahsMetadata } from '../data/metadata';
import { englishTranslation } from '../data/translations/en';
import { englishBatch1 } from '../data/translations/en-batch1';
import { englishBatch2 } from '../data/translations/en-batch2';
import { englishBatch3 } from '../data/translations/en-batch3';
import { getTafsirForAyah } from '../data/tafsir';
import { isOnDemandSource, loadRemoteSurahTafsir } from './tafsirRemote';
import { ALL_TAFSIR_SOURCES, APP_CONFIG } from '../constants/config';
import { buildSurahDocx, buildSurahHtml, DocxAyahItem, DocxSurahDocument, uint8ToBase64 } from './docxBuilder';

export const DOCX_MIME =
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document';

const ALL_TRANSLATIONS = [
  ...englishTranslation,
  ...englishBatch1,
  ...englishBatch2,
  ...englishBatch3,
];

const toArabicDigits = (num: number | string): string =>
  String(num).replace(/[0-9]/g, (d) => '٠١٢٣٤٥٦٧٨٩'[parseInt(d, 10)]);

export interface WordExportOptions {
  surahId: number;
  fromAyah: number;
  toAyah: number;
  includeAyahText: boolean;
  includeTafsir: boolean;
  includeTranslation: boolean;
  tafsirSourceIds: string[];
}

export interface PreparedWordDocument {
  bytes: Uint8Array;
  base64?: string;
  nativeUri?: string;
  filename: string;
  htmlContent: string;
  htmlFilename: string;
  title: string;
  subtitle: string;
  bismillah?: string;
  totalItems: number;
  previewItems: DocxAyahItem[];
  plainTextFull: string;
  sizeKB: number;
}

export interface WordActionResult {
  ok: boolean;
  cancelled?: boolean;
  needsManualShareFallback?: boolean;
  message: string;
}

function sanitizeFileName(name: string): string {
  return name
    .replace(/[\\/:*?"<>|]/g, '')
    .replace(/\s+/g, '_')
    .trim();
}

/**
 * Prepare the editable .docx + .html + plain-text representations ONCE.
 * On native Android/iOS, pre-writes the .docx to disk so Share opens instantly.
 */
export async function prepareWordDocument(
  options: WordExportOptions
): Promise<PreparedWordDocument> {
  const surahMeta = surahsMetadata.find((s) => s.id === options.surahId);
  const surah = quranData.find((s) => s.id === options.surahId);
  if (!surahMeta || !surah) {
    throw new Error('لم يتم العثور على بيانات السورة.');
  }

  const totalAyahs = surah.ayahs.length;
  const start = Math.max(1, Math.min(options.fromAyah, totalAyahs));
  const end = Math.max(start, Math.min(options.toAyah, totalAyahs));
  const isFullSurah = start === 1 && end === totalAyahs;

  const selectedAyahs = surah.ayahs.filter(
    (a) => a.ayahNumber >= start && a.ayahNumber <= end
  );

  // Pre-load any on-demand tafsirs needed for this surah
  const remoteMaps = new Map<string, Map<number, string>>();
  const activeSourceIds = options.includeTafsir ? options.tafsirSourceIds : [];

  for (const sourceId of activeSourceIds) {
    if (isOnDemandSource(sourceId)) {
      try {
        const map = await loadRemoteSurahTafsir(sourceId, options.surahId);
        remoteMaps.set(sourceId, map);
      } catch {
        const srcName = ALL_TAFSIR_SOURCES.find((s) => s.id === sourceId)?.name || sourceId;
        throw new Error(
          `تعذّر تحميل تفسير ${srcName} — يرجى التحقق من الاتصال بالإنترنت ثم إعادة المحاولة.`
        );
      }
    }
  }

  const transMap = new Map<number, string>();
  if (options.includeTranslation) {
    for (const t of ALL_TRANSLATIONS) {
      if (t.surahId === options.surahId) {
        transMap.set(t.ayahNumber, t.text);
      }
    }
  }

  const items: DocxAyahItem[] = selectedAyahs.map((a) => {
    const tafsirs: { sourceName: string; text: string }[] = [];
    for (const sourceId of activeSourceIds) {
      const src = ALL_TAFSIR_SOURCES.find((s) => s.id === sourceId);
      if (!src) continue;
      let text: string | undefined;
      if (isOnDemandSource(sourceId)) {
        text = remoteMaps.get(sourceId)?.get(a.ayahNumber);
      } else {
        text = getTafsirForAyah(options.surahId, a.ayahNumber, sourceId);
      }
      if (text && text.trim()) {
        tafsirs.push({ sourceName: src.name, text: text.trim() });
      }
    }

    return {
      ayahNumber: a.ayahNumber,
      arabicText: options.includeAyahText ? a.text : undefined,
      translation: options.includeTranslation ? transMap.get(a.ayahNumber) : undefined,
      tafsirs: tafsirs.length > 0 ? tafsirs : undefined,
    };
  });

  const tafsirNames = activeSourceIds
    .map((id) => ALL_TAFSIR_SOURCES.find((s) => s.id === id)?.name)
    .filter(Boolean);

  const rangeLabel = isFullSurah
    ? `كاملة (${toArabicDigits(totalAyahs)} آية)`
    : start === end
    ? `الآية ${toArabicDigits(start)}`
    : `من الآية ${toArabicDigits(start)} إلى الآية ${toArabicDigits(end)}`;

  const title =
    options.includeTafsir && !options.includeAyahText
      ? `تفسير ${surahMeta.name}`
      : surahMeta.name;

  const subtitleParts = [
    surahMeta.revelationType === 'meccan' ? 'مكية' : 'مدنية',
    rangeLabel,
  ];
  if (tafsirNames.length > 0) {
    subtitleParts.push(`التفسير: ${tafsirNames.join('، ')}`);
  }
  const subtitle = subtitleParts.join(' • ');

  const bismillah =
    options.includeAyahText && start === 1 && options.surahId !== 1 && options.surahId !== 9
      ? 'بِسْمِ ٱللَّهِ ٱلرَّحْمَٰنِ ٱلرَّحِيمِ'
      : undefined;

  const docSpec: DocxSurahDocument = {
    title,
    subtitle,
    bismillah,
    footerNote: `تم التصدير من تطبيق ${APP_CONFIG.name}`,
    items,
  };

  const bytes = buildSurahDocx(docSpec);
  const htmlContent = buildSurahHtml(docSpec);

  const prefix = options.includeTafsir ? 'تفسير_' : '';
  const rangeSlug = isFullSurah ? '' : `_${start}-${end}`;
  const baseName = sanitizeFileName(`${prefix}${surahMeta.name}${rangeSlug}`);
  const filename = `${baseName}.docx`;
  const htmlFilename = `${baseName}.html`;

  // Full formatted plain text for direct text sharing
  const textLines: string[] = [title, subtitle, ''];
  if (bismillah) {
    textLines.push(bismillah, '');
  }
  for (const it of items) {
    textLines.push(`— الآية ${toArabicDigits(it.ayahNumber)} —`);
    if (it.arabicText) textLines.push(`${it.arabicText} ﴿${toArabicDigits(it.ayahNumber)}﴾`);
    if (it.translation) textLines.push(it.translation);
    if (it.tafsirs) {
      for (const t of it.tafsirs) {
        textLines.push(`تفسير ${t.sourceName}:\n${t.text}`);
      }
    }
    textLines.push('');
  }
  textLines.push(`— ${APP_CONFIG.name}`);

  let base64: string | undefined;
  let nativeUri: string | undefined;
  if (Platform.OS !== 'web') {
    base64 = uint8ToBase64(bytes);
    const dir = FileSystem.documentDirectory || FileSystem.cacheDirectory || '';
    nativeUri = `${dir}${filename}`;
    await FileSystem.writeAsStringAsync(nativeUri, base64, {
      encoding: FileSystem.EncodingType.Base64,
    });
  }

  return {
    bytes,
    base64,
    nativeUri,
    filename,
    htmlContent,
    htmlFilename,
    title,
    subtitle,
    bismillah,
    totalItems: items.length,
    previewItems: items.slice(0, 4),
    plainTextFull: textLines.join('\n'),
    sizeKB: Math.max(1, Math.round(bytes.length / 1024)),
  };
}

/** Download / save the ALREADY-PREPARED editable .docx file (no regeneration). */
export async function downloadPreparedWord(
  prepared: PreparedWordDocument
): Promise<WordActionResult> {
  if (Platform.OS === 'web') {
    const blob = new Blob([prepared.bytes as unknown as BlobPart], { type: DOCX_MIME });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = prepared.filename;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    setTimeout(() => URL.revokeObjectURL(url), 4000);
    return {
      ok: true,
      message: `تم تحميل ملف Word القابل للتعديل (${prepared.filename}) بنجاح.`,
    };
  }

  const base64 = prepared.base64 || uint8ToBase64(prepared.bytes);

  // Android: save directly to user-chosen folder (e.g. Downloads) as a writable .docx
  if (Platform.OS === 'android' && FileSystem.StorageAccessFramework) {
    const perms = await FileSystem.StorageAccessFramework.requestDirectoryPermissionsAsync();
    if (!perms.granted) {
      return { ok: false, cancelled: true, message: 'تم إلغاء اختيار مجلد الحفظ.' };
    }
    const baseName = prepared.filename.replace(/\.docx$/i, '');
    const fileUri = await FileSystem.StorageAccessFramework.createFileAsync(
      perms.directoryUri,
      baseName,
      DOCX_MIME
    );
    await FileSystem.writeAsStringAsync(fileUri, base64, {
      encoding: FileSystem.EncodingType.Base64,
    });
    return {
      ok: true,
      message: `تم حفظ ملف Word القابل للتعديل (${prepared.filename}) بنجاح.`,
    };
  }

  // iOS / fallback
  if (prepared.nativeUri && (await Sharing.isAvailableAsync())) {
    await Sharing.shareAsync(prepared.nativeUri, {
      mimeType: DOCX_MIME,
      dialogTitle: `حفظ ${prepared.title}`,
      UTI: 'org.openxmlformats.wordprocessingml.document',
    });
  }
  return {
    ok: true,
    message: `تم تجهيز ملف Word (${prepared.filename}).`,
  };
}

/** Native (Android / iOS): share the ALREADY-PREPARED editable .docx file directly. */
export async function sharePreparedWordNative(
  prepared: PreparedWordDocument
): Promise<WordActionResult> {
  let uri = prepared.nativeUri;
  if (!uri) {
    const dir = FileSystem.documentDirectory || FileSystem.cacheDirectory || '';
    uri = `${dir}${prepared.filename}`;
    const base64 = prepared.base64 || uint8ToBase64(prepared.bytes);
    await FileSystem.writeAsStringAsync(uri, base64, {
      encoding: FileSystem.EncodingType.Base64,
    });
  }

  if (!(await Sharing.isAvailableAsync())) {
    throw new Error('المشاركة غير متاحة على هذا الجهاز.');
  }

  await Sharing.shareAsync(uri, {
    mimeType: DOCX_MIME,
    dialogTitle: `مشاركة ${prepared.title}`,
    UTI: 'org.openxmlformats.wordprocessingml.document',
  });

  return {
    ok: true,
    message: 'تمت مشاركة ملف Word القابل للتعديل بنجاح.',
  };
}

/**
 * Web: share an editable HTML file (opens cleanly in Word & Google Docs and is
 * permitted by mobile Chrome/Safari Web Share API). Never forces a duplicate download.
 */
export async function sharePreparedHtmlOnWeb(
  prepared: PreparedWordDocument
): Promise<WordActionResult> {
  if (typeof navigator !== 'undefined' && typeof File !== 'undefined' && navigator.share) {
    const file = new File([prepared.htmlContent], prepared.htmlFilename, {
      type: 'text/html',
    });
    const canShareFiles =
      typeof navigator.canShare === 'function' && navigator.canShare({ files: [file] });
    if (canShareFiles) {
      try {
        await navigator.share({
          files: [file],
          title: prepared.title,
          text: `${prepared.title} — ${prepared.subtitle}`,
        });
        return {
          ok: true,
          message: 'تمت مشاركة الملف (HTML قابل للتعديل في Word) بنجاح.',
        };
      } catch (err: any) {
        if (err?.name === 'AbortError') {
          return { ok: false, cancelled: true, message: 'تم إلغاء المشاركة.' };
        }
      }
    }
  }
  return {
    ok: false,
    needsManualShareFallback: true,
    message:
      'متصفح الكمبيوتر لا يدعم مشاركة الملفات مباشرةً — يمكنك المشاركة فورًا عبر واتساب أو الإيميل أدناه، أو تحميل ملف Word.',
  };
}

/** Web: share the full formatted text directly via native Web Share API. */
export async function sharePreparedTextOnWeb(
  prepared: PreparedWordDocument
): Promise<WordActionResult> {
  if (typeof navigator !== 'undefined' && navigator.share) {
    try {
      await navigator.share({
        title: prepared.title,
        text: prepared.plainTextFull,
      });
      return {
        ok: true,
        message: 'تمت مشاركة النص بنجاح.',
      };
    } catch (err: any) {
      if (err?.name === 'AbortError') {
        return { ok: false, cancelled: true, message: 'تم إلغاء المشاركة.' };
      }
    }
  }
  return {
    ok: false,
    needsManualShareFallback: true,
    message: 'اختر وسيلة المشاركة المباشرة أدناه (واتساب أو الإيميل):',
  };
}

/** Direct WhatsApp text share fallback for desktop browsers without Web Share. */
export function shareTextViaWhatsApp(prepared: PreparedWordDocument): void {
  const text =
    prepared.plainTextFull.length > 3500
      ? `${prepared.plainTextFull.slice(0, 3500)}\n...\n(للقراءة الكاملة حمّل ملف Word)`
      : prepared.plainTextFull;
  const url = `https://wa.me/?text=${encodeURIComponent(text)}`;
  Linking.openURL(url).catch(() => {});
}

/** Direct Email text share fallback for desktop browsers without Web Share. */
export function shareTextViaEmail(prepared: PreparedWordDocument): void {
  const subject = encodeURIComponent(`${prepared.title} — ${prepared.subtitle}`);
  const body = encodeURIComponent(prepared.plainTextFull.slice(0, 4000));
  Linking.openURL(`mailto:?subject=${subject}&body=${body}`).catch(() => {});
}
