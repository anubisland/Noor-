import React, { useState, useMemo, useCallback } from 'react';
import {
  View,
  Text,
  StyleSheet,
  FlatList,
  ScrollView,
  TouchableOpacity,
  Modal,
  TextInput,
  Dimensions,
  Platform,
  I18nManager,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useTheme } from '../../context/ThemeContext';
import {  Fonts, Spacing, BorderRadius, Shadows, rtlRow, rtlAlign, rtlText, stripeBg } from '../../constants/theme';
import Header from '../../components/ui/Header';
import { mutashabihatData, MutashabihatGroup } from '../../data/mutashabihat';
import { mutashabihatByAyah } from '../../data/mutashabihat-from-waqar';
import { mutashabihatKaramaniEvidence } from '../../data/mutashabihat-book-evidence';
import { quranData } from '../../data/quran';
import { surahsMetadata } from '../../data/metadata';
import { audioService } from '../../services/audioService';
import { findOriginalRanges, normalizeArabic, normalizeWithMap } from '../../services/arabicSearch';

const { width } = Dimensions.get('window');

type MainTab = 'comprehensive' | 'thematic';
type ThematicLevel = 'all' | 'surah' | 'juz' | 'quran';
type ThematicBookFilter = 'all' | 'witnessed' | 'review';

// A thematic group counts as "witnessed" only when it has a documented Karamani
// text-evidence entry (see data/mutashabihat-book-evidence.ts). Anything else is a
// review candidate — it is NOT a witness claim and is never presented as one.
const hasKaramaniWitness = (id: string): boolean => Boolean(mutashabihatKaramaniEvidence[id]);

const toArabicDigits = (num: number | string): string => {
  const arabicDigits = ['٠', '١', '٢', '٣', '٤', '٥', '٦', '٧', '٨', '٩'];
  return String(num).replace(/[0-9]/g, (d) => arabicDigits[parseInt(d, 10)]);
};

const getAyahObj = (surahId: number, ayahNumber: number) => {
  const surah = quranData.find((s) => s.id === surahId);
  return surah?.ayahs.find((a) => a.ayahNumber === ayahNumber);
};

const getAyahText = (surahId: number, ayahNumber: number): string => {
  return getAyahObj(surahId, ayahNumber)?.text || '';
};

const mergeOriginalRanges = (ranges: Array<[number, number]>): Array<[number, number]> => {
  const sorted = [...ranges].sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const merged: Array<[number, number]> = [];
  for (const range of sorted) {
    const last = merged[merged.length - 1];
    if (last && range[0] <= last[1]) {
      last[1] = Math.max(last[1], range[1]);
    } else {
      merged.push([range[0], range[1]]);
    }
  }
  return merged;
};

const buildHighlightedSegments = (text: string, highlights: string[]) => {
  if (!text || !highlights?.length) return [{ text, highlighted: false }];
  const { normalized, map } = normalizeWithMap(text);
  const ranges: Array<[number, number]> = [];
  highlights.forEach((word) => {
    const normalizedWord = normalizeArabic(word);
    if (normalizedWord) ranges.push(...findOriginalRanges(normalized, map, normalizedWord));
  });
  if (ranges.length === 0) return [{ text, highlighted: false }];

  const segments: { text: string; highlighted: boolean }[] = [];
  let cursor = 0;
  mergeOriginalRanges(ranges).forEach(([start, end]) => {
    if (start >= end || start > text.length) return;
    const safeStart = Math.max(cursor, start);
    const safeEnd = Math.min(text.length, end);
    if (safeStart > cursor) segments.push({ text: text.slice(cursor, safeStart), highlighted: false });
    if (safeEnd > safeStart) segments.push({ text: text.slice(safeStart, safeEnd), highlighted: true });
    cursor = Math.max(cursor, safeEnd);
  });
  if (cursor < text.length) segments.push({ text: text.slice(cursor), highlighted: false });
  return segments;
};

const formatBookPages = (pages: number[]): string => {
  const unique = Array.from(new Set(pages)).filter((p) => Number.isFinite(p)).sort((a, b) => a - b);
  if (!unique.length) return '';
  const shown = unique.slice(0, 12).map(toArabicDigits);
  return `${shown.join('، ')}${unique.length > 12 ? '…' : ''}`;
};

const formatSurahName = (name: string): string => {
  if (!name) return '';
  if (name.startsWith('سورة') || name.startsWith('سُورَة')) return name;
  return `سورة ${name}`;
};

export default function MutashabihatScreen() {
  const { colors } = useTheme();
  const [activeTab, setActiveTab] = useState<MainTab>('comprehensive');

  // --- COMPREHENSIVE TAB STATE ---
  const [selectedWaqarSurahId, setSelectedWaqarSurahId] = useState<number>(2); // Default to Al-Baqarah
  const [showSurahModal, setShowSurahModal] = useState<boolean>(false);
  const [surahFilterQuery, setSurahFilterQuery] = useState<string>('');
  const [expandedWaqarAyah, setExpandedWaqarAyah] = useState<number | null>(null);

  // --- THEMATIC TAB STATE (55 groups) ---
  const [selectedThematicLevel, setSelectedThematicLevel] = useState<ThematicLevel>('all');
  const [thematicBookFilter, setThematicBookFilter] = useState<ThematicBookFilter>('all');
  const [expandedThematicGroup, setExpandedThematicGroup] = useState<string | null>(null);

  // Audio Play helper
  const handlePlayAyah = useCallback((surahId: number, ayahNumber: number) => {
    const ayah = getAyahObj(surahId, ayahNumber);
    if (ayah) {
      audioService.playAyah(ayah.id);
    }
  }, []);

  // --- COMPREHENSIVE DATA PREPARATION ---
  // Precompute mutashabihat counts per surah
  const surahCountsMap = useMemo(() => {
    const map = new Map<number, number>();
    Object.keys(mutashabihatByAyah).forEach((key) => {
      const sId = parseInt(key.split(':')[0], 10);
      map.set(sId, (map.get(sId) || 0) + 1);
    });
    return map;
  }, []);

  const currentWaqarSurahMeta = useMemo(() => {
    return surahsMetadata.find((s) => s.id === selectedWaqarSurahId) || surahsMetadata[1];
  }, [selectedWaqarSurahId]);

  const filteredSurahsList = useMemo(() => {
    if (!surahFilterQuery.trim()) return surahsMetadata;
    const q = surahFilterQuery.trim().toLowerCase();
    return surahsMetadata.filter(
      (s) =>
        s.name.includes(q) ||
        s.nameEn.toLowerCase().includes(q) ||
        s.id.toString() === q
    );
  }, [surahFilterQuery]);

  const currentSurahWaqarItems = useMemo(() => {
    const prefix = `${selectedWaqarSurahId}:`;
    const items: {
      sourceSurahId: number;
      sourceAyahNum: number;
      sourceAyahText: string;
      sourceAyahId: number;
      muts: {
        surahId: number;
        surahName: string;
        ayahNumber: number;
        ayahText: string;
        globalAyahId: number;
      }[];
    }[] = [];

    Object.entries(mutashabihatByAyah).forEach(([key, groups]) => {
      if (key.startsWith(prefix)) {
        const aNum = parseInt(key.split(':')[1], 10);
        const sAyah = getAyahObj(selectedWaqarSurahId, aNum);
        const flatMuts: {
          surahId: number;
          surahName: string;
          ayahNumber: number;
          ayahText: string;
          globalAyahId: number;
        }[] = [];

        groups.forEach((subgroup) => {
          subgroup.forEach((m) => {
            const mObj = getAyahObj(m.surahId, m.ayahNumber);
            const meta = surahsMetadata.find((s) => s.id === m.surahId);
            flatMuts.push({
              surahId: m.surahId,
              surahName: meta?.name || `سورة ${m.surahId}`,
              ayahNumber: m.ayahNumber,
              ayahText: mObj?.text || '',
              globalAyahId: mObj?.id || 0,
            });
          });
        });

        items.push({
          sourceSurahId: selectedWaqarSurahId,
          sourceAyahNum: aNum,
          sourceAyahText: sAyah?.text || '',
          sourceAyahId: sAyah?.id || 0,
          muts: flatMuts,
        });
      }
    });

    return items.sort((a, b) => a.sourceAyahNum - b.sourceAyahNum);
  }, [selectedWaqarSurahId]);

  // --- THEMATIC DATA PREPARATION ---
  const levelFilteredThematic = useMemo(() => {
    if (selectedThematicLevel === 'all') return mutashabihatData;
    return mutashabihatData.filter((g) => g.level === selectedThematicLevel);
  }, [selectedThematicLevel]);

  const thematicFilterCounts = useMemo(() => {
    const witnessed = levelFilteredThematic.filter((g) => hasKaramaniWitness(g.id)).length;
    return {
      total: levelFilteredThematic.length,
      witnessed,
      review: levelFilteredThematic.length - witnessed,
    };
  }, [levelFilteredThematic]);

  const filteredThematicGroups = useMemo(() => {
    if (thematicBookFilter === 'witnessed') {
      return levelFilteredThematic.filter((g) => hasKaramaniWitness(g.id));
    }
    if (thematicBookFilter === 'review') {
      return levelFilteredThematic.filter((g) => !hasKaramaniWitness(g.id));
    }
    return levelFilteredThematic;
  }, [levelFilteredThematic, thematicBookFilter]);

  const renderHighlightedThematicText = (text: string, highlights: string[]) => {
    const parts = buildHighlightedSegments(text, highlights);

    return (
      <Text style={[styles.thematicVerseText, { color: colors.text }]}>
        {parts.map((p, i) =>
          p.highlighted ? (
            <Text
              key={i}
              style={[
                styles.highlightWord,
                { backgroundColor: colors.warningLight, color: colors.warning },
              ]}
            >
              {p.text}
            </Text>
          ) : (
            <Text key={i}>{p.text}</Text>
          )
        )}
      </Text>
    );
  };

  return (
    <View style={[styles.container, { backgroundColor: colors.background }]}>
      <Header
        title="المتشابهات القرآنية"
        subtitle="الفهرس الشامل للمواضع • المجموعات الموضوعية"
        source="التعداد الشامل من Waqar144/Quran_Mutashabihat_Data، والمجموعات الموضوعية تُعرض بنص المصحف الرسمي مع شواهد مقارنة من الكرماني"
        showBack
      />

      {/* Top Main Mode Switcher */}
      <View style={[styles.tabsBar, { backgroundColor: colors.surfaceVariant }]}>
        <TouchableOpacity
          style={[
            styles.tabItem,
            activeTab === 'comprehensive' && [styles.activeTabItem, { backgroundColor: colors.primary }],
          ]}
          onPress={() => setActiveTab('comprehensive')}
        >
          <Ionicons
            name="book"
            size={16}
            color={activeTab === 'comprehensive' ? '#FFF' : colors.textSecondary}
          />
          <Text
            style={[
              styles.tabItemText,
              { color: activeTab === 'comprehensive' ? '#FFF' : colors.textSecondary },
            ]}
          >
            الشامل ({toArabicDigits(1307)})
          </Text>
        </TouchableOpacity>

        <TouchableOpacity
          style={[
            styles.tabItem,
            activeTab === 'thematic' && [styles.activeTabItem, { backgroundColor: colors.primary }],
          ]}
          onPress={() => setActiveTab('thematic')}
        >
          <Ionicons
            name="layers"
            size={16}
            color={activeTab === 'thematic' ? '#FFF' : colors.textSecondary}
          />
          <Text
            style={[
              styles.tabItemText,
              { color: activeTab === 'thematic' ? '#FFF' : colors.textSecondary },
            ]}
          >
            الموضوعية ({toArabicDigits(55)})
          </Text>
        </TouchableOpacity>
      </View>

      {/* ======================================================== */}
      {/* 1. COMPREHENSIVE TAB (فهرس المتشابهات الشامل)             */}
      {/* ======================================================== */}
      {activeTab === 'comprehensive' && (
        <View style={styles.tabContentContainer}>
          {/* Selected Surah Selector Button */}
          <View style={styles.surahSelectorRow}>
            <TouchableOpacity
              style={[styles.surahSelectBtn, { backgroundColor: colors.surface, borderColor: colors.primary }, Shadows.sm]}
              onPress={() => {
                setSurahFilterQuery('');
                setShowSurahModal(true);
              }}
            >
              <View style={[styles.surahNumBadge, { backgroundColor: colors.primaryLight }]}>
                <Text style={[styles.surahNumText, { color: colors.primary }]}>
                  {toArabicDigits(currentWaqarSurahMeta.id)}
                </Text>
              </View>
              <View style={styles.surahSelectDetails}>
                <Text style={[styles.surahSelectName, { color: colors.text }]}>
                  {formatSurahName(currentWaqarSurahMeta.name)}
                </Text>
                <Text style={[styles.surahSelectCount, { color: colors.textSecondary }]}>
                  {currentSurahWaqarItems.length > 0
                    ? `${toArabicDigits(currentSurahWaqarItems.length)} آية لها متشابهات في القرآن`
                    : 'لا توجد متشابهات مسجلة لهذه السورة'}
                </Text>
              </View>
              <Ionicons name="swap-horizontal" size={20} color={colors.primary} />
            </TouchableOpacity>
          </View>

          {/* List of Mutashabihat Ayahs */}
          <FlatList
            data={currentSurahWaqarItems}
            keyExtractor={(item) => `${item.sourceSurahId}_${item.sourceAyahNum}`}
            contentContainerStyle={styles.listPadding}
            showsVerticalScrollIndicator={false}
            ListEmptyComponent={
              <View style={styles.emptyContainer}>
                <Ionicons name="information-circle-outline" size={48} color={colors.textLight} />
                <Text style={[styles.emptyText, { color: colors.textSecondary }]}>
                  لا توجد متشابهات مسجلة لسورة {currentWaqarSurahMeta.name}
                </Text>
                <TouchableOpacity
                  style={[styles.emptyChangeBtn, { backgroundColor: colors.primaryLight }]}
                  onPress={() => setShowSurahModal(true)}
                >
                  <Text style={[styles.emptyChangeBtnText, { color: colors.primary }]}>
                    اختر سورة أخرى من الـ 114 سورة
                  </Text>
                </TouchableOpacity>
              </View>
            }
            renderItem={({ item, index }) => {
              const isExpanded = expandedWaqarAyah === item.sourceAyahNum;

              return (
                <View
                  style={[
                    styles.waqarCard,
                    { backgroundColor: colors.surface, borderColor: colors.borderLight },
                    Shadows.sm,
                  ]}
                >
                  {/* Source Ayah Header */}
                  <View style={styles.waqarSourceHeader}>
                    <View style={styles.waqarAyahBadge}>
                      <Text style={[styles.waqarAyahBadgeText, { color: colors.primary }]}>
                        الآية {toArabicDigits(item.sourceAyahNum)}
                      </Text>
                    </View>
                    <View style={styles.waqarMutsCount}>
                      <Text style={[styles.waqarMutsCountText, { color: colors.secondary }]}>
                        {toArabicDigits(item.muts.length)} مواضع متشابهة
                      </Text>
                    </View>
                    <TouchableOpacity
                      style={[styles.waqarAudioBtn, { backgroundColor: colors.primaryLight }]}
                      onPress={() => handlePlayAyah(item.sourceSurahId, item.sourceAyahNum)}
                    >
                      <Ionicons name="volume-high" size={16} color={colors.primary} />
                    </TouchableOpacity>
                  </View>

                  {/* Source Ayah Text */}
                  <Text style={[styles.waqarSourceText, { color: colors.text }]}>
                    {item.sourceAyahText} ﴿{toArabicDigits(item.sourceAyahNum)}﴾
                  </Text>

                  {/* Matching Similar Ayahs */}
                  <View style={styles.waqarMutsContainer}>
                    <Text style={[styles.waqarMutsHeader, { color: colors.secondary }]}>
                      تتشابه مع الآيات التالية في القرآن:
                    </Text>

                    {item.muts.map((mut, mIdx) => (
                      <View
                        key={mIdx}
                        style={[
                          styles.waqarMutItem,
                          { backgroundColor: colors.surfaceVariant, borderColor: colors.border },
                        ]}
                      >
                        <View style={styles.waqarMutMetaRow}>
                          <View style={styles.waqarMutRef}>
                            <Ionicons name="git-branch" size={14} color={colors.secondary} />
                            <Text style={[styles.waqarMutSurahName, { color: colors.secondary }]}>
                              {formatSurahName(mut.surahName)} • الآية {toArabicDigits(mut.ayahNumber)}
                            </Text>
                          </View>
                          <TouchableOpacity
                            style={[styles.waqarAudioBtnSmall, { backgroundColor: colors.primaryLight }]}
                            onPress={() => handlePlayAyah(mut.surahId, mut.ayahNumber)}
                          >
                            <Ionicons name="volume-high" size={14} color={colors.primary} />
                          </TouchableOpacity>
                        </View>
                        <Text style={[styles.waqarMutText, { color: colors.text }]}>
                          {mut.ayahText} ﴿{toArabicDigits(mut.ayahNumber)}﴾
                        </Text>
                      </View>
                    ))}
                  </View>
                </View>
              );
            }}
          />
        </View>
      )}

      {/* ======================================================== */}
      {/* 3. THEMATIC TAB (المجموعات الموضوعية - 55 مجموعة)          */}
      {/* ======================================================== */}
      {activeTab === 'thematic' && (
        <View style={styles.tabContentContainer}>
          {/* Level Filter Buttons */}
          <View style={styles.levelFilterRow}>
            {[
              { key: 'all', label: 'الكل' },
              { key: 'surah', label: 'السورة' },
              { key: 'juz', label: 'الجزء' },
              { key: 'quran', label: 'القرآن' },
            ].map((lvl) => (
              <TouchableOpacity
                key={lvl.key}
                style={[
                  styles.thematicLevelBtn,
                  selectedThematicLevel === lvl.key && [
                    styles.activeThematicLevelBtn,
                    { backgroundColor: colors.primary },
                  ],
                ]}
                onPress={() => setSelectedThematicLevel(lvl.key as ThematicLevel)}
              >
                <Text
                  style={[
                    styles.thematicLevelText,
                    { color: selectedThematicLevel === lvl.key ? '#FFF' : colors.textSecondary },
                  ]}
                >
                  {lvl.label}
                </Text>
              </TouchableOpacity>
            ))}
          </View>

          {/* Book-witness filter (all / documented / review backlog) */}
          <View style={styles.bookFilterRow}>
            {([
              { key: 'all', label: `الكل (${toArabicDigits(thematicFilterCounts.total)})`, icon: 'albums-outline' },
              { key: 'witnessed', label: `الموثَّق (${toArabicDigits(thematicFilterCounts.witnessed)})`, icon: 'checkmark-circle' },
              { key: 'review', label: `للمراجعة (${toArabicDigits(thematicFilterCounts.review)})`, icon: 'clipboard-outline' },
            ] as const).map((f) => {
              const active = thematicBookFilter === f.key;
              return (
                <TouchableOpacity
                  key={f.key}
                  onPress={() => setThematicBookFilter(f.key)}
                  style={[
                    styles.bookFilterChip,
                    { borderColor: active ? colors.primary : colors.border },
                    active && { backgroundColor: colors.primary },
                  ]}
                >
                  <Ionicons name={f.icon} size={15} color={active ? '#FFF' : colors.textSecondary} />
                  <Text style={[styles.bookFilterChipText, { color: active ? '#FFF' : colors.textSecondary }]}>
                    {f.label}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </View>
          {thematicBookFilter === 'review' && thematicFilterCounts.review > 0 && (
            <Text style={[styles.bookFilterHint, { color: colors.textSecondary }]}>
              هذه المجموعات لا يوجد لها بعدُ شاهدٌ موثَّق من «البرهان» للكرماني؛ معروضة للمراجعة مقابل الكتاب، ولا تُعدُّ شواهد.
            </Text>
          )}

          {/* Groups List */}
          <FlatList
            data={filteredThematicGroups}
            keyExtractor={(item) => item.id}
            contentContainerStyle={styles.listPadding}
            showsVerticalScrollIndicator={false}
            ListEmptyComponent={
              <View style={styles.emptyContainer}>
                <Ionicons name="search-outline" size={44} color={colors.textLight} />
                <Text style={[styles.emptyText, { color: colors.textSecondary }]}>
                  {thematicBookFilter === 'witnessed'
                    ? 'لا توجد مجموعات موثَّقة من الكرماني بهذا المستوى'
                    : thematicBookFilter === 'review'
                    ? 'كل مجموعات هذا المستوى لها شاهد موثَّق من الكرماني'
                    : 'لا توجد مجموعات بهذا المستوى'}
                </Text>
              </View>
            }
            renderItem={({ item }) => {
              const isExpanded = expandedThematicGroup === item.id;

              return (
                <TouchableOpacity
                  activeOpacity={0.8}
                  onPress={() => setExpandedThematicGroup(isExpanded ? null : item.id)}
                  style={[
                    styles.thematicCard,
                    { backgroundColor: colors.surface, borderColor: colors.borderLight },
                    Shadows.sm,
                  ]}
                >
                  {/* Thematic Header */}
                  <View style={styles.thematicHeader}>
                    <View style={[styles.thematicLevelBadge, { backgroundColor: colors.primaryLight }]}>
                      <Text style={[styles.thematicLevelBadgeText, { color: colors.primary }]}>
                        {item.level === 'surah' ? 'السورة' : item.level === 'juz' ? 'الجزء' : 'القرآن'}
                      </Text>
                    </View>
                    <Text style={[styles.thematicTitle, { color: colors.text }]}>{item.title}</Text>
                    <Ionicons
                      name={isExpanded ? 'chevron-up' : 'chevron-down'}
                      size={20}
                      color={colors.textLight}
                    />
                  </View>

                  {/* Expanded Thematic Verses */}
                  {isExpanded && (
                    <View style={[styles.thematicContent, { borderTopColor: colors.borderLight }]}>
                      <Text style={[styles.thematicDesc, { color: colors.textSecondary }]}>
                        {item.description}
                      </Text>

                      {item.verses.map((verse, vIdx) => (
                        <View
                          key={vIdx}
                          style={[
                            styles.thematicVerseCard,
                            { backgroundColor: colors.surfaceVariant, borderColor: colors.border },
                          ]}
                        >
                          <View style={styles.thematicVerseMetaRow}>
                            <Text style={[styles.thematicVerseSurah, { color: colors.primary }]}>
                              سورة {verse.surahName} • الآية {toArabicDigits(verse.ayahNumber)}
                            </Text>
                            <TouchableOpacity
                              style={[styles.waqarAudioBtnSmall, { backgroundColor: colors.primaryLight }]}
                              onPress={() => handlePlayAyah(verse.surahId, verse.ayahNumber)}
                            >
                              <Ionicons name="volume-high" size={14} color={colors.primary} />
                            </TouchableOpacity>
                          </View>
                           {renderHighlightedThematicText(
                             getAyahText(verse.surahId, verse.ayahNumber) || verse.text,
                             verse.highlightWords
                           )}
                        </View>
                      ))}

                      {/* Memorization Tip */}
                      <View style={[styles.thematicTipCard, { backgroundColor: colors.goldLight, borderColor: colors.gold }]}>
                        <Ionicons name="bulb" size={20} color={colors.gold} />
                        <View style={styles.thematicTipBody}>
                          <Text style={[styles.thematicTipLabel, { color: colors.gold }]}>نصيحة للتمييز:</Text>
                          <Text style={[styles.thematicTipText, { color: colors.text }]}>{item.tip}</Text>
                        </View>
                      </View>

                       {/* Book witness — shown only when a documented match exists */}
                       {mutashabihatKaramaniEvidence[item.id] && (
                         <View style={[styles.thematicSourceCard, { backgroundColor: colors.surfaceVariant, borderColor: colors.border }]}>
                           <Ionicons name="library-outline" size={20} color={colors.secondary} />
                           <View style={styles.thematicTipBody}>
                             <Text style={[styles.thematicSourceTitle, { color: colors.secondary }]}>شاهد من «البرهان» للكرماني</Text>
                             <Text style={[styles.thematicSourceText, { color: colors.textSecondary }]}>
                               {`${mutashabihatKaramaniEvidence[item.id].confidence === 'high' ? 'شاهد نصي مرتفع' : 'شاهد نصي متوسط'} — صفحات: ${formatBookPages(mutashabihatKaramaniEvidence[item.id].pages)}`}
                             </Text>
                           </View>
                         </View>
                       )}
                    </View>
                  )}
                </TouchableOpacity>
              );
            }}
          />
        </View>
      )}

      {/* ======================================================== */}
      {/* SURAH PICKER MODAL (اختيار السورة من جميع سور القرآن)    */}
      {/* ======================================================== */}
      <Modal visible={showSurahModal} animationType="slide" transparent>
        <View style={styles.modalOverlay}>
          <View style={[styles.modalCard, { backgroundColor: colors.background }]}>
            <View style={[styles.modalHeader, { borderBottomColor: colors.borderLight }]}>
              <Text style={[styles.modalTitle, { color: colors.text }]}>اختر السورة</Text>
              <TouchableOpacity onPress={() => setShowSurahModal(false)}>
                <Ionicons name="close" size={24} color={colors.text} />
              </TouchableOpacity>
            </View>

            {/* Search Input */}
            <View style={[styles.modalSearchBar, { backgroundColor: colors.surface, borderColor: colors.border }]}>
              <Ionicons name="search" size={20} color={colors.textLight} />
              <TextInput
                style={[styles.modalSearchInput, { color: colors.text }]}
                placeholder="ابحث باسم السورة أو رقمها..."
                placeholderTextColor={colors.textLight}
                value={surahFilterQuery}
                onChangeText={setSurahFilterQuery}
              />
              {surahFilterQuery.length > 0 && (
                <TouchableOpacity onPress={() => setSurahFilterQuery('')}>
                  <Ionicons name="close-circle" size={18} color={colors.textLight} />
                </TouchableOpacity>
              )}
            </View>

            {/* Surahs List */}
            <FlatList
              data={filteredSurahsList}
              keyExtractor={(item) => item.id.toString()}
              contentContainerStyle={styles.modalListPadding}
              renderItem={({ item, index }) => {
                const count = surahCountsMap.get(item.id) || 0;
                const isSelected = selectedWaqarSurahId === item.id;

                return (
                  <TouchableOpacity
                    style={[
                      styles.modalSurahItem,
                      {
                        backgroundColor: isSelected ? colors.primaryLight : stripeBg(index, colors),
                        borderColor: isSelected ? colors.primary : colors.borderLight,
                      },
                    ]}
                    onPress={() => {
                      setSelectedWaqarSurahId(item.id);
                      setShowSurahModal(false);
                    }}
                  >
                    <View
                      style={[
                        styles.modalSurahNum,
                        { backgroundColor: isSelected ? colors.primary : colors.surfaceVariant },
                      ]}
                    >
                      <Text
                        style={[
                          styles.modalSurahNumText,
                          { color: isSelected ? '#FFF' : colors.textSecondary },
                        ]}
                      >
                        {toArabicDigits(item.id)}
                      </Text>
                    </View>

                    <View style={styles.modalSurahInfo}>
                      <Text style={[styles.modalSurahName, { color: colors.text }]}>سورة {item.name}</Text>
                      <Text style={[styles.modalSurahMeta, { color: colors.textSecondary }]}>
                        {item.nameEn} • {toArabicDigits(item.versesCount)} آية
                      </Text>
                    </View>

                    <View
                      style={[
                        styles.modalCountBadge,
                        { backgroundColor: count > 0 ? colors.secondaryLight : colors.surfaceVariant },
                      ]}
                    >
                      <Text
                        style={[
                          styles.modalCountBadgeText,
                          { color: count > 0 ? colors.secondary : colors.textLight },
                        ]}
                      >
                        {count > 0 ? `${toArabicDigits(count)} موضع` : 'لا يوجد'}
                      </Text>
                    </View>
                  </TouchableOpacity>
                );
              }}
            />
          </View>
        </View>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  tabsBar: {
    flexDirection: 'row',
    marginHorizontal: Spacing.lg,
    marginVertical: Spacing.sm,
    borderRadius: BorderRadius.lg,
    padding: 4,
    gap: 4,
  },
  tabItem: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: Spacing.sm,
    borderRadius: BorderRadius.md,
    gap: 6,
  },
  activeTabItem: {},
  tabItemText: {
    fontSize: Fonts.sizes.xs,
    fontWeight: '700',
  },
  tabContentContainer: {
    flex: 1,
  },
  listPadding: {
    paddingHorizontal: Spacing.lg,
    paddingBottom: 40,
    gap: Spacing.md,
  },
  // --- Comprehensive Styles ---
  surahSelectorRow: {
    paddingHorizontal: Spacing.lg,
    paddingVertical: Spacing.sm,
  },
  surahSelectBtn: {
    flexDirection: rtlRow,
    alignItems: 'center',
    padding: Spacing.md,
    borderRadius: BorderRadius.lg,
    borderWidth: 1.5,
    gap: Spacing.md,
  },
  surahNumBadge: {
    width: 40,
    height: 40,
    borderRadius: 20,
    justifyContent: 'center',
    alignItems: 'center',
  },
  surahNumText: {
    fontSize: Fonts.sizes.sm,
    fontWeight: '800',
  },
  surahSelectDetails: {
    flex: 1,
    alignItems: rtlAlign,
  },
  surahSelectName: {
    fontSize: Fonts.sizes.md,
    fontWeight: '800',
    textAlign: rtlText,
    writingDirection: 'rtl',
    width: '100%',
  },
  surahSelectCount: {
    fontSize: Fonts.sizes.xs,
    fontWeight: '700',
    marginTop: 2,
    textAlign: rtlText,
    writingDirection: 'rtl',
    width: '100%',
  },
  waqarCard: {
    padding: Spacing.md,
    borderRadius: BorderRadius.lg,
    borderWidth: 1,
    gap: Spacing.md,
  },
  waqarSourceHeader: {
    flexDirection: rtlRow,
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  waqarAyahBadge: {
    paddingHorizontal: Spacing.sm,
    paddingVertical: 2,
    borderRadius: BorderRadius.full,
    backgroundColor: 'rgba(22, 160, 133, 0.1)',
  },
  waqarAyahBadgeText: {
    fontSize: Fonts.sizes.xs,
    fontWeight: '800',
  },
  waqarMutsCount: {
    flex: 1,
    marginHorizontal: Spacing.sm,
  },
  waqarMutsCountText: {
    fontSize: Fonts.sizes.xs,
    fontWeight: '700',
    textAlign: 'center',
    writingDirection: 'rtl',
  },
  waqarAudioBtn: {
    width: 32,
    height: 32,
    borderRadius: 16,
    justifyContent: 'center',
    alignItems: 'center',
  },
  waqarAudioBtnSmall: {
    width: 28,
    height: 28,
    borderRadius: 14,
    justifyContent: 'center',
    alignItems: 'center',
  },
  waqarSourceText: {
    fontSize: 20,
    fontFamily: Fonts.arabic.quran,
    lineHeight: 38,
    textAlign: rtlText,
    writingDirection: 'rtl',
    fontWeight: '700',
    color: '#0F172A',
  },
  waqarMutsContainer: {
    gap: Spacing.sm,
    borderTopWidth: 1,
    borderTopColor: 'rgba(0,0,0,0.06)',
    paddingTop: Spacing.sm,
  },
  waqarMutsHeader: {
    fontSize: Fonts.sizes.xs,
    fontWeight: '800',
    textAlign: rtlText,
    writingDirection: 'rtl',
  },
  waqarMutItem: {
    padding: Spacing.sm,
    borderRadius: BorderRadius.md,
    borderWidth: 1,
    gap: Spacing.xs,
  },
  waqarMutMetaRow: {
    flexDirection: rtlRow,
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  waqarMutRef: {
    flexDirection: rtlRow,
    alignItems: 'center',
    gap: 4,
  },
  waqarMutSurahName: {
    fontSize: Fonts.sizes.xs,
    fontWeight: '800',
    textAlign: rtlText,
    writingDirection: 'rtl',
  },
  waqarMutText: {
    fontSize: 18,
    fontFamily: Fonts.arabic.quran,
    lineHeight: 34,
    textAlign: rtlText,
    writingDirection: 'rtl',
    fontWeight: '600',
    color: '#1E293B',
  },
  // --- Rules Styles ---
  chipsRowContainer: {
    paddingVertical: Spacing.xs,
    marginBottom: Spacing.xs,
  },
  chipsWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    paddingHorizontal: Spacing.lg,
    gap: Spacing.xs,
    ...(Platform.OS === 'web' ? { direction: 'rtl' as any } : {}),
  },
  categoryChip: {
    paddingHorizontal: Spacing.md,
    paddingVertical: 6,
    borderRadius: BorderRadius.full,
    borderWidth: 1,
  },
  categoryChipText: {
    fontSize: Fonts.sizes.xs,
    fontWeight: '700',
  },
  ruleCard: {
    padding: Spacing.md,
    borderRadius: BorderRadius.lg,
    borderWidth: 1,
    gap: Spacing.sm,
  },
  ruleCardHeader: {
    flexDirection: rtlRow,
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  catBadge: {
    paddingHorizontal: Spacing.sm,
    paddingVertical: 3,
    borderRadius: BorderRadius.full,
  },
  catBadgeText: {
    fontSize: Fonts.sizes.xs,
    fontWeight: '800',
  },
  pairIndexText: {
    fontSize: Fonts.sizes.xs,
    fontWeight: '700',
    textAlign: rtlText,
    writingDirection: 'rtl',
  },
  ruleAyahBox: {
    padding: Spacing.sm,
    borderRadius: BorderRadius.md,
    gap: 4,
  },
  ruleAyahMetaRow: {
    flexDirection: rtlRow,
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  ruleAyahRef: {
    fontSize: Fonts.sizes.xs,
    fontWeight: '800',
    textAlign: rtlText,
    writingDirection: 'rtl',
  },
  ruleAyahText: {
    fontSize: 18,
    fontFamily: Fonts.arabic.quran,
    lineHeight: 34,
    textAlign: rtlText,
    writingDirection: 'rtl',
    fontWeight: '700',
    color: '#0F172A',
  },
  swapDivider: {
    alignItems: 'center',
    marginVertical: -2,
  },
  ruleNoteToggle: {
    flexDirection: rtlRow,
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: Spacing.xs,
    borderRadius: BorderRadius.md,
    gap: 6,
  },
  ruleNoteToggleText: {
    fontSize: Fonts.sizes.xs,
    fontWeight: '800',
  },
  ruleNoteCard: {
    padding: Spacing.md,
    borderRadius: BorderRadius.md,
    borderWidth: 1,
    gap: Spacing.xs,
  },
  ruleNoteHeader: {
    flexDirection: rtlRow,
    alignItems: 'center',
    gap: Spacing.xs,
  },
  ruleNoteTitle: {
    fontSize: Fonts.sizes.xs,
    fontWeight: '800',
    textAlign: rtlText,
    writingDirection: 'rtl',
  },
  ruleNoteBody: {
    fontSize: Fonts.sizes.sm,
    lineHeight: 24,
    writingDirection: 'rtl',
    textAlign: rtlText,
    fontWeight: '600',
    color: '#1E293B',
  },
  // --- Thematic Styles ---
  levelFilterRow: {
    flexDirection: 'row',
    paddingHorizontal: Spacing.lg,
    paddingVertical: Spacing.sm,
    gap: Spacing.xs,
  },
  thematicLevelBtn: {
    flex: 1,
    paddingVertical: Spacing.xs,
    borderRadius: BorderRadius.full,
    borderWidth: 1,
    borderColor: 'rgba(0,0,0,0.1)',
    alignItems: 'center',
  },
  activeThematicLevelBtn: {},
  thematicLevelText: {
    fontSize: Fonts.sizes.xs,
    fontWeight: '700',
  },
  bookFilterRow: {
    flexDirection: 'row',
    paddingHorizontal: Spacing.lg,
    paddingBottom: Spacing.sm,
    gap: Spacing.xs,
  },
  bookFilterChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: Spacing.md,
    paddingVertical: 6,
    borderRadius: BorderRadius.full,
    borderWidth: 1,
  },
  bookFilterChipText: {
    fontSize: Fonts.sizes.xs,
    fontWeight: '700',
  },
  bookFilterHint: {
    fontSize: Fonts.sizes.xs,
    fontWeight: '600',
    lineHeight: 19,
    textAlign: rtlText,
    writingDirection: 'rtl',
    paddingHorizontal: Spacing.lg,
    paddingBottom: Spacing.sm,
  },
  thematicCard: {
    padding: Spacing.md,
    borderRadius: BorderRadius.lg,
    borderWidth: 1,
    gap: Spacing.sm,
  },
  thematicHeader: {
    flexDirection: rtlRow,
    alignItems: 'center',
    gap: Spacing.sm,
  },
  thematicLevelBadge: {
    paddingHorizontal: Spacing.sm,
    paddingVertical: 2,
    borderRadius: BorderRadius.full,
  },
  thematicLevelBadgeText: {
    fontSize: Fonts.sizes.xs,
    fontWeight: '800',
  },
  thematicTitle: {
    flex: 1,
    fontSize: Fonts.sizes.md,
    fontWeight: '800',
    textAlign: rtlText,
    writingDirection: 'rtl',
  },
  thematicContent: {
    borderTopWidth: 1,
    paddingTop: Spacing.sm,
    gap: Spacing.sm,
  },
  thematicDesc: {
    fontSize: Fonts.sizes.sm,
    lineHeight: 22,
    writingDirection: 'rtl',
    textAlign: rtlText,
    fontWeight: '600',
    color: '#1E293B',
  },
  thematicVerseCard: {
    padding: Spacing.sm,
    borderRadius: BorderRadius.md,
    borderWidth: 1,
    gap: Spacing.xs,
  },
  thematicVerseMetaRow: {
    flexDirection: rtlRow,
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  thematicVerseSurah: {
    fontSize: Fonts.sizes.xs,
    fontWeight: '800',
    textAlign: rtlText,
    writingDirection: 'rtl',
  },
  thematicVerseText: {
    fontSize: 18,
    fontFamily: Fonts.arabic.quran,
    lineHeight: 34,
    textAlign: rtlText,
    writingDirection: 'rtl',
    fontWeight: '700',
    color: '#0F172A',
  },
  highlightWord: {
    fontWeight: 'bold',
  },
  thematicSourceCard: {
    flexDirection: rtlRow,
    alignItems: 'flex-start',
    gap: Spacing.sm,
    padding: Spacing.md,
    borderRadius: BorderRadius.md,
    borderWidth: 1,
    marginTop: Spacing.md,
  },
  thematicSourceTitle: {
    fontSize: 14,
    fontWeight: '900',
    textAlign: rtlText,
    writingDirection: 'rtl',
    marginBottom: 4,
  },
  thematicSourceText: {
    fontSize: 13.5,
    fontWeight: '600',
    lineHeight: 23,
    textAlign: rtlText,
    writingDirection: 'rtl',
  },
  thematicSourceNote: {
    fontSize: 12,
    fontWeight: '700',
    lineHeight: 19,
    textAlign: rtlText,
    writingDirection: 'rtl',
    marginTop: 6,
  },
  thematicTipCard: {
    flexDirection: rtlRow,
    padding: Spacing.md,
    borderRadius: BorderRadius.md,
    borderWidth: 1,
    gap: Spacing.sm,
  },
  thematicTipBody: {
    flex: 1,
    alignItems: rtlAlign,
    gap: 2,
  },
  thematicTipLabel: {
    fontSize: Fonts.sizes.xs,
    fontWeight: '800',
    textAlign: rtlText,
    writingDirection: 'rtl',
  },
  thematicTipText: {
    fontSize: Fonts.sizes.sm,
    lineHeight: 22,
    writingDirection: 'rtl',
    textAlign: rtlText,
    fontWeight: '600',
    color: '#1E293B',
  },
  // --- Empty & Modal Styles ---
  emptyContainer: {
    alignItems: 'center',
    paddingVertical: 40,
    gap: Spacing.md,
  },
  emptyText: {
    fontSize: Fonts.sizes.md,
    textAlign: 'center',
  },
  emptyChangeBtn: {
    paddingHorizontal: Spacing.lg,
    paddingVertical: Spacing.sm,
    borderRadius: BorderRadius.lg,
  },
  emptyChangeBtnText: {
    fontSize: Fonts.sizes.sm,
    fontWeight: '700',
  },
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.5)',
    justifyContent: 'flex-end',
  },
  modalCard: {
    height: '80%',
    borderTopLeftRadius: BorderRadius.xl,
    borderTopRightRadius: BorderRadius.xl,
    overflow: 'hidden',
  },
  modalHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: Spacing.lg,
    paddingVertical: Spacing.md,
    borderBottomWidth: 1,
  },
  modalTitle: {
    fontSize: Fonts.sizes.lg,
    fontWeight: '700',
  },
  modalSearchBar: {
    flexDirection: 'row',
    alignItems: 'center',
    marginHorizontal: Spacing.lg,
    marginVertical: Spacing.sm,
    paddingHorizontal: Spacing.md,
    borderRadius: BorderRadius.lg,
    borderWidth: 1,
    height: 44,
    gap: Spacing.xs,
  },
  modalSearchInput: {
    flex: 1,
    fontSize: Fonts.sizes.sm,
    writingDirection: 'rtl',
  },
  modalListPadding: {
    paddingHorizontal: Spacing.lg,
    paddingBottom: 30,
    gap: Spacing.xs,
  },
  modalSurahItem: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: Spacing.sm,
    borderRadius: BorderRadius.md,
    borderWidth: 1,
    gap: Spacing.sm,
  },
  modalSurahNum: {
    width: 32,
    height: 32,
    borderRadius: 16,
    justifyContent: 'center',
    alignItems: 'center',
  },
  modalSurahNumText: {
    fontSize: Fonts.sizes.xs,
    fontWeight: '700',
  },
  modalSurahInfo: {
    flex: 1,
  },
  modalSurahName: {
    fontSize: Fonts.sizes.md,
    fontWeight: '700',
  },
  modalSurahMeta: {
    fontSize: Fonts.sizes.xs,
  },
  modalCountBadge: {
    paddingHorizontal: Spacing.sm,
    paddingVertical: 2,
    borderRadius: BorderRadius.full,
  },
  modalCountBadgeText: {
    fontSize: Fonts.sizes.xs,
    fontWeight: '600',
  },
});
