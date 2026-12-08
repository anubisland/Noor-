import React, { useState, useEffect } from 'react';
import { View, Text, StyleSheet, ScrollView, TouchableOpacity, I18nManager, ActivityIndicator } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { useTheme } from '../../../context/ThemeContext';
import { useApp } from '../../../context/AppContext';
import {  Fonts, Spacing, BorderRadius, Shadows, rtlRow, rtlText } from '../../../constants/theme';
import Header from '../../../components/ui/Header';
import WordExportModal from '../../../components/quran/WordExportModal';
import { quranData } from '../../../data/quran';
import { surahsMetadata } from '../../../data/metadata';
import { getTafsirForAyah } from '../../../data/tafsir';
import { getRemoteTafsirText, isOnDemandSource } from '../../../services/tafsirRemote';
import { ALL_TAFSIR_SOURCES } from '../../../constants/config';
import { fetchEnglishTafsir } from '../../../services/englishTafsirService';

const toArabicDigits = (num: number): string => {
  const arabicDigits = ['٠', '١', '٢', '٣', '٤', '٥', '٦', '٧', '٨', '٩'];
  return String(num).split('').map((d) => arabicDigits[parseInt(d)] || d).join('');
};

export default function TafsirScreen() {
  const { surahId: sId, ayahId: aId } = useLocalSearchParams<{ surahId: string; ayahId: string }>();
  const surahId = parseInt(sId || '1');
  const ayahId = parseInt(aId || '1');
  const { colors } = useTheme();
  const { selectedTafsirs, selectedEnglishTafsir } = useApp();
  const router = useRouter();
  const [selectedSource, setSelectedSource] = useState<string | null>(null);
  const [viewMode, setViewMode] = useState<'tabs' | 'compare'>('tabs');
  const [enTafsir, setEnTafsir] = useState<string | null>(null);
  // Runtime-loaded tafsirs (not bundled): status + text per source, keyed by
  // surah:ayah so navigating ayahs can never flash the previous ayah's text.
  const [remote, setRemote] = useState<Record<string, { status: 'loading' | 'ok' | 'error' | 'empty'; text: string }>>({});
  const [retryTick, setRetryTick] = useState(0);
  const [showWordExport, setShowWordExport] = useState(false);

  useEffect(() => {
    fetchEnglishTafsir(surahId, ayahId, selectedEnglishTafsir).then(setEnTafsir);
  }, [surahId, ayahId, selectedEnglishTafsir]);

  const onDemandSelected = ALL_TAFSIR_SOURCES.filter(
    (s) => selectedTafsirs.includes(s.id) && isOnDemandSource(s.id)
  );
  const onDemandKey = onDemandSelected.map((s) => s.id).join(',');

  useEffect(() => {
    let cancelled = false;
    const ids = onDemandKey ? onDemandKey.split(',') : [];
    ids.forEach(async (id) => {
      const rkey = `${surahId}:${ayahId}:${id}`;
      setRemote((r) => ({ ...r, [rkey]: { status: 'loading', text: '' } }));
      try {
        const text = await getRemoteTafsirText(id, surahId, ayahId);
        if (cancelled) return;
        // null => file loaded but no entry for this ayah: explicit "empty", not blank-ok.
        setRemote((r) => ({ ...r, [rkey]: text === null ? { status: 'empty', text: '' } : { status: 'ok', text } }));
      } catch {
        if (!cancelled) setRemote((r) => ({ ...r, [rkey]: { status: 'error', text: '' } }));
      }
    });
    return () => { cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [surahId, ayahId, onDemandKey, retryTick]);

  const surahMeta = surahsMetadata.find((s) => s.id === surahId);
  const surahAyahs = quranData.find((s) => s.id === surahId)?.ayahs || [];
  const ayah = surahAyahs.find((a) => a.ayahNumber === ayahId);

  // Build selected Arabic tafsirs preserving the user's selectedTafsirs order.
  const arabicTafsirs = selectedTafsirs
    .map((tid) => {
      const source = ALL_TAFSIR_SOURCES.find((s) => s.id === tid);
      if (!source) return null;
      if (isOnDemandSource(tid)) {
        const r = remote[`${surahId}:${ayahId}:${tid}`] || { status: 'loading' as const, text: '' };
        return {
          ...source,
          kind: 'onDemand' as const,
          status: r.status,
          text: r.text,
          isEnglish: false,
        };
      }
      const text = getTafsirForAyah(surahId, ayahId, tid) || '';
      if (!text) return null;
      return {
        ...source,
        kind: 'offline' as const,
        status: 'ok' as const,
        text,
        isEnglish: false,
      };
    })
    .filter((item): item is NonNullable<typeof item> => item !== null);

  const tafsirs = [
    ...arabicTafsirs,
    ...(enTafsir ? [{
      id: `en-${selectedEnglishTafsir}`,
      name: selectedEnglishTafsir === 'jalalayn' ? 'الجلالين (إنجليزي)' : 'المختصر في التفسير (إنجليزي)',
      nameEn: selectedEnglishTafsir === 'jalalayn' ? 'Tafsir Al-Jalalayn (English)' : 'Al-Mukhtasar in Tafsir (English)',
      description: selectedEnglishTafsir === 'jalalayn' ? 'Tafsir Al-Jalalayn English translation' : 'Al-Mukhtasar fi Tafsir al-Qur\'an (English)',
      kind: 'offline' as const,
      status: 'ok' as const,
      text: enTafsir,
      isEnglish: true,
    }] : [])
  ];

  const activeSource =
    selectedSource && tafsirs.some((t) => t.id === selectedSource)
      ? selectedSource
      : (tafsirs[0]?.id ?? '');
  const activeTafsir = tafsirs.find((t) => t.id === activeSource);

  const renderBody = (t: any) => {
    if (t.kind === 'onDemand' && t.status === 'loading') {
      return (
        <View style={styles.bodyState}>
          <ActivityIndicator color={colors.secondary} />
          <Text style={[styles.bodyStateText, { color: colors.textSecondary }]}>
            جارٍ التحميل عند الطلب… (يتطلب اتصالًا بالإنترنت)
          </Text>
        </View>
      );
    }
    if (t.kind === 'onDemand' && t.status === 'error') {
      return (
        <View style={styles.bodyState}>
          <Text style={[styles.bodyStateText, { color: colors.textSecondary }]}>
            تعذّر التحميل — يتطلّب اتصالًا بالإنترنت. تحقّق من الاتصال ثم أعد المحاولة.
          </Text>
          <TouchableOpacity
            style={[styles.retryBtn, { backgroundColor: colors.primaryLight }]}
            onPress={() => setRetryTick((x) => x + 1)}
          >
            <Text style={[styles.retryBtnText, { color: colors.primary }]}>إعادة المحاولة</Text>
          </TouchableOpacity>
        </View>
      );
    }
    if (t.kind === 'onDemand' && t.status === 'empty') {
      return (
        <View style={styles.bodyState}>
          <Text style={[styles.bodyStateText, { color: colors.textSecondary }]}>
            لا يوجد تفسير لهذه الآية في هذا المصدر.
          </Text>
        </View>
      );
    }
    return (
      <Text style={[styles.tafsirText, { color: colors.text }, t.isEnglish && { textAlign: 'left', writingDirection: 'ltr' }]}>
        {t.text}
      </Text>
    );
  };

  return (
    <View style={[styles.container, { backgroundColor: colors.background }]}>
      <Header
        title="التفسير المقارن"
        subtitle={surahMeta ? `${surahMeta.name} - الآية ${toArabicDigits(ayahId)}` : ''}
        showBack
        rightIcon={viewMode === 'tabs' ? 'git-compare-outline' : 'layers-outline'}
        onRightPress={() => setViewMode(viewMode === 'tabs' ? 'compare' : 'tabs')}
      />

      <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={styles.scrollContent}>
        {/* Ayah Text */}
        {ayah && (
          <View style={[styles.ayahCard, { backgroundColor: colors.primaryLight, borderColor: colors.primary }]}>
            <Text style={[styles.ayahText, { color: colors.text }]}>{ayah.text}</Text>
            <Text style={[styles.ayahRef, { color: colors.primary }]}>
              {surahMeta?.name} - الآية {toArabicDigits(ayahId)}
            </Text>
          </View>
        )}

        {/* Full Surah Tafsir & Word Export shortcuts */}
        <View style={styles.quickActionRow}>
          <TouchableOpacity
            style={[styles.fullSurahBtn, { flex: 1, backgroundColor: colors.primaryLight, borderColor: colors.primary }]}
            onPress={() => router.push(`/tafsir/surah/${surahId}`)}
            activeOpacity={0.75}
          >
            <Ionicons name="document-text-outline" size={18} color={colors.primary} />
            <Text style={[styles.fullSurahBtnText, { color: colors.primary }]} numberOfLines={1}>
              تفسير {surahMeta?.name ?? 'السورة'} كاملة
            </Text>
          </TouchableOpacity>

          <TouchableOpacity
            style={[styles.fullSurahBtn, { backgroundColor: '#EFF6FF', borderColor: '#2563EB' }]}
            onPress={() => setShowWordExport(true)}
            activeOpacity={0.75}
          >
            <Ionicons name="document-attach-outline" size={18} color="#2563EB" />
            <Text style={[styles.fullSurahBtnText, { color: '#2563EB' }]}>
              تصدير Word
            </Text>
          </TouchableOpacity>
        </View>

        {/* View Mode Toggle */}
        <View style={[styles.viewToggle, { borderColor: colors.border }]}>
          <TouchableOpacity
            style={[styles.toggleBtn, viewMode === 'tabs' && { backgroundColor: colors.primary }]}
            onPress={() => setViewMode('tabs')}
          >
            <Text style={[styles.toggleText, { color: viewMode === 'tabs' ? '#FFF' : colors.textSecondary }]}>
              تبويب
            </Text>
          </TouchableOpacity>
          <TouchableOpacity
            style={[styles.toggleBtn, viewMode === 'compare' && { backgroundColor: colors.primary }]}
            onPress={() => setViewMode('compare')}
          >
            <Text style={[styles.toggleText, { color: viewMode === 'compare' ? '#FFF' : colors.textSecondary }]}>
              مقارنة
            </Text>
          </TouchableOpacity>
        </View>

        {tafsirs.length === 0 ? (
          <View style={[styles.tafsirCard, { backgroundColor: colors.surface }, Shadows.sm]}>
            <View style={[styles.tafsirHeader, { borderBottomColor: colors.borderLight }]}>
              <Ionicons name="book" size={20} color={colors.textLight} />
              <Text style={[styles.tafsirName, { color: colors.textLight }]}>التفسير</Text>
            </View>
            <Text style={[styles.tafsirText, { color: colors.textSecondary }]}>
              التفسير غير متوفر لهذه الآية في المصادر المختارة
            </Text>
          </View>
        ) : viewMode === 'tabs' ? (
          <>
            {/* Source Tabs */}
            <View style={styles.tabs}>
              {tafsirs.map((t) => (
                <TouchableOpacity
                  key={t.id}
                  style={[
                    styles.tab,
                    {
                      backgroundColor: activeSource === t.id ? colors.secondary : colors.surfaceVariant,
                      borderColor: activeSource === t.id ? colors.secondary : colors.border,
                    },
                  ]}
                  onPress={() => setSelectedSource(t.id)}
                >
                  <Text
                    style={[
                      styles.tabText,
                      { color: activeSource === t.id ? '#FFF' : colors.textSecondary },
                    ]}
                  >
                    {t.name}
                  </Text>
                </TouchableOpacity>
              ))}
            </View>

            {/* Active Tafsir */}
            {activeTafsir && (
              <View style={[styles.tafsirCard, { backgroundColor: colors.surface }, Shadows.sm]}>
                <View style={[styles.tafsirHeader, { borderBottomColor: colors.borderLight }]}>
                  <Ionicons name="book" size={20} color={colors.secondary} />
                  <Text style={[styles.tafsirName, { color: colors.secondary }]}>
                    تفسير {activeTafsir.name}
                  </Text>
                </View>
                {renderBody(activeTafsir)}
              </View>
            )}
          </>
        ) : (
          /* Compare Mode */
          tafsirs.map((tafsir) => (
            <View
              key={tafsir.id}
              style={[styles.tafsirCard, { backgroundColor: colors.surface }, Shadows.sm]}
            >
              <View style={[styles.tafsirHeader, { borderBottomColor: colors.borderLight }]}>
                <Ionicons name="book" size={20} color={colors.secondary} />
                <Text style={[styles.tafsirName, { color: colors.secondary }]}>
                  تفسير {tafsir.name}
                </Text>
              </View>
              {renderBody(tafsir)}
            </View>
          ))
        )}

        {/* Navigation: Next on the right (→), Previous on the left (←) */}
        <View style={styles.navigation}>
          {surahAyahs.length > ayahId ? (
            <TouchableOpacity
              style={[styles.navBtn, { backgroundColor: colors.primaryLight }]}
              onPress={() => router.push(`/tafsir/${surahId}/${ayahId + 1}`)}
            >
              <Ionicons name="arrow-forward" size={20} color={colors.primary} />
              <Text style={[styles.navText, { color: colors.primary }]}>الآية التالية</Text>
            </TouchableOpacity>
          ) : (
            <View />
          )}
          {ayahId > 1 ? (
            <TouchableOpacity
              style={[styles.navBtn, { backgroundColor: colors.primaryLight }]}
              onPress={() => router.push(`/tafsir/${surahId}/${ayahId - 1}`)}
            >
              <Text style={[styles.navText, { color: colors.primary }]}>الآية السابقة</Text>
              <Ionicons name="arrow-back" size={20} color={colors.primary} />
            </TouchableOpacity>
          ) : (
            <View />
          )}
        </View>

        <View style={{ height: 40 }} />
      </ScrollView>

      <WordExportModal
        visible={showWordExport}
        onClose={() => setShowWordExport(false)}
        surahId={surahId}
        initialFromAyah={ayahId}
        initialToAyah={ayahId}
        defaultIncludeTafsir={true}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  scrollContent: { padding: Spacing.lg },
  ayahCard: {
    padding: Spacing.xl,
    borderRadius: BorderRadius.lg,
    borderWidth: 1,
    marginBottom: Spacing.lg,
    width: '100%',
  },
  ayahText: {
    fontFamily: Fonts.arabic.quran,
    fontSize: Fonts.sizes.quran,
    textAlign: 'center',
    writingDirection: 'rtl',
    lineHeight: 48,
    marginBottom: Spacing.md,
    alignSelf: 'stretch',
  },
  ayahRef: {
    fontSize: Fonts.sizes.sm,
    fontWeight: '600',
    textAlign: 'center',
    writingDirection: 'rtl',
  },
  viewToggle: {
    flexDirection: 'row',
    borderRadius: BorderRadius.full,
    borderWidth: 1,
    overflow: 'hidden',
    marginBottom: Spacing.lg,
  },
  toggleBtn: {
    flex: 1,
    paddingVertical: Spacing.sm,
    alignItems: 'center',
  },
  toggleText: {
    fontSize: Fonts.sizes.md,
    fontWeight: '600',
  },
  tabs: {
    flexDirection: 'row',
    gap: Spacing.sm,
    marginBottom: Spacing.lg,
  },
  tab: {
    flex: 1,
    paddingVertical: Spacing.sm,
    borderRadius: BorderRadius.full,
    borderWidth: 1,
    alignItems: 'center',
  },
  tabText: {
    fontSize: Fonts.sizes.sm,
    fontWeight: '600',
  },
  tafsirCard: {
    borderRadius: BorderRadius.lg,
    overflow: 'hidden',
    marginBottom: Spacing.lg,
  },
  tafsirHeader: {
    flexDirection: rtlRow,
    alignItems: 'center',
    gap: Spacing.sm,
    padding: Spacing.md,
    borderBottomWidth: 1,
  },
  tafsirName: {
    fontSize: Fonts.sizes.md,
    fontWeight: '800',
    textAlign: rtlText,
    writingDirection: 'rtl',
  },
  tafsirText: {
    fontSize: Fonts.sizes.md,
    lineHeight: 30,
    padding: Spacing.lg,
    writingDirection: 'rtl',
    textAlign: rtlText,
    fontWeight: '600',
    color: '#111827',
  },
  bodyState: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    flexWrap: 'wrap',
    gap: Spacing.md,
    paddingVertical: Spacing.xl,
    paddingHorizontal: Spacing.lg,
  },
  bodyStateText: {
    fontSize: Fonts.sizes.sm,
    fontWeight: '600',
    textAlign: 'center',
    writingDirection: 'rtl',
  },
  retryBtn: {
    paddingHorizontal: Spacing.lg,
    paddingVertical: Spacing.sm,
    borderRadius: BorderRadius.full,
  },
  retryBtnText: {
    fontSize: Fonts.sizes.sm,
    fontWeight: '700',
  },
  quickActionRow: {
    flexDirection: rtlRow,
    alignItems: 'center',
    gap: Spacing.sm,
    marginBottom: Spacing.md,
  },
  fullSurahBtn: {
    flexDirection: rtlRow,
    alignItems: 'center',
    justifyContent: 'center',
    gap: Spacing.xs,
    paddingVertical: Spacing.sm,
    paddingHorizontal: Spacing.md,
    borderRadius: BorderRadius.lg,
    borderWidth: 1,
  },
  fullSurahBtnText: {
    fontSize: Fonts.sizes.sm,
    fontWeight: '700',
    writingDirection: 'rtl',
  },
  navigation: {
    flexDirection: rtlRow,
    justifyContent: 'space-between',
    gap: Spacing.md,
  },
  navBtn: {
    flexDirection: rtlRow,
    alignItems: 'center',
    gap: Spacing.sm,
    paddingVertical: Spacing.sm,
    paddingHorizontal: Spacing.lg,
    borderRadius: BorderRadius.full,
  },
  navText: {
    fontSize: Fonts.sizes.sm,
    fontWeight: '600',
  },
});
