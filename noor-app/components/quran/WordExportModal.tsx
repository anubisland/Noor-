import React, { useState, useEffect, useMemo } from 'react';
import {
  View,
  Text,
  StyleSheet,
  Modal,
  TouchableOpacity,
  TextInput,
  ScrollView,
  ActivityIndicator,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useTheme } from '../../context/ThemeContext';
import { useApp } from '../../context/AppContext';
import { BorderRadius, Fonts, Shadows, Spacing, rtlRow, rtlAlign, rtlText } from '../../constants/theme';
import { surahsMetadata } from '../../data/metadata';
import { ALL_TAFSIR_SOURCES } from '../../constants/config';
import {
  PreparedWordDocument,
  prepareWordDocument,
  downloadPreparedWord,
  sharePreparedWord,
  shareTextViaWhatsApp,
  shareTextViaEmail,
} from '../../services/wordExportService';

interface WordExportModalProps {
  visible: boolean;
  onClose: () => void;
  surahId: number;
  /** Optional initial ayah range; when omitted, defaults to the full surah. */
  initialFromAyah?: number;
  initialToAyah?: number;
  /** Whether to default التفسير toggle ON (e.g. when opened from Tafsir screens). */
  defaultIncludeTafsir?: boolean;
  /** Optional override for pre-selected tafsir IDs. */
  initialTafsirIds?: string[];
}

const toArabicDigits = (num: number | string): string =>
  String(num).replace(/[0-9]/g, (d) => '٠١٢٣٤٥٦٧٨٩'[parseInt(d, 10)]);

const normalizeDigits = (val: string): string =>
  val
    .replace(/[٠-٩]/g, (d) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d)))
    .replace(/[^0-9]/g, '');

export default function WordExportModal({
  visible,
  onClose,
  surahId,
  initialFromAyah,
  initialToAyah,
  defaultIncludeTafsir = true,
  initialTafsirIds,
}: WordExportModalProps) {
  const { colors } = useTheme();
  const { selectedTafsirs } = useApp();

  const surahMeta = useMemo(
    () => surahsMetadata.find((s) => s.id === surahId),
    [surahId]
  );
  const totalAyahs = surahMeta?.versesCount || 1;

  const isInitialRange =
    initialFromAyah != null &&
    initialToAyah != null &&
    !(initialFromAyah === 1 && initialToAyah === totalAyahs);

  const [scope, setScope] = useState<'full' | 'range'>(isInitialRange ? 'range' : 'full');
  const [fromText, setFromText] = useState(String(initialFromAyah ?? 1));
  const [toText, setToText] = useState(String(initialToAyah ?? totalAyahs));
  const [includeAyahText, setIncludeAyahText] = useState(true);
  const [includeTafsir, setIncludeTafsir] = useState(defaultIncludeTafsir);
  const [includeTranslation, setIncludeTranslation] = useState(false);
  const [chosenTafsirs, setChosenTafsirs] = useState<string[]>(
    initialTafsirIds && initialTafsirIds.length > 0 ? initialTafsirIds : selectedTafsirs
  );

  // Step 1 = configure options, Step 2 = preview prepared .docx + Share / Download directly
  const [prepared, setPrepared] = useState<PreparedWordDocument | null>(null);
  const [hasDownloaded, setHasDownloaded] = useState(false);
  const [showDesktopTextShare, setShowDesktopTextShare] = useState(false);

  const [busyAction, setBusyAction] = useState<'prepare' | 'download' | 'share' | null>(null);
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'error'; text: string } | null>(null);

  // Reset state cleanly each time the modal opens
  useEffect(() => {
    if (!visible) return;
    const hasCustomRange =
      initialFromAyah != null &&
      initialToAyah != null &&
      !(initialFromAyah === 1 && initialToAyah === totalAyahs);
    setScope(hasCustomRange ? 'range' : 'full');
    setFromText(String(initialFromAyah ?? 1));
    setToText(String(initialToAyah ?? totalAyahs));
    setIncludeAyahText(true);
    setIncludeTafsir(defaultIncludeTafsir);
    setIncludeTranslation(false);
    setChosenTafsirs(
      initialTafsirIds && initialTafsirIds.length > 0
        ? initialTafsirIds
        : selectedTafsirs.length > 0
        ? selectedTafsirs
        : ['muyassar']
    );
    setPrepared(null);
    setHasDownloaded(false);
    setShowDesktopTextShare(false);
    setFeedback(null);
    setBusyAction(null);
  }, [
    visible,
    surahId,
    totalAyahs,
    initialFromAyah,
    initialToAyah,
    defaultIncludeTafsir,
    initialTafsirIds,
    selectedTafsirs,
  ]);

  const toggleTafsirChoice = (id: string) => {
    setChosenTafsirs((prev) => {
      if (prev.includes(id)) {
        if (prev.length <= 1) return prev;
        return prev.filter((x) => x !== id);
      }
      return [...prev, id];
    });
  };

  const validateAndBuildOptions = () => {
    if (!includeAyahText && !includeTafsir && !includeTranslation) {
      setFeedback({ type: 'error', text: 'يرجى اختيار محتوى واحد على الأقل للتصدير.' });
      return null;
    }

    let fromAyah = 1;
    let toAyah = totalAyahs;
    if (scope === 'range') {
      const parsedFrom = parseInt(normalizeDigits(fromText), 10);
      const parsedTo = parseInt(normalizeDigits(toText), 10);
      if (!Number.isFinite(parsedFrom) || !Number.isFinite(parsedTo)) {
        setFeedback({ type: 'error', text: 'يرجى إدخال أرقام صحيحة للآيات.' });
        return null;
      }
      if (parsedFrom < 1 || parsedTo < 1 || parsedFrom > totalAyahs || parsedTo > totalAyahs) {
        setFeedback({
          type: 'error',
          text: `يجب أن تكون أرقام الآيات بين ١ و ${toArabicDigits(totalAyahs)}.`,
        });
        return null;
      }
      if (parsedFrom > parsedTo) {
        setFeedback({
          type: 'error',
          text: 'رقم آية البداية يجب أن يكون أصغر من أو يساوي رقم آية النهاية.',
        });
        return null;
      }
      fromAyah = parsedFrom;
      toAyah = parsedTo;
    }

    return {
      surahId,
      fromAyah,
      toAyah,
      includeAyahText,
      includeTafsir,
      includeTranslation,
      tafsirSourceIds: includeTafsir ? chosenTafsirs : [],
    };
  };

  const handlePrepare = async () => {
    setFeedback(null);
    const opts = validateAndBuildOptions();
    if (!opts) return;

    setBusyAction('prepare');
    try {
      const doc = await prepareWordDocument(opts);
      setPrepared(doc);
      setHasDownloaded(false);
      setShowDesktopTextShare(false);
    } catch (err: any) {
      setFeedback({
        type: 'error',
        text: err?.message || 'حدث خطأ أثناء تجهيز ملف Word. يرجى المحاولة مرة أخرى.',
      });
    } finally {
      setBusyAction(null);
    }
  };

  const handleSharePrepared = async () => {
    if (!prepared) return;
    setFeedback(null);
    setBusyAction('share');
    try {
      const res = await sharePreparedWord(prepared);
      if (res.ok) {
        setFeedback({ type: 'ok', text: res.message });
      } else if (res.unsupportedWebFileShare) {
        setShowDesktopTextShare(true);
        setFeedback({ type: 'error', text: res.message });
      } else if (!res.cancelled) {
        setFeedback({ type: 'error', text: res.message });
      }
    } catch (err: any) {
      setFeedback({
        type: 'error',
        text: err?.message || 'تعذّرت مشاركة الملف.',
      });
    } finally {
      setBusyAction(null);
    }
  };

  const handleDownloadPrepared = async () => {
    if (!prepared) return;
    setFeedback(null);
    setBusyAction('download');
    try {
      const res = await downloadPreparedWord(prepared);
      if (res.ok) {
        setHasDownloaded(true);
        setFeedback({ type: 'ok', text: res.message });
      } else if (!res.cancelled) {
        setFeedback({ type: 'error', text: res.message });
      }
    } catch (err: any) {
      setFeedback({
        type: 'error',
        text: err?.message || 'تعذّر حفظ ملف Word.',
      });
    } finally {
      setBusyAction(null);
    }
  };

  if (!surahMeta) return null;

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <View style={styles.overlay}>
        <TouchableOpacity style={StyleSheet.absoluteFill} activeOpacity={1} onPress={onClose} />
        <View style={[styles.card, { backgroundColor: colors.surface }]}>
          {/* Header */}
          <View style={[styles.header, { borderBottomColor: colors.borderLight }]}>
            {prepared ? (
              <TouchableOpacity
                onPress={() => {
                  setPrepared(null);
                  setFeedback(null);
                  setShowDesktopTextShare(false);
                }}
                style={styles.backToOptsBtn}
              >
                <Ionicons name="options-outline" size={18} color={colors.primary} />
                <Text style={[styles.backToOptsText, { color: colors.primary }]}>تعديل</Text>
              </TouchableOpacity>
            ) : (
              <View style={{ width: 48 }} />
            )}
            <View style={{ alignItems: 'center', flex: 1 }}>
              <Text style={[styles.title, { color: colors.primary }]}>
                {prepared ? 'معاينة ملف Word' : 'تصدير إلى ملف Word'}
              </Text>
              <Text style={[styles.subtitle, { color: colors.textSecondary }]} numberOfLines={1}>
                {prepared
                  ? `${prepared.filename} • ${toArabicDigits(prepared.sizeKB)} ك.ب`
                  : `${surahMeta.name} • ${toArabicDigits(totalAyahs)} آية`}
              </Text>
            </View>
            <TouchableOpacity onPress={onClose} style={styles.closeBtn}>
              <Ionicons name="close" size={22} color={colors.textSecondary} />
            </TouchableOpacity>
          </View>

          {!prepared ? (
            /* ================= STEP 1: OPTIONS ================= */
            <>
              <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={styles.body}>
                {/* 1. Scope: Full Surah vs Ayah Range */}
                <Text style={[styles.sectionLabel, { color: colors.text }]}>نطاق الآيات</Text>
                <View style={[styles.segmented, { borderColor: colors.border }]}>
                  <TouchableOpacity
                    style={[styles.segBtn, scope === 'full' && { backgroundColor: colors.primary }]}
                    onPress={() => setScope('full')}
                  >
                    <Text
                      style={[
                        styles.segText,
                        { color: scope === 'full' ? '#FFF' : colors.textSecondary },
                      ]}
                    >
                      السورة كاملة
                    </Text>
                  </TouchableOpacity>
                  <TouchableOpacity
                    style={[styles.segBtn, scope === 'range' && { backgroundColor: colors.primary }]}
                    onPress={() => setScope('range')}
                  >
                    <Text
                      style={[
                        styles.segText,
                        { color: scope === 'range' ? '#FFF' : colors.textSecondary },
                      ]}
                    >
                      تحديد آيات (من — إلى)
                    </Text>
                  </TouchableOpacity>
                </View>

                {scope === 'range' && (
                  <View style={styles.rangeRow}>
                    <View style={styles.rangeField}>
                      <Text style={[styles.rangeLabel, { color: colors.textSecondary }]}>من الآية</Text>
                      <TextInput
                        style={[
                          styles.rangeInput,
                          {
                            backgroundColor: colors.surfaceVariant,
                            borderColor: colors.border,
                            color: colors.text,
                          },
                        ]}
                        keyboardType="number-pad"
                        value={fromText}
                        onChangeText={(t) => setFromText(normalizeDigits(t))}
                        placeholder="1"
                        placeholderTextColor={colors.textLight}
                        textAlign="center"
                      />
                    </View>
                    <Text style={[styles.rangeDash, { color: colors.textSecondary }]}>—</Text>
                    <View style={styles.rangeField}>
                      <Text style={[styles.rangeLabel, { color: colors.textSecondary }]}>إلى الآية</Text>
                      <TextInput
                        style={[
                          styles.rangeInput,
                          {
                            backgroundColor: colors.surfaceVariant,
                            borderColor: colors.border,
                            color: colors.text,
                          },
                        ]}
                        keyboardType="number-pad"
                        value={toText}
                        onChangeText={(t) => setToText(normalizeDigits(t))}
                        placeholder={String(totalAyahs)}
                        placeholderTextColor={colors.textLight}
                        textAlign="center"
                      />
                    </View>
                  </View>
                )}

                {/* 2. Content options */}
                <Text style={[styles.sectionLabel, { color: colors.text, marginTop: Spacing.md }]}>
                  محتوى الملف
                </Text>
                <View style={styles.checkList}>
                  <TouchableOpacity
                    style={[
                      styles.checkRow,
                      {
                        backgroundColor: includeAyahText ? colors.primaryLight : colors.surfaceVariant,
                        borderColor: includeAyahText ? colors.primary : colors.borderLight,
                      },
                    ]}
                    onPress={() => setIncludeAyahText((v) => !v)}
                  >
                    <Text style={[styles.checkLabel, { color: colors.text }]}>نص الآيات القرآنية</Text>
                    <Ionicons
                      name={includeAyahText ? 'checkmark-circle' : 'ellipse-outline'}
                      size={22}
                      color={includeAyahText ? colors.primary : colors.textLight}
                    />
                  </TouchableOpacity>

                  <TouchableOpacity
                    style={[
                      styles.checkRow,
                      {
                        backgroundColor: includeTafsir ? colors.primaryLight : colors.surfaceVariant,
                        borderColor: includeTafsir ? colors.primary : colors.borderLight,
                      },
                    ]}
                    onPress={() => setIncludeTafsir((v) => !v)}
                  >
                    <Text style={[styles.checkLabel, { color: colors.text }]}>التفسير</Text>
                    <Ionicons
                      name={includeTafsir ? 'checkmark-circle' : 'ellipse-outline'}
                      size={22}
                      color={includeTafsir ? colors.primary : colors.textLight}
                    />
                  </TouchableOpacity>

                  <TouchableOpacity
                    style={[
                      styles.checkRow,
                      {
                        backgroundColor: includeTranslation
                          ? colors.primaryLight
                          : colors.surfaceVariant,
                        borderColor: includeTranslation ? colors.primary : colors.borderLight,
                      },
                    ]}
                    onPress={() => setIncludeTranslation((v) => !v)}
                  >
                    <Text style={[styles.checkLabel, { color: colors.text }]}>الترجمة الإنجليزية</Text>
                    <Ionicons
                      name={includeTranslation ? 'checkmark-circle' : 'ellipse-outline'}
                      size={22}
                      color={includeTranslation ? colors.primary : colors.textLight}
                    />
                  </TouchableOpacity>
                </View>

                {/* 3. Tafsir sources selector */}
                {includeTafsir && (
                  <>
                    <Text style={[styles.sectionLabel, { color: colors.text, marginTop: Spacing.md }]}>
                      التفاسير المضمّنة في الملف
                    </Text>
                    <View style={styles.chipsWrap}>
                      {ALL_TAFSIR_SOURCES.map((src) => {
                        const active = chosenTafsirs.includes(src.id);
                        return (
                          <TouchableOpacity
                            key={src.id}
                            style={[
                              styles.chip,
                              {
                                backgroundColor: active ? colors.secondary : colors.surfaceVariant,
                                borderColor: active ? colors.secondary : colors.border,
                              },
                            ]}
                            onPress={() => toggleTafsirChoice(src.id)}
                          >
                            <Text
                              style={[
                                styles.chipText,
                                { color: active ? '#FFF' : colors.textSecondary },
                              ]}
                            >
                              {src.name}
                            </Text>
                          </TouchableOpacity>
                        );
                      })}
                    </View>
                  </>
                )}

                {feedback && (
                  <View
                    style={[
                      styles.feedbackBox,
                      {
                        backgroundColor: feedback.type === 'ok' ? '#EAFAF1' : '#FDEDEC',
                        borderColor: feedback.type === 'ok' ? '#16A34A' : '#DC2626',
                      },
                    ]}
                  >
                    <Text
                      style={[
                        styles.feedbackText,
                        { color: feedback.type === 'ok' ? '#166534' : '#991B1B' },
                      ]}
                    >
                      {feedback.text}
                    </Text>
                  </View>
                )}
              </ScrollView>

              <View style={[styles.actions, { borderTopColor: colors.borderLight }]}>
                <TouchableOpacity
                  style={[
                    styles.actionBtn,
                    { backgroundColor: colors.primary, opacity: busyAction ? 0.7 : 1 },
                  ]}
                  disabled={busyAction !== null}
                  onPress={handlePrepare}
                >
                  {busyAction === 'prepare' ? (
                    <ActivityIndicator size="small" color="#FFF" />
                  ) : (
                    <Ionicons name="document-text-outline" size={20} color="#FFF" />
                  )}
                  <Text style={styles.actionBtnText}>
                    {busyAction === 'prepare'
                      ? 'جارٍ تجهيز ملف Word…'
                      : 'تجهيز ومعاينة ملف Word'}
                  </Text>
                </TouchableOpacity>
              </View>
            </>
          ) : (
            /* ================= STEP 2: WORD PREVIEW + DIRECT SHARE / DOWNLOAD ================= */
            <>
              <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={styles.body}>
                {/* Editable ready badge */}
                <View style={[styles.readyBar, { backgroundColor: '#EAF6EE', borderColor: '#C6E7D0' }]}>
                  <Ionicons name="checkmark-circle" size={18} color="#1B7F5A" />
                  <Text style={styles.readyBarText}>
                    الملف جاهز بصيغة Word (.docx) مفتوح وقابل للتعديل والكتابة
                  </Text>
                </View>

                {/* Word Document Paper Preview */}
                <View style={[styles.paperPreview, Shadows.sm]}>
                  <Text style={styles.paperTitle}>{prepared.title}</Text>
                  <Text style={styles.paperSubtitle}>{prepared.subtitle}</Text>
                  <View style={styles.paperDivider} />

                  {prepared.bismillah && (
                    <View style={styles.paperBismillahBox}>
                      <Text style={styles.paperBismillah}>{prepared.bismillah}</Text>
                    </View>
                  )}

                  {prepared.previewItems.map((item) => (
                    <View key={item.ayahNumber} style={styles.paperItem}>
                      <Text style={styles.paperAyahLabel}>
                        الآية {toArabicDigits(item.ayahNumber)}
                      </Text>
                      {item.arabicText && (
                        <View style={styles.paperAyahBox}>
                          <Text style={styles.paperAyahText}>
                            {item.arabicText} ﴿{toArabicDigits(item.ayahNumber)}﴾
                          </Text>
                        </View>
                      )}
                      {item.translation && (
                        <Text style={styles.paperTranslation}>{item.translation}</Text>
                      )}
                      {item.tafsirs?.map((t, idx) => (
                        <View key={idx} style={styles.paperTafsirBlock}>
                          <Text style={styles.paperTafsirSource}>تفسير {t.sourceName}:</Text>
                          <Text style={styles.paperTafsirText} numberOfLines={5}>
                            {t.text}
                          </Text>
                        </View>
                      ))}
                    </View>
                  ))}

                  {prepared.totalItems > prepared.previewItems.length && (
                    <View style={styles.paperMoreBox}>
                      <Text style={styles.paperMoreText}>
                        + {toArabicDigits(prepared.totalItems - prepared.previewItems.length)} آية أخرى داخل ملف Word الجاهز
                      </Text>
                    </View>
                  )}
                </View>

                {/* Feedback message */}
                {feedback && (
                  <View
                    style={[
                      styles.feedbackBox,
                      {
                        backgroundColor: feedback.type === 'ok' ? '#EAFAF1' : '#FEF3C7',
                        borderColor: feedback.type === 'ok' ? '#16A34A' : '#D97706',
                      },
                    ]}
                  >
                    <Text
                      style={[
                        styles.feedbackText,
                        { color: feedback.type === 'ok' ? '#166534' : '#92400E' },
                      ]}
                    >
                      {feedback.text}
                    </Text>
                  </View>
                )}

                {/* Desktop fallback quick share buttons (WhatsApp / Email) without forcing re-download */}
                {showDesktopTextShare && (
                  <View style={styles.quickShareRow}>
                    <TouchableOpacity
                      style={[styles.quickShareBtn, { backgroundColor: '#16A34A' }]}
                      onPress={() => shareTextViaWhatsApp(prepared)}
                    >
                      <Ionicons name="logo-whatsapp" size={18} color="#FFF" />
                      <Text style={styles.quickShareText}>مشاركة عبر واتساب</Text>
                    </TouchableOpacity>
                    <TouchableOpacity
                      style={[styles.quickShareBtn, { backgroundColor: '#475569' }]}
                      onPress={() => shareTextViaEmail(prepared)}
                    >
                      <Ionicons name="mail-outline" size={18} color="#FFF" />
                      <Text style={styles.quickShareText}>مشاركة عبر الإيميل</Text>
                    </TouchableOpacity>
                  </View>
                )}
              </ScrollView>

              {/* Direct Actions directly under the Word preview */}
              <View style={[styles.actions, { borderTopColor: colors.borderLight }]}>
                <TouchableOpacity
                  style={[
                    styles.actionBtn,
                    { backgroundColor: '#2563EB', opacity: busyAction ? 0.7 : 1 },
                  ]}
                  disabled={busyAction !== null}
                  onPress={handleSharePrepared}
                >
                  {busyAction === 'share' ? (
                    <ActivityIndicator size="small" color="#FFF" />
                  ) : (
                    <Ionicons name="share-social-outline" size={20} color="#FFF" />
                  )}
                  <Text style={styles.actionBtnText}>
                    مشاركة الملف مباشرة (واتساب، ماسنجر، إيميل)
                  </Text>
                </TouchableOpacity>

                <TouchableOpacity
                  style={[
                    styles.actionBtn,
                    {
                      backgroundColor: hasDownloaded ? '#16A34A' : colors.primary,
                      opacity: busyAction ? 0.7 : 1,
                    },
                  ]}
                  disabled={busyAction !== null}
                  onPress={handleDownloadPrepared}
                >
                  {busyAction === 'download' ? (
                    <ActivityIndicator size="small" color="#FFF" />
                  ) : (
                    <Ionicons
                      name={hasDownloaded ? 'checkmark-done-outline' : 'download-outline'}
                      size={20}
                      color="#FFF"
                    />
                  )}
                  <Text style={styles.actionBtnText}>
                    {hasDownloaded ? 'تم التحميل ✓ — حفظ نسخة أخرى' : 'تحميل / حفظ ملف Word (.docx)'}
                  </Text>
                </TouchableOpacity>
              </View>
            </>
          )}
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  overlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.55)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: Spacing.md,
  },
  card: {
    width: '100%',
    maxWidth: 460,
    maxHeight: '90%',
    borderRadius: BorderRadius.xl,
    overflow: 'hidden',
  },
  header: {
    flexDirection: rtlRow,
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: Spacing.md,
    paddingVertical: Spacing.md,
    borderBottomWidth: 1,
  },
  backToOptsBtn: {
    flexDirection: rtlRow,
    alignItems: 'center',
    gap: 3,
    paddingHorizontal: 6,
    paddingVertical: 4,
  },
  backToOptsText: {
    fontSize: Fonts.sizes.xs,
    fontWeight: '700',
  },
  closeBtn: {
    padding: 4,
  },
  title: {
    fontSize: Fonts.sizes.lg,
    fontWeight: '800',
    textAlign: 'center',
  },
  subtitle: {
    fontSize: Fonts.sizes.xs,
    fontWeight: '700',
    marginTop: 2,
    textAlign: 'center',
  },
  body: {
    padding: Spacing.md,
  },
  sectionLabel: {
    fontSize: Fonts.sizes.sm,
    fontWeight: '800',
    marginBottom: Spacing.xs,
    textAlign: rtlText,
    writingDirection: 'rtl',
    width: '100%',
  },
  segmented: {
    flexDirection: rtlRow,
    borderRadius: BorderRadius.full,
    borderWidth: 1,
    overflow: 'hidden',
  },
  segBtn: {
    flex: 1,
    paddingVertical: Spacing.sm,
    alignItems: 'center',
  },
  segText: {
    fontSize: Fonts.sizes.sm,
    fontWeight: '700',
  },
  rangeRow: {
    flexDirection: rtlRow,
    alignItems: 'flex-end',
    justifyContent: 'space-between',
    gap: Spacing.md,
    marginTop: Spacing.sm,
  },
  rangeField: {
    flex: 1,
    alignItems: rtlAlign,
  },
  rangeLabel: {
    fontSize: Fonts.sizes.xs,
    fontWeight: '700',
    marginBottom: 4,
  },
  rangeInput: {
    width: '100%',
    height: 42,
    borderRadius: BorderRadius.md,
    borderWidth: 1,
    fontSize: Fonts.sizes.md,
    fontWeight: '700',
  },
  rangeDash: {
    fontSize: 18,
    fontWeight: '700',
    paddingBottom: 10,
  },
  checkList: {
    gap: Spacing.xs,
  },
  checkRow: {
    flexDirection: rtlRow,
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: Spacing.md,
    paddingVertical: 10,
    borderRadius: BorderRadius.md,
    borderWidth: 1,
  },
  checkLabel: {
    fontSize: Fonts.sizes.sm,
    fontWeight: '700',
    writingDirection: 'rtl',
  },
  chipsWrap: {
    flexDirection: rtlRow,
    flexWrap: 'wrap',
    gap: Spacing.xs,
  },
  chip: {
    paddingHorizontal: Spacing.md,
    paddingVertical: 6,
    borderRadius: BorderRadius.full,
    borderWidth: 1,
  },
  chipText: {
    fontSize: Fonts.sizes.xs,
    fontWeight: '700',
  },
  readyBar: {
    flexDirection: rtlRow,
    alignItems: 'center',
    gap: Spacing.xs,
    paddingHorizontal: Spacing.md,
    paddingVertical: 8,
    borderRadius: BorderRadius.md,
    borderWidth: 1,
    marginBottom: Spacing.sm,
  },
  readyBarText: {
    flex: 1,
    fontSize: 12,
    fontWeight: '700',
    color: '#1B7F5A',
    textAlign: rtlText,
    writingDirection: 'rtl',
  },
  paperPreview: {
    backgroundColor: '#FFFFFF',
    borderRadius: BorderRadius.md,
    borderWidth: 1,
    borderColor: '#D1D5DB',
    padding: Spacing.md,
  },
  paperTitle: {
    fontSize: 18,
    fontWeight: '800',
    color: '#0D7C5F',
    textAlign: 'center',
    writingDirection: 'rtl',
  },
  paperSubtitle: {
    fontSize: 12,
    fontWeight: '600',
    color: '#4B5563',
    textAlign: 'center',
    writingDirection: 'rtl',
    marginTop: 2,
  },
  paperDivider: {
    height: 1,
    backgroundColor: '#C6E7D0',
    marginVertical: Spacing.sm,
  },
  paperBismillahBox: {
    backgroundColor: '#EAF6EE',
    borderRadius: BorderRadius.sm,
    paddingVertical: 6,
    paddingHorizontal: Spacing.sm,
    marginBottom: Spacing.sm,
  },
  paperBismillah: {
    fontFamily: Fonts.arabic.quran,
    fontSize: 16,
    color: '#0D7C5F',
    textAlign: 'center',
    writingDirection: 'rtl',
  },
  paperItem: {
    marginBottom: Spacing.md,
  },
  paperAyahLabel: {
    fontSize: 12,
    fontWeight: '800',
    color: '#0D7C5F',
    textAlign: rtlText,
    writingDirection: 'rtl',
    marginBottom: 4,
  },
  paperAyahBox: {
    backgroundColor: '#F4FBF7',
    borderRadius: BorderRadius.sm,
    padding: Spacing.sm,
    marginBottom: 6,
  },
  paperAyahText: {
    fontFamily: Fonts.arabic.quran,
    fontSize: 16,
    lineHeight: 30,
    color: '#090A0F',
    textAlign: 'center',
    writingDirection: 'rtl',
  },
  paperTranslation: {
    fontSize: 12,
    lineHeight: 18,
    color: '#334155',
    textAlign: 'left',
    writingDirection: 'ltr',
    marginBottom: 6,
  },
  paperTafsirBlock: {
    marginTop: 4,
  },
  paperTafsirSource: {
    fontSize: 12,
    fontWeight: '800',
    color: '#9A7320',
    textAlign: rtlText,
    writingDirection: 'rtl',
    marginBottom: 2,
  },
  paperTafsirText: {
    fontSize: 13,
    lineHeight: 22,
    color: '#1F2937',
    textAlign: rtlText,
    writingDirection: 'rtl',
  },
  paperMoreBox: {
    backgroundColor: '#F3F4F6',
    borderRadius: BorderRadius.sm,
    paddingVertical: 6,
    paddingHorizontal: Spacing.sm,
    alignItems: 'center',
  },
  paperMoreText: {
    fontSize: 12,
    fontWeight: '700',
    color: '#4B5563',
    writingDirection: 'rtl',
  },
  quickShareRow: {
    flexDirection: rtlRow,
    gap: Spacing.sm,
    marginTop: Spacing.sm,
  },
  quickShareBtn: {
    flex: 1,
    flexDirection: rtlRow,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 10,
    borderRadius: BorderRadius.md,
  },
  quickShareText: {
    color: '#FFF',
    fontSize: Fonts.sizes.xs,
    fontWeight: '700',
  },
  feedbackBox: {
    marginTop: Spacing.sm,
    padding: Spacing.sm,
    borderRadius: BorderRadius.md,
    borderWidth: 1,
  },
  feedbackText: {
    fontSize: Fonts.sizes.xs,
    fontWeight: '700',
    textAlign: rtlText,
    writingDirection: 'rtl',
    lineHeight: 20,
  },
  actions: {
    padding: Spacing.md,
    borderTopWidth: 1,
    gap: Spacing.sm,
  },
  actionBtn: {
    flexDirection: rtlRow,
    alignItems: 'center',
    justifyContent: 'center',
    gap: Spacing.sm,
    paddingVertical: 12,
    borderRadius: BorderRadius.lg,
  },
  actionBtnText: {
    color: '#FFF',
    fontSize: Fonts.sizes.sm,
    fontWeight: '800',
  },
});
