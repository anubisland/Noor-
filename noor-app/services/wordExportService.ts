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
import { buildSurahDocx, DocxAyahItem, uint8ToBase64 } from './docxBuilder';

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
  title: string;
  subtitle: string;
  bismillah?: string;
  totalItems: number;
  previewItems: DocxAyahItem[];
  plainTextSummary: string;
  sizeKB: number;
}

export interface WordActionResult {
  ok: boolean;
  cancelled?: boolean;
  unsupportedWebFileShare?: boolean;
  message: string;
}

function sanitizeFileName(name: string): string {
  return name
    .replace(/[\\/:*?"<>|]/g, '')
    .replace(/\s+/g, '_')
    .trim();
}

/**
 * Prepare the editable .docx document ONCE (fetching any needed on-demand tafsirs,
 * building the .docx bytes, and on native writing it to disk so Share is instant).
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

  const bytes = buildSurahDocx({
    title,
    subtitle,
    bismillah,
    footerNote: `تم التصدير من تطبيق ${APP_CONFIG.name}`,
    items,
  });

  const prefix = options.includeTafsir ? 'تفسير_' : '';
  const rangeSlug = isFullSurah ? '' : `_${start}-${end}`;
  const filename = `${sanitizeFileName(`${prefix}${surahMeta.name}${rangeSlug}`)}.docx`;

  // Plain-text excerpt for quick sharing on desktop browsers that do not support file sharing
  const textLines: string[] = [title, subtitle, ''];
  for (const it of items.slice(0, 10)) {
    textLines.push(`— الآية ${toArabicDigits(it.ayahNumber)} —`);
    if (it.arabicText) textLines.push(`${it.arabicText} ﴿${toArabicDigits(it.ayahNumber)}﴾`);
    if (it.translation) textLines.push(it.translation);
    if (it.tafsirs) {
      for (const t of it.tafsirs) {
        textLines.push(`تفسير ${t.sourceName}: ${t.text}`);
      }
    }
    textLines.push('');
  }
  if (items.length > 10) {
    textLines.push(`(... و${toArabicDigits(items.length - 10)} آية أخرى في ملف Word)`);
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
    title,
    subtitle,
    bismillah,
    totalItems: items.length,
    previewItems: items.slice(0, 4),
    plainTextSummary: textLines.join('\n'),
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

/**
 * Share the ALREADY-PREPARED editable .docx file directly (WhatsApp, Messenger, Email, etc.).
 * NEVER triggers a duplicate download!
 * On Web, calls navigator.share synchronously inside the tap gesture so mobile browsers
 * open the native share sheet with the .docx attached.
 */
export async function sharePreparedWord(
  prepared: PreparedWordDocument
): Promise<WordActionResult> {
  if (Platform.OS === 'web') {
    if (typeof navigator !== 'undefined' && typeof File !== 'undefined' && navigator.share) {
      const file = new File([prepared.bytes as unknown as BlobPart], prepared.filename, {
        type: DOCX_MIME,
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
            message: 'تمت مشاركة ملف Word بنجاح.',
          };
        } catch (err: any) {
          if (err?.name === 'AbortError') {
            return { ok: false, cancelled: true, message: 'تم إلغاء المشاركة.' };
          }
          // Fall through to unsupported state without triggering a duplicate download
        }
      }
    }
    return {
      ok: false,
      unsupportedWebFileShare: true,
      message:
        'متصفح الكمبيوتر لا يسمح بمشاركة الملفات مباشرة — يمكنك مشاركة النص فورًا عبر واتساب أو الإيميل أدناه، أو إرفاق ملف Word الذي حمّلته.',
    };
  }

  // Native (Android / iOS): file is already written to prepared.nativeUri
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
    message: 'تم فتح نافذة المشاركة لملف Word القابل للتعديل.',
  };
}

/** Direct WhatsApp text share fallback for desktop browsers without Web File Share. */
export function shareTextViaWhatsApp(prepared: PreparedWordDocument): void {
  const url = `https://wa.me/?text=${encodeURIComponent(prepared.plainTextSummary)}`;
  Linking.openURL(url).catch(() => {});
}

/** Direct Email text share fallback for desktop browsers without Web File Share. */
export function shareTextViaEmail(prepared: PreparedWordDocument): void {
  const subject = encodeURIComponent(`${prepared.title} — ${prepared.subtitle}`);
  const body = encodeURIComponent(prepared.plainTextSummary);
  Linking.openURL(`mailto:?subject=${subject}&body=${body}`).catch(() => {});
}
