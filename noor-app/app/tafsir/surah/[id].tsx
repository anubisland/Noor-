import React, { useState, useEffect, useMemo, useCallback, useRef } from 'react';
import {
  View,
  Text,
  StyleSheet,
  FlatList,
  TouchableOpacity,
  ActivityIndicator,
  TextInput,
  Modal,
  ScrollView,
} from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { useTheme } from '../../../context/ThemeContext';
import { useApp } from '../../../context/AppContext';
import { Fonts, Spacing, BorderRadius, Shadows, rtlRow, rtlAlign, rtlText, stripeBg } from '../../../constants/theme';
import Header from '../../../components/ui/Header';
import WordExportModal from '../../../components/quran/WordExportModal';
import { quranData, Ayah } from '../../../data/quran';
import { surahsMetadata } from '../../../data/metadata';
import { getTafsirForAyah } from '../../../data/tafsir';
import {
  isOnDemandSource,
  loadRemoteSurahTafsir,
  getCachedRemoteSurahTafsir,
} from '../../../services/tafsirRemote';
import { ALL_TAFSIR_SOURCES } from '../../../constants/config';
import { normalizeArabic } from '../../../services/arabicSearch';

const toArabicDigits = (num: number | string): string =>
  String(num).replace(/[0-9]/g, (d) => '٠١٢٣٤٥٦٧٨٩'[parseInt(d, 10)]);

export default function SurahTafsirScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const initialSurahId = parseInt(id || '0', 10) || 0;
  const router = useRouter();
  const { colors } = useTheme();
  const { selectedTafsirs } = useApp();

  const [activeSurahId, setActiveSurahId] = useState<number>(initialSurahId);
  const [showSurahPicker, setShowSurahPicker] = useState(false);
  const [surahSearch, setSurahSearch] = useState('');
  const [showSourcePicker, setShowSourcePicker] = useState(false);
  const [showWordExport, setShowWordExport] = useState(false);
  const [showAyahText, setShowAyahText] = useState(true);
  const [tafsirFontSize, setTafsirFontSize] = useState(17);

  // Active source tab: a specific tafsir id, or '__all__' to show all selected tafsirs together.
  const [activeSourceId, setActiveSourceId] = useState<string>(selectedTafsirs[0] || 'muyassar');
  // Temporary extra source if the user picked one outside selectedTafsirs via "تغيير التفسير".
  const [overrideSourceId, setOverrideSourceId] = useState<string | null>(null);

  const [remoteMaps, setRemoteMaps] = useState<
    Record<string, { status: 'loading' | 'ok' | 'error'; map?: Map<number, string> }>
  >({});
  const [retryTick, setRetryTick] = useState(0);

  const flatListRef = useRef<FlatList<Ayah>>(null);

  // Sync if route param changes
  useEffect(() => {
    setActiveSurahId(initialSurahId);
  }, [initialSurahId]);

  // Keep activeSourceId valid when selectedTafsirs changes
  useEffect(() => {
    if (overrideSourceId) return;
    if (activeSourceId === '__all__' && selectedTafsirs.length > 1) return;
    if (!selectedTafsirs.includes(activeSourceId)) {
      setActiveSourceId(selectedTafsirs[0] || 'muyassar');
    }
  }, [selectedTafsirs, activeSourceId, overrideSourceId]);

  const surahMeta = useMemo(
    () => surahsMetadata.find((s) => s.id === activeSurahId),
    [activeSurahId]
  );

  const surahAyahs = useMemo(
    () => quranData.find((s) => s.id === activeSurahId)?.ayahs || [],
    [activeSurahId]
  );

  // Which tafsir IDs are currently being displayed in the list
  const displayedSourceIds = useMemo(() => {
    if (overrideSourceId) return [overrideSourceId];
    if (activeSourceId === '__all__') return selectedTafsirs;
    return [activeSourceId];
  }, [overrideSourceId, activeSourceId, selectedTafsirs]);

  const displayedOnDemandKey = useMemo(
    () => displayedSourceIds.filter((sid) => isOnDemandSource(sid)).join(','),
    [displayedSourceIds]
  );

  // Load any on-demand tafsirs needed for the active surah
  useEffect(() => {
    if (activeSurahId < 1 || !displayedOnDemandKey) return;
    let cancelled = false;
    const ids = displayedOnDemandKey.split(',');
    ids.forEach((sourceId) => {
      const rkey = `${activeSurahId}:${sourceId}`;
      const cached = getCachedRemoteSurahTafsir(sourceId, activeSurahId);
      if (cached) {
        setRemoteMaps((prev) => ({ ...prev, [rkey]: { status: 'ok', map: cached } }));
        return;
      }
      setRemoteMaps((prev) => ({ ...prev, [rkey]: { status: 'loading' } }));
      loadRemoteSurahTafsir(sourceId, activeSurahId)
        .then((map) => {
          if (!cancelled) {
            setRemoteMaps((prev) => ({ ...prev, [rkey]: { status: 'ok', map } }));
          }
        })
        .catch(() => {
          if (!cancelled) {
            setRemoteMaps((prev) => ({ ...prev, [rkey]: { status: 'error' } }));
          }
        });
    });
    return () => {
      cancelled = true;
    };
  }, [activeSurahId, displayedOnDemandKey, retryTick]);

  // Pre-build offline maps per source for O(1) lookup during FlatList scrolling
  const offlineMaps = useMemo(() => {
    const result: Record<string, Map<number, string>> = {};
    if (activeSurahId < 1) return result;
    for (const sourceId of displayedSourceIds) {
      if (isOnDemandSource(sourceId)) continue;
      const map = new Map<number, string>();
      for (const a of surahAyahs) {
        const text = getTafsirForAyah(activeSurahId, a.ayahNumber, sourceId);
        if (text) map.set(a.ayahNumber, text);
      }
      result[sourceId] = map;
    }
    return result;
  }, [activeSurahId, displayedSourceIds, surahAyahs]);

  const filteredSurahs = useMemo(() => {
    if (!surahSearch.trim()) return surahsMetadata;
    const raw = surahSearch.trim();
    const q = normalizeArabic(raw).toLowerCase();
    return surahsMetadata.filter(
      (s) =>
        normalizeArabic(s.name).includes(q) ||
        s.nameEn.toLowerCase().includes(q) ||
        String(s.id).includes(raw)
    );
  }, [surahSearch]);

  const handleSelectSurah = useCallback((targetId: number) => {
    setShowSurahPicker(false);
    setSurahSearch('');
    setActiveSurahId(targetId);
    flatListRef.current?.scrollToOffset({ offset: 0, animated: false });
  }, []);

  // Check if all displayed on-demand sources are still loading or errored
  const overallOnDemandState = useMemo(() => {
    if (!displayedOnDemandKey) return 'ready' as const;
    const ids = displayedOnDemandKey.split(',');
    let anyLoading = false;
    let allError = true;
    for (const sid of ids) {
      const cached = getCachedRemoteSurahTafsir(sid, activeSurahId);
      if (cached) {
        allError = false;
        continue;
      }
      const st = remoteMaps[`${activeSurahId}:${sid}`]?.status;
      if (!st || st === 'loading') {
        anyLoading = true;
        allError = false;
      } else if (st === 'ok') {
        allError = false;
      }
    }
    if (allError && ids.length === displayedSourceIds.length) return 'error' as const;
    if (anyLoading && ids.length === displayedSourceIds.length) return 'loading' as const;
    return 'ready' as const;
  }, [displayedOnDemandKey, displayedSourceIds.length, activeSurahId, remoteMaps]);

  const activeSourceLabel = useMemo(() => {
    if (displayedSourceIds.length === 1) {
      const src = ALL_TAFSIR_SOURCES.find((s) => s.id === displayedSourceIds[0]);
      return src ? `تفسير ${src.name}` : 'التفسير';
    }
    return `التفسير المقارن (${toArabicDigits(displayedSourceIds.length)})`;
  }, [displayedSourceIds]);

  const renderAyahTafsirCard = useCallback(
    ({ item, index }: { item: Ayah; index: number }) => {
      return (
        <View
          style={[
            styles.ayahCard,
            {
              backgroundColor: stripeBg(index, colors),
              borderColor: colors.borderLight,
            },
          ]}
        >
          {/* Verse Header / Text */}
          <View style={[styles.ayahHeaderRow, { borderBottomColor: colors.borderLight }]}>
            <View style={[styles.ayahBadge, { backgroundColor: colors.primaryLight }]}>
              <Text style={[styles.ayahBadgeText, { color: colors.primary }]}>
                الآية {toArabicDigits(item.ayahNumber)}
              </Text>
            </View>
            <TouchableOpacity
              style={styles.compareLink}
              onPress={() => router.push(`/tafsir/${activeSurahId}/${item.ayahNumber}`)}
              activeOpacity={0.7}
            >
              <Text style={[styles.compareLinkText, { color: colors.secondary }]}>تفسير الآية</Text>
              <Ionicons name="chevron-back" size={14} color={colors.secondary} />
            </TouchableOpacity>
          </View>

          {showAyahText && (
            <View style={[styles.ayahTextBox, { backgroundColor: colors.primaryLight }]}>
              <Text style={[styles.ayahArabic, { color: colors.text }]}>
                {item.text}
                <Text style={[styles.ayahNumInline, { color: colors.primary }]}>
                  {' ﴿' + toArabicDigits(item.ayahNumber) + '﴾'}
                </Text>
              </Text>
            </View>
          )}

          {/* Tafsir Blocks */}
          {displayedSourceIds.map((sourceId, sIdx) => {
            const source = ALL_TAFSIR_SOURCES.find((s) => s.id === sourceId);
            if (!source) return null;

            let status: 'ok' | 'loading' | 'error' | 'empty' = 'ok';
            let text = '';

            if (isOnDemandSource(sourceId)) {
              const cached = getCachedRemoteSurahTafsir(sourceId, activeSurahId);
              if (cached) {
                const t = cached.get(item.ayahNumber);
                if (cached.has(item.ayahNumber) && t) {
                  text = t;
                } else {
                  status = 'empty';
                }
              } else {
                const state = remoteMaps[`${activeSurahId}:${sourceId}`];
                if (!state || state.status === 'loading') {
                  status = 'loading';
                } else if (state.status === 'error') {
                  status = 'error';
                } else {
                  const t = state.map?.get(item.ayahNumber);
                  if (state.map?.has(item.ayahNumber) && t) {
                    text = t;
                  } else {
                    status = 'empty';
                  }
                }
              }
            } else {
              const t = offlineMaps[sourceId]?.get(item.ayahNumber);
              if (t) {
                text = t;
              } else {
                status = 'empty';
              }
            }

            return (
              <View
                key={sourceId}
                style={[
                  styles.tafsirBlock,
                  sIdx > 0 && { borderTopWidth: 1, borderTopColor: colors.borderLight, paddingTop: Spacing.md, marginTop: Spacing.sm },
                ]}
              >
                {displayedSourceIds.length > 1 && (
                  <Text style={[styles.sourceLabel, { color: colors.secondary }]}>
                    تفسير {source.name}
                  </Text>
                )}
                {status === 'loading' ? (
                  <View style={styles.inlineState}>
                    <ActivityIndicator size="small" color={colors.primary} />
                    <Text style={[styles.inlineStateText, { color: colors.textSecondary }]}>
                      جارٍ تحميل تفسير {source.name}…
                    </Text>
                  </View>
                ) : status === 'error' ? (
                  <View style={styles.inlineState}>
                    <Text style={[styles.inlineStateText, { color: colors.textSecondary }]}>
                      تعذّر التحميل — تحقّق من الاتصال بالإنترنت
                    </Text>
                    <TouchableOpacity
                      style={[styles.retryPill, { backgroundColor: colors.primaryLight }]}
                      onPress={() => setRetryTick((t) => t + 1)}
                    >
                      <Text style={[styles.retryPillText, { color: colors.primary }]}>إعادة المحاولة</Text>
                    </TouchableOpacity>
                  </View>
                ) : status === 'empty' ? (
                  <Text style={[styles.inlineStateText, { color: colors.textSecondary }]}>
                    لا يوجد تفسير لهذه الآية في تفسير {source.name}.
                  </Text>
                ) : (
                  <Text
                    style={[
                      styles.tafsirBody,
                      {
                        color: colors.text,
                        fontSize: tafsirFontSize,
                        lineHeight: Math.round(tafsirFontSize * 1.75),
                      },
                    ]}
                  >
                    {text}
                  </Text>
                )}
              </View>
            );
          })}
        </View>
      );
    },
    [colors, showAyahText, displayedSourceIds, activeSurahId, remoteMaps, offlineMaps, tafsirFontSize, router]
  );

  // Surah Selection View (when opened with id = 0 from Home Screen)
  if (!surahMeta) {
    return (
      <View style={[styles.container, { backgroundColor: colors.background }]}>
        <Header
          title="تفسير السور"
          subtitle="اختر سورة لقراءة تفسيرها كاملًا"
          showBack
        />
        <View style={[styles.searchBox, { backgroundColor: colors.surfaceVariant, borderColor: colors.borderLight }]}>
          <Ionicons name="search-outline" size={20} color={colors.textLight} />
          <TextInput
            style={[styles.searchInput, { color: colors.text }]}
            placeholder="ابحث عن اسم السورة أو رقمها..."
            placeholderTextColor={colors.textLight}
            value={surahSearch}
            onChangeText={setSurahSearch}
            textAlign="right"
          />
          {surahSearch.length > 0 && (
            <TouchableOpacity onPress={() => setSurahSearch('')}>
              <Ionicons name="close-circle" size={18} color={colors.textLight} />
            </TouchableOpacity>
          )}
        </View>

        <FlatList
          data={filteredSurahs}
          keyExtractor={(item) => `tafsir_surah_${item.id}`}
          contentContainerStyle={styles.surahListContent}
          showsVerticalScrollIndicator={false}
          renderItem={({ item, index }) => (
            <TouchableOpacity
              style={[
                styles.surahRow,
                { backgroundColor: stripeBg(index, colors), borderColor: colors.borderLight },
              ]}
              onPress={() => handleSelectSurah(item.id)}
              activeOpacity={0.7}
            >
              <View style={[styles.surahNumCircle, { backgroundColor: colors.primaryLight }]}>
                <Text style={[styles.surahNumText, { color: colors.primary }]}>
                  {toArabicDigits(item.id)}
                </Text>
              </View>
              <View style={styles.surahRowInfo}>
                <Text style={[styles.surahRowName, { color: colors.text }]}>{item.name}</Text>
                <Text style={[styles.surahRowMeta, { color: colors.textSecondary }]}>
                  {item.revelationType === 'meccan' ? 'مكية' : 'مدنية'} • {toArabicDigits(item.versesCount)} آية • الجزء {toArabicDigits(item.juz[0])}
                </Text>
              </View>
              <Ionicons name="chevron-back" size={20} color={colors.textLight} />
            </TouchableOpacity>
          )}
        />
      </View>
    );
  }

  return (
    <View style={[styles.container, { backgroundColor: colors.background }]}>
      <Header
        title={`تفسير ${surahMeta.name}`}
        subtitle={`${activeSourceLabel} • ${toArabicDigits(surahMeta.versesCount)} آية`}
        showBack
        onBackPress={initialSurahId === 0 ? () => setActiveSurahId(0) : undefined}
        onTitlePress={() => setShowSurahPicker(true)}
        rightIcon="albums-outline"
        onRightPress={() => setShowSurahPicker(true)}
      />

      {/* Toolbar: Source Picker, Show/Hide Ayahs, Font Size */}
      <View style={[styles.toolbar, { backgroundColor: '#EAF6EE', borderBottomColor: '#C6E7D0' }]}>
        <TouchableOpacity
          style={[styles.pill, styles.pillActive]}
          onPress={() => setShowSourcePicker(true)}
        >
          <Ionicons name="book-outline" size={15} color="#1B7F5A" />
          <Text style={[styles.pillText, { color: '#1B7F5A' }]} numberOfLines={1}>
            {activeSourceLabel}
          </Text>
          <Ionicons name="chevron-down" size={14} color="#1B7F5A" />
        </TouchableOpacity>

        <TouchableOpacity
          style={[styles.pill, showAyahText ? styles.pillActive : styles.pillInactive]}
          onPress={() => setShowAyahText((v) => !v)}
        >
          <Ionicons
            name={showAyahText ? 'checkmark-circle' : 'reader-outline'}
            size={15}
            color={showAyahText ? '#1B7F5A' : '#374151'}
          />
          <Text style={[styles.pillText, { color: showAyahText ? '#1B7F5A' : '#374151' }]}>
            {showAyahText ? 'مع الآيات' : 'التفسير فقط'}
          </Text>
        </TouchableOpacity>

        <View style={styles.fontControls}>
          <TouchableOpacity
            style={styles.fontBtn}
            onPress={() => setTafsirFontSize((s) => Math.max(13, s - 2))}
          >
            <Text style={styles.fontBtnText}>أ-</Text>
          </TouchableOpacity>
          <TouchableOpacity
            style={styles.fontBtn}
            onPress={() => setTafsirFontSize((s) => Math.min(28, s + 2))}
          >
            <Text style={styles.fontBtnText}>أ+</Text>
          </TouchableOpacity>
        </View>

        <TouchableOpacity
          style={[styles.pill, styles.pillInactive]}
          onPress={() => setShowWordExport(true)}
        >
          <Ionicons name="document-attach-outline" size={15} color="#2563EB" />
          <Text style={[styles.pillText, { color: '#2563EB' }]}>Word</Text>
        </TouchableOpacity>
      </View>

      {/* Quick Source Tabs when multiple tafsirs are selected */}
      {selectedTafsirs.length > 1 && !overrideSourceId && (
        <View style={[styles.tabsBar, { backgroundColor: colors.surface, borderBottomColor: colors.borderLight }]}>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.tabsScroll}>
            {selectedTafsirs.map((tid) => {
              const src = ALL_TAFSIR_SOURCES.find((s) => s.id === tid);
              if (!src) return null;
              const isSelected = activeSourceId === tid;
              return (
                <TouchableOpacity
                  key={tid}
                  style={[
                    styles.sourceTab,
                    {
                      backgroundColor: isSelected ? colors.secondary : colors.surfaceVariant,
                      borderColor: isSelected ? colors.secondary : colors.border,
                    },
                  ]}
                  onPress={() => setActiveSourceId(tid)}
                >
                  <Text style={[styles.sourceTabText, { color: isSelected ? '#FFF' : colors.textSecondary }]}>
                    {src.name}
                  </Text>
                </TouchableOpacity>
              );
            })}
            <TouchableOpacity
              style={[
                styles.sourceTab,
                {
                  backgroundColor: activeSourceId === '__all__' ? colors.primary : colors.surfaceVariant,
                  borderColor: activeSourceId === '__all__' ? colors.primary : colors.border,
                },
              ]}
              onPress={() => setActiveSourceId('__all__')}
            >
              <Text style={[styles.sourceTabText, { color: activeSourceId === '__all__' ? '#FFF' : colors.textSecondary }]}>
                الكل (مقارنة)
              </Text>
            </TouchableOpacity>
          </ScrollView>
        </View>
      )}

      {/* Main Content */}
      {overallOnDemandState === 'loading' ? (
        <View style={styles.centerState}>
          <ActivityIndicator size="large" color={colors.primary} />
          <Text style={[styles.centerStateTitle, { color: colors.text }]}>
            جارٍ تحميل {activeSourceLabel}
          </Text>
          <Text style={[styles.centerStateSub, { color: colors.textSecondary }]}>
            سورة {surahMeta.name} ({toArabicDigits(surahMeta.versesCount)} آية) — يتطلّب اتصالًا بالإنترنت
          </Text>
        </View>
      ) : overallOnDemandState === 'error' ? (
        <View style={styles.centerState}>
          <Ionicons name="cloud-offline-outline" size={48} color={colors.textLight} />
          <Text style={[styles.centerStateTitle, { color: colors.text }]}>
            تعذّر تحميل {activeSourceLabel}
          </Text>
          <Text style={[styles.centerStateSub, { color: colors.textSecondary }]}>
            يتطلّب هذا التفسير اتصالًا بالإنترنت لتنزيل السورة. تحقّق من الاتصال ثم أعد المحاولة.
          </Text>
          <TouchableOpacity
            style={[styles.bigRetryBtn, { backgroundColor: colors.primary }]}
            onPress={() => setRetryTick((t) => t + 1)}
          >
            <Ionicons name="refresh" size={18} color="#FFF" />
            <Text style={styles.bigRetryText}>إعادة المحاولة</Text>
          </TouchableOpacity>
        </View>
      ) : (
        <FlatList
          ref={flatListRef}
          data={surahAyahs}
          keyExtractor={(a) => `${activeSurahId}_${a.ayahNumber}`}
          renderItem={renderAyahTafsirCard}
          contentContainerStyle={styles.listContent}
          initialNumToRender={10}
          maxToRenderPerBatch={15}
          windowSize={9}
          showsVerticalScrollIndicator={false}
          ListHeaderComponent={
            <View style={[styles.surahInfoBanner, { backgroundColor: colors.surfaceVariant, borderColor: colors.borderLight }]}>
              <Text style={[styles.surahBannerTitle, { color: colors.primary }]}>
                {surahMeta.name} — {activeSourceLabel}
              </Text>
              <Text style={[styles.surahBannerSub, { color: colors.textSecondary }]}>
                {surahMeta.revelationType === 'meccan' ? 'مكية' : 'مدنية'} • {toArabicDigits(surahMeta.versesCount)} آية • الجزء {toArabicDigits(surahMeta.juz[0])}
              </Text>
            </View>
          }
          ListFooterComponent={
            <View style={styles.surahNavRow}>
              {/* Next Surah on the right (→), Previous Surah on the left (←) */}
              {activeSurahId < 114 ? (
                <TouchableOpacity
                  style={[styles.surahNavBtn, { backgroundColor: colors.primaryLight }]}
                  onPress={() => handleSelectSurah(activeSurahId + 1)}
                >
                  <Ionicons name="arrow-forward" size={18} color={colors.primary} />
                  <Text style={[styles.surahNavText, { color: colors.primary }]}>
                    السورة التالية
                  </Text>
                </TouchableOpacity>
              ) : (
                <View />
              )}
              {activeSurahId > 1 ? (
                <TouchableOpacity
                  style={[styles.surahNavBtn, { backgroundColor: colors.primaryLight }]}
                  onPress={() => handleSelectSurah(activeSurahId - 1)}
                >
                  <Text style={[styles.surahNavText, { color: colors.primary }]}>
                    السورة السابقة
                  </Text>
                  <Ionicons name="arrow-back" size={18} color={colors.primary} />
                </TouchableOpacity>
              ) : (
                <View />
              )}
            </View>
          }
        />
      )}

      {/* Word Export & Share Modal */}
      <WordExportModal
        visible={showWordExport}
        onClose={() => setShowWordExport(false)}
        surahId={activeSurahId}
        defaultIncludeTafsir={true}
        initialTafsirIds={displayedSourceIds}
      />

      {/* Source Picker Modal */}
      <Modal
        visible={showSourcePicker}
        transparent
        animationType="fade"
        onRequestClose={() => setShowSourcePicker(false)}
      >
        <TouchableOpacity
          style={styles.modalOverlay}
          activeOpacity={1}
          onPress={() => setShowSourcePicker(false)}
        >
          <View style={[styles.modalCard, { backgroundColor: colors.surface }]}>
            <Text style={[styles.modalTitle, { color: colors.text }]}>اختر التفسير</Text>
            <ScrollView style={{ maxHeight: 420 }} showsVerticalScrollIndicator={false}>
              {selectedTafsirs.length > 1 && (
                <TouchableOpacity
                  style={[
                    styles.sourceOption,
                    {
                      backgroundColor:
                        !overrideSourceId && activeSourceId === '__all__'
                          ? colors.primaryLight
                          : colors.surfaceVariant,
                      borderColor:
                        !overrideSourceId && activeSourceId === '__all__'
                          ? colors.primary
                          : colors.borderLight,
                    },
                  ]}
                  onPress={() => {
                    setOverrideSourceId(null);
                    setActiveSourceId('__all__');
                    setShowSourcePicker(false);
                  }}
                >
                  <View style={styles.sourceOptionInfo}>
                    <Text style={[styles.sourceOptionName, { color: colors.primary }]}>
                      جميع التفاسير المختارة ({toArabicDigits(selectedTafsirs.length)})
                    </Text>
                    <Text style={[styles.sourceOptionDesc, { color: colors.textSecondary }]}>
                      {selectedTafsirs
                        .map((tid) => ALL_TAFSIR_SOURCES.find((s) => s.id === tid)?.name)
                        .filter(Boolean)
                        .join('، ')}
                    </Text>
                  </View>
                  <Ionicons
                    name={
                      !overrideSourceId && activeSourceId === '__all__'
                        ? 'checkmark-circle'
                        : 'ellipse-outline'
                    }
                    size={22}
                    color={colors.primary}
                  />
                </TouchableOpacity>
              )}

              {ALL_TAFSIR_SOURCES.map((src) => {
                const isCurrent =
                  displayedSourceIds.length === 1 && displayedSourceIds[0] === src.id;
                const isSelectedInApp = selectedTafsirs.includes(src.id);
                return (
                  <TouchableOpacity
                    key={src.id}
                    style={[
                      styles.sourceOption,
                      {
                        backgroundColor: isCurrent ? colors.primaryLight : colors.surface,
                        borderColor: isCurrent ? colors.primary : colors.borderLight,
                      },
                    ]}
                    onPress={() => {
                      if (isSelectedInApp) {
                        setOverrideSourceId(null);
                        setActiveSourceId(src.id);
                      } else {
                        setOverrideSourceId(src.id);
                      }
                      setShowSourcePicker(false);
                    }}
                  >
                    <View style={styles.sourceOptionInfo}>
                      <View style={styles.sourceOptionTitleRow}>
                        <Text
                          style={[
                            styles.sourceOptionName,
                            { color: isCurrent ? colors.primary : colors.text },
                          ]}
                        >
                          تفسير {src.name}
                        </Text>
                        {isSelectedInApp && (
                          <View style={[styles.selectedTag, { backgroundColor: colors.primaryLight }]}>
                            <Text style={[styles.selectedTagText, { color: colors.primary }]}>مختار</Text>
                          </View>
                        )}
                      </View>
                      <Text style={[styles.sourceOptionDesc, { color: colors.textSecondary }]} numberOfLines={1}>
                        {isOnDemandSource(src.id) ? 'عند الطلب (يتطلب إنترنت) • ' : 'مضمّن • '}
                        {src.description}
                      </Text>
                    </View>
                    <Ionicons
                      name={isCurrent ? 'checkmark-circle' : 'ellipse-outline'}
                      size={22}
                      color={isCurrent ? colors.primary : colors.textLight}
                    />
                  </TouchableOpacity>
                );
              })}
            </ScrollView>
          </View>
        </TouchableOpacity>
      </Modal>

      {/* Surah Picker Overlay */}
      {showSurahPicker && (
        <View style={styles.surahPickerOverlay}>
          <TouchableOpacity
            style={StyleSheet.absoluteFill}
            activeOpacity={1}
            onPress={() => {
              setShowSurahPicker(false);
              setSurahSearch('');
            }}
          />
          <View style={[styles.surahPickerSheet, { backgroundColor: colors.surface }]}>
            <View style={[styles.surahPickerHeader, { borderBottomColor: colors.borderLight }]}>
              <View style={{ width: 32 }} />
              <Text style={[styles.surahPickerTitle, { color: colors.primary }]}>اختر سورة للتفسير</Text>
              <TouchableOpacity
                onPress={() => {
                  setShowSurahPicker(false);
                  setSurahSearch('');
                }}
              >
                <Ionicons name="close" size={24} color={colors.textSecondary} />
              </TouchableOpacity>
            </View>
            <View style={[styles.searchBox, { backgroundColor: colors.surfaceVariant, borderColor: colors.borderLight }]}>
              <Ionicons name="search-outline" size={20} color={colors.textLight} />
              <TextInput
                style={[styles.searchInput, { color: colors.text }]}
                placeholder="ابحث عن اسم السورة أو رقمها..."
                placeholderTextColor={colors.textLight}
                value={surahSearch}
                onChangeText={setSurahSearch}
                textAlign="right"
              />
            </View>
            <FlatList
              data={filteredSurahs}
              keyExtractor={(item) => `pick_${item.id}`}
              contentContainerStyle={{ paddingHorizontal: Spacing.lg, paddingBottom: 24 }}
              renderItem={({ item, index }) => {
                const isCurrent = item.id === activeSurahId;
                return (
                  <TouchableOpacity
                    style={[
                      styles.surahRow,
                      {
                        backgroundColor: isCurrent ? '#EAF6EE' : stripeBg(index, colors),
                        borderColor: isCurrent ? '#1B7F5A' : colors.borderLight,
                        marginHorizontal: 0,
                      },
                    ]}
                    onPress={() => handleSelectSurah(item.id)}
                  >
                    <View
                      style={[
                        styles.surahNumCircle,
                        { backgroundColor: isCurrent ? '#1B7F5A' : colors.primaryLight },
                      ]}
                    >
                      <Text style={[styles.surahNumText, { color: isCurrent ? '#FFF' : colors.primary }]}>
                        {toArabicDigits(item.id)}
                      </Text>
                    </View>
                    <View style={styles.surahRowInfo}>
                      <Text style={[styles.surahRowName, { color: isCurrent ? '#1B7F5A' : colors.text }]}>
                        {item.name}
                      </Text>
                      <Text style={[styles.surahRowMeta, { color: colors.textSecondary }]}>
                        {item.revelationType === 'meccan' ? 'مكية' : 'مدنية'} • {toArabicDigits(item.versesCount)} آية
                      </Text>
                    </View>
                  </TouchableOpacity>
                );
              }}
            />
          </View>
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  toolbar: {
    flexDirection: rtlRow,
    alignItems: 'center',
    justifyContent: 'space-between',
    flexWrap: 'wrap',
    gap: 6,
    paddingHorizontal: Spacing.md,
    paddingVertical: 8,
    borderBottomWidth: 1,
  },
  pill: {
    flexDirection: rtlRow,
    alignItems: 'center',
    gap: 4,
    paddingVertical: 6,
    paddingHorizontal: 10,
    borderRadius: BorderRadius.full,
    borderWidth: 1,
  },
  pillActive: {
    backgroundColor: '#D1E7DD',
    borderColor: '#1B7F5A',
  },
  pillInactive: {
    backgroundColor: '#FFFFFF',
    borderColor: '#C6E7D0',
  },
  pillText: {
    fontSize: Fonts.sizes.xs,
    fontWeight: '700',
  },
  fontControls: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  fontBtn: {
    backgroundColor: '#FFFFFF',
    borderColor: '#C6E7D0',
    borderWidth: 1,
    paddingHorizontal: 9,
    paddingVertical: 5,
    borderRadius: BorderRadius.sm,
  },
  fontBtnText: {
    color: '#1B7F5A',
    fontSize: Fonts.sizes.sm,
    fontWeight: '700',
  },
  tabsBar: {
    borderBottomWidth: 1,
    paddingVertical: 8,
  },
  tabsScroll: {
    paddingHorizontal: Spacing.md,
    gap: Spacing.sm,
    flexDirection: rtlRow,
  },
  sourceTab: {
    paddingHorizontal: Spacing.md,
    paddingVertical: 6,
    borderRadius: BorderRadius.full,
    borderWidth: 1,
  },
  sourceTabText: {
    fontSize: Fonts.sizes.xs,
    fontWeight: '700',
  },
  listContent: {
    padding: Spacing.md,
    paddingBottom: 40,
  },
  surahInfoBanner: {
    paddingVertical: Spacing.md,
    paddingHorizontal: Spacing.lg,
    borderRadius: BorderRadius.lg,
    borderWidth: 1,
    alignItems: 'center',
    marginBottom: Spacing.md,
  },
  surahBannerTitle: {
    fontSize: Fonts.sizes.lg,
    fontWeight: '800',
    textAlign: 'center',
    writingDirection: 'rtl',
  },
  surahBannerSub: {
    fontSize: Fonts.sizes.xs,
    fontWeight: '600',
    marginTop: 4,
    textAlign: 'center',
    writingDirection: 'rtl',
  },
  ayahCard: {
    borderRadius: BorderRadius.lg,
    borderWidth: 1,
    padding: Spacing.md,
    marginBottom: Spacing.md,
    ...Shadows.sm,
  },
  ayahHeaderRow: {
    flexDirection: rtlRow,
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingBottom: Spacing.sm,
    marginBottom: Spacing.sm,
    borderBottomWidth: 1,
  },
  ayahBadge: {
    paddingHorizontal: Spacing.md,
    paddingVertical: 3,
    borderRadius: BorderRadius.full,
  },
  ayahBadgeText: {
    fontSize: Fonts.sizes.xs,
    fontWeight: '800',
  },
  compareLink: {
    flexDirection: rtlRow,
    alignItems: 'center',
    gap: 2,
  },
  compareLinkText: {
    fontSize: Fonts.sizes.xs,
    fontWeight: '700',
  },
  ayahTextBox: {
    borderRadius: BorderRadius.md,
    padding: Spacing.md,
    marginBottom: Spacing.md,
  },
  ayahArabic: {
    fontFamily: Fonts.arabic.quran,
    fontSize: 22,
    lineHeight: 44,
    textAlign: 'center',
    writingDirection: 'rtl',
  },
  ayahNumInline: {
    fontFamily: Fonts.arabic.quran,
    fontWeight: '700',
  },
  tafsirBlock: {
    paddingVertical: 2,
  },
  sourceLabel: {
    fontSize: Fonts.sizes.sm,
    fontWeight: '800',
    marginBottom: 4,
    textAlign: rtlText,
    writingDirection: 'rtl',
  },
  tafsirBody: {
    textAlign: rtlText,
    writingDirection: 'rtl',
    fontWeight: '500',
  },
  inlineState: {
    flexDirection: rtlRow,
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: Spacing.sm,
    paddingVertical: Spacing.sm,
  },
  inlineStateText: {
    fontSize: Fonts.sizes.sm,
    fontWeight: '600',
    writingDirection: 'rtl',
  },
  retryPill: {
    paddingHorizontal: Spacing.md,
    paddingVertical: 4,
    borderRadius: BorderRadius.full,
  },
  retryPillText: {
    fontSize: Fonts.sizes.xs,
    fontWeight: '700',
  },
  centerState: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: Spacing.xxl,
    gap: Spacing.md,
  },
  centerStateTitle: {
    fontSize: Fonts.sizes.lg,
    fontWeight: '800',
    textAlign: 'center',
    writingDirection: 'rtl',
  },
  centerStateSub: {
    fontSize: Fonts.sizes.sm,
    fontWeight: '600',
    textAlign: 'center',
    writingDirection: 'rtl',
    lineHeight: 22,
  },
  bigRetryBtn: {
    flexDirection: rtlRow,
    alignItems: 'center',
    gap: Spacing.sm,
    paddingHorizontal: Spacing.xl,
    paddingVertical: Spacing.md,
    borderRadius: BorderRadius.full,
    marginTop: Spacing.sm,
  },
  bigRetryText: {
    color: '#FFF',
    fontSize: Fonts.sizes.md,
    fontWeight: '700',
  },
  surahNavRow: {
    flexDirection: rtlRow,
    justifyContent: 'space-between',
    alignItems: 'center',
    marginTop: Spacing.md,
    gap: Spacing.md,
  },
  surahNavBtn: {
    flexDirection: rtlRow,
    alignItems: 'center',
    gap: Spacing.xs,
    paddingVertical: Spacing.sm,
    paddingHorizontal: Spacing.lg,
    borderRadius: BorderRadius.full,
  },
  surahNavText: {
    fontSize: Fonts.sizes.sm,
    fontWeight: '700',
  },
  searchBox: {
    flexDirection: rtlRow,
    alignItems: 'center',
    marginHorizontal: Spacing.lg,
    marginVertical: Spacing.md,
    paddingHorizontal: Spacing.md,
    height: 44,
    borderRadius: BorderRadius.lg,
    borderWidth: 1,
    gap: 8,
  },
  searchInput: {
    flex: 1,
    fontSize: Fonts.sizes.sm,
    writingDirection: 'rtl',
    textAlign: rtlText,
  },
  surahListContent: {
    paddingBottom: 32,
  },
  surahRow: {
    flexDirection: rtlRow,
    alignItems: 'center',
    paddingVertical: 11,
    paddingHorizontal: Spacing.md,
    marginHorizontal: Spacing.lg,
    marginVertical: 4,
    borderRadius: BorderRadius.lg,
    borderWidth: 1,
    gap: Spacing.md,
  },
  surahNumCircle: {
    width: 38,
    height: 38,
    borderRadius: 19,
    alignItems: 'center',
    justifyContent: 'center',
  },
  surahNumText: {
    fontSize: Fonts.sizes.sm,
    fontWeight: '800',
  },
  surahRowInfo: {
    flex: 1,
    alignItems: rtlAlign,
  },
  surahRowName: {
    fontSize: Fonts.sizes.md,
    fontWeight: '800',
    textAlign: rtlText,
    writingDirection: 'rtl',
    width: '100%',
  },
  surahRowMeta: {
    fontSize: Fonts.sizes.xs,
    fontWeight: '600',
    marginTop: 2,
    textAlign: rtlText,
    writingDirection: 'rtl',
    width: '100%',
  },
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.5)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: Spacing.lg,
  },
  modalCard: {
    width: '100%',
    maxWidth: 420,
    borderRadius: BorderRadius.xl,
    padding: Spacing.lg,
  },
  modalTitle: {
    fontSize: Fonts.sizes.lg,
    fontWeight: '800',
    textAlign: 'center',
    marginBottom: Spacing.md,
  },
  sourceOption: {
    flexDirection: rtlRow,
    alignItems: 'center',
    justifyContent: 'space-between',
    padding: Spacing.md,
    borderRadius: BorderRadius.lg,
    borderWidth: 1.5,
    marginBottom: Spacing.sm,
    gap: Spacing.sm,
  },
  sourceOptionInfo: {
    flex: 1,
    alignItems: rtlAlign,
    gap: 2,
  },
  sourceOptionTitleRow: {
    flexDirection: rtlRow,
    alignItems: 'center',
    gap: 6,
  },
  sourceOptionName: {
    fontSize: Fonts.sizes.md,
    fontWeight: '800',
    textAlign: rtlText,
    writingDirection: 'rtl',
  },
  sourceOptionDesc: {
    fontSize: 12,
    fontWeight: '600',
    textAlign: rtlText,
    writingDirection: 'rtl',
    width: '100%',
  },
  selectedTag: {
    paddingHorizontal: 6,
    paddingVertical: 1,
    borderRadius: BorderRadius.sm,
  },
  selectedTagText: {
    fontSize: 10,
    fontWeight: '700',
  },
  surahPickerOverlay: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    backgroundColor: 'rgba(0,0,0,0.5)',
    justifyContent: 'flex-end',
    zIndex: 60,
  },
  surahPickerSheet: {
    height: '82%',
    borderTopLeftRadius: BorderRadius.xl,
    borderTopRightRadius: BorderRadius.xl,
    paddingTop: Spacing.md,
    overflow: 'hidden',
  },
  surahPickerHeader: {
    flexDirection: rtlRow,
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: Spacing.lg,
    paddingBottom: Spacing.sm,
    borderBottomWidth: 1,
  },
  surahPickerTitle: {
    fontSize: Fonts.sizes.lg,
    fontWeight: '800',
  },
});
