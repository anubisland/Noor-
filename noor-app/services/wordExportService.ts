import { Platform } from 'react-native';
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

export interface WordExportResult {
  ok: boolean;
  cancelled?: boolean;
  fallbackDownloaded?: boolean;
  filename?: string;
  message: string;
}

function sanitizeFileName(name: string): string {
  return name
    .replace(/[\\/:*?"<>|]/g, '')
    .replace(/\s+/g, '_')
    .trim();
}

async function generateDocxPayload(
  options: WordExportOptions
): Promise<{ bytes: Uint8Array; filename: string; title: string }> {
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

  // Translation lookup map (only when requested)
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

  const bismillah =
    options.includeAyahText && start === 1 && options.surahId !== 1 && options.surahId !== 9
      ? 'بِسْمِ ٱللَّهِ ٱلرَّحْمَٰنِ ٱلرَّحِيمِ'
      : undefined;

  const bytes = buildSurahDocx({
    title,
    subtitle: subtitleParts.join(' • '),
    bismillah,
    footerNote: `تم التصدير من تطبيق ${APP_CONFIG.name}`,
    items,
  });

  const prefix = options.includeTafsir ? 'تفسير_' : '';
  const rangeSlug = isFullSurah ? '' : `_${start}-${end}`;
  const filename = `${sanitizeFileName(`${prefix}${surahMeta.name}${rangeSlug}`)}.docx`;

  return { bytes, filename, title: `${title} (${rangeLabel})` };
}

function triggerWebDownload(bytes: Uint8Array, filename: string): void {
  const blob = new Blob([bytes as unknown as BlobPart], { type: DOCX_MIME });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  setTimeout(() => URL.revokeObjectURL(url), 4000);
}

/** Download / save an editable Word (.docx) file directly to the user's device. */
export async function downloadWordFile(
  options: WordExportOptions
): Promise<WordExportResult> {
  const { bytes, filename, title } = await generateDocxPayload(options);

  if (Platform.OS === 'web') {
    triggerWebDownload(bytes, filename);
    return {
      ok: true,
      filename,
      message: `تم تحميل ملف Word القابل للتعديل (${filename}) بنجاح.`,
    };
  }

  const base64 = uint8ToBase64(bytes);

  // Android: save directly into user-chosen folder (e.g. Downloads) as a writable .docx
  if (Platform.OS === 'android' && FileSystem.StorageAccessFramework) {
    const perms = await FileSystem.StorageAccessFramework.requestDirectoryPermissionsAsync();
    if (!perms.granted) {
      return {
        ok: false,
        cancelled: true,
        message: 'تم إلغاء اختيار مجلد الحفظ.',
      };
    }
    const baseName = filename.replace(/\.docx$/i, '');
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
      filename,
      message: `تم حفظ ملف Word القابل للتعديل (${filename}) بنجاح.`,
    };
  }

  // Fallback (iOS / other native): write to document directory and open share/save sheet
  const dir = FileSystem.documentDirectory || FileSystem.cacheDirectory || '';
  const fileUri = `${dir}${filename}`;
  await FileSystem.writeAsStringAsync(fileUri, base64, {
    encoding: FileSystem.EncodingType.Base64,
  });
  if (await Sharing.isAvailableAsync()) {
    await Sharing.shareAsync(fileUri, {
      mimeType: DOCX_MIME,
      dialogTitle: `حفظ ${title}`,
      UTI: 'org.openxmlformats.wordprocessingml.document',
    });
  }
  return {
    ok: true,
    filename,
    message: `تم تجهيز ملف Word القابل للتعديل (${filename}).`,
  };
}

/** Share an editable Word (.docx) file via WhatsApp, Messenger, Email, etc. */
export async function shareWordFile(
  options: WordExportOptions
): Promise<WordExportResult> {
  const { bytes, filename, title } = await generateDocxPayload(options);

  if (Platform.OS === 'web') {
    if (typeof navigator !== 'undefined' && typeof File !== 'undefined' && navigator.share) {
      const file = new File([bytes as unknown as BlobPart], filename, { type: DOCX_MIME });
      const canShareFiles =
        typeof navigator.canShare === 'function' && navigator.canShare({ files: [file] });
      if (canShareFiles) {
        try {
          await navigator.share({
            files: [file],
            title,
            text: `${title} — ملف Word قابل للتعديل`,
          });
          return {
            ok: true,
            filename,
            message: 'تمت مشاركة ملف Word بنجاح.',
          };
        } catch (err: any) {
          if (err?.name === 'AbortError') {
            return { ok: false, cancelled: true, message: 'تم إلغاء المشاركة.' };
          }
        }
      }
    }
    // Desktop browsers without Web File Share: download the editable .docx automatically
    triggerWebDownload(bytes, filename);
    return {
      ok: true,
      fallbackDownloaded: true,
      filename,
      message:
        'تم تحميل ملف Word القابل للتعديل (المشاركة المباشرة للملفات تعمل من متصفح الهاتف؛ يمكنك إرفاق الملف المحمّل في واتساب أو ماسنجر أو الإيميل).',
    };
  }

  // Native (Android / iOS): write editable .docx and open native share sheet
  const dir = FileSystem.documentDirectory || FileSystem.cacheDirectory || '';
  const fileUri = `${dir}${filename}`;
  const base64 = uint8ToBase64(bytes);
  await FileSystem.writeAsStringAsync(fileUri, base64, {
    encoding: FileSystem.EncodingType.Base64,
  });

  const canShare = await Sharing.isAvailableAsync();
  if (!canShare) {
    throw new Error('المشاركة غير متاحة على هذا الجهاز.');
  }

  await Sharing.shareAsync(fileUri, {
    mimeType: DOCX_MIME,
    dialogTitle: `مشاركة ${title}`,
    UTI: 'org.openxmlformats.wordprocessingml.document',
  });

  return {
    ok: true,
    filename,
    message: 'تم تجهيز ملف Word القابل للتعديل للمشاركة.',
  };
}
