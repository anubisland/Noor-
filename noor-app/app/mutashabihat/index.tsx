import React, { useState, useMemo, useEffect, useCallback } from 'react';
import { View, Text, StyleSheet, ScrollView, TouchableOpacity, FlatList, Dimensions } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useTheme } from '../../context/ThemeContext';
import { Fonts, Spacing, BorderRadius, Shadows, rtlRow, rtlAlign, rtlText } from '../../constants/theme';
import Header from '../../components/ui/Header';
import DiffVerse from '../../components/mutashabihat/DiffVerse';
import { useAyahAudio } from '../../hooks/useAyahAudio';
import {
  getGroups, groupsBySurah, groupsByJuz, groupsByType, groupType, TYPE_LABELS, surahName,
  getAyah,
} from '../../services/mutashabihatIndex';
import type { MutashabihGroup, MutashabihType } from '../../services/mutashabihatIndex';
import { compareGroup } from '../../services/mutashabihatDiff';

type Mode = 'surah' | 'juz' | 'type';
const { width } = Dimensions.get('window');
const toAr = (n: number | string) =>
  String(n).replace(/[0-9]/g, (d) => '٠١٢٣٤٥٦٧٨٩'[parseInt(d, 10)]);

const TYPE_ORDER: (MutashabihType | 'all')[] = ['all', 'identical', 'addition', 'reorder', 'substitution', 'ending', 'similar'];
const typeLabel = (t: MutashabihType | 'all') => (t === 'all' ? 'الكل' : TYPE_LABELS[t]);

export default function MutashabihatScreen() {
  const { colors } = useTheme();
  const { playingId, toggle } = useAyahAudio();

  const groups = useMemo(() => getGroups(), []);
  const [mode, setMode] = useState<Mode>('surah');
  const [selSurah, setSelSurah] = useState(2);
  const [selJuz, setSelJuz] = useState(1);
  const [selType, setSelType] = useState<MutashabihType | 'all'>('all');
  const [activeId, setActiveId] = useState<string | null>(null);

  const surahsWithGroups = useMemo(() => {
    const ids = new Set<number>();
    groups.forEach((g) => g.surahIds.forEach((s) => ids.add(s)));
    return [...ids].sort((a, b) => a - b);
  }, [groups]);

  const results = useMemo(() => {
    if (activeId) return [];
    if (mode === 'surah') return groupsBySurah(selSurah);
    if (mode === 'juz') return groupsByJuz(selJuz);
    return selType === 'all' ? groups : groupsByType(selType);
  }, [mode, selSurah, selJuz, selType, groups, activeId]);

  useEffect(() => { setActiveId(null); }, [mode, selSurah, selJuz, selType]);

  const activeGroup = activeId ? groups.find((g) => g.id === activeId) || null : null;
  const comparison = useMemo(() => (activeGroup ? compareGroup(activeGroup.refs) : null), [activeGroup]);

  const refsSummary = useCallback((g: MutashabihGroup) => {
    const parts = g.refs.slice(0, 3).map((r) => `${surahName(r.surahId)} ${toAr(r.ayahNumber)}`);
    return parts.join('، ') + (g.refs.length > 3 ? ` +${toAr(g.refs.length - 3)}` : '');
  }, []);

  const chip = (active: boolean) => [styles.chip, { borderColor: active ? colors.primary : colors.border }, active && { backgroundColor: colors.primary }];
  const chipText = (active: boolean) => [styles.chipText, { color: active ? '#FFF' : colors.textSecondary }];

  return (
    <View style={[styles.container, { backgroundColor: colors.background }]}>
      <Header title="المتشابهات القرآنية" subtitle="تصفّح حسب السورة أو الجزء أو نوع التشابه" showBack />

      {/* Mode tabs */}
      <View style={[styles.tabs, { backgroundColor: colors.surfaceVariant }]}>
        {([['surah', 'بالسورة'], ['juz', 'بالجزء'], ['type', 'بالنوع']] as [Mode, string][]).map(([k, label]) => (
          <TouchableOpacity key={k} onPress={() => { setMode(k); setActiveId(null); }}
            style={[styles.tab, mode === k && { backgroundColor: colors.primary }]}>
            <Text style={[styles.tabText, { color: mode === k ? '#FFF' : colors.textSecondary }]}>{label}</Text>
          </TouchableOpacity>
        ))}
      </View>

      {/* Picker */}
      {!activeGroup && (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.picker}>
          {mode === 'surah' && surahsWithGroups.map((id) => {
            const active = id === selSurah;
            return <TouchableOpacity key={id} onPress={() => setSelSurah(id)} style={chip(active)}><Text style={chipText(active)}>{surahName(id)}</Text></TouchableOpacity>;
          })}
          {mode === 'juz' && Array.from({ length: 30 }, (_, i) => i + 1).map((jz) => {
            const active = jz === selJuz;
            return <TouchableOpacity key={jz} onPress={() => setSelJuz(jz)} style={chip(active)}><Text style={chipText(active)}>الجزء {toAr(jz)}</Text></TouchableOpacity>;
          })}
          {mode === 'type' && TYPE_ORDER.map((t) => {
            const active = t === selType;
            return <TouchableOpacity key={t} onPress={() => setSelType(t)} style={chip(active)}><Text style={chipText(active)}>{typeLabel(t)}</Text></TouchableOpacity>;
          })}
        </ScrollView>
      )}

      {/* Detail view */}
      {activeGroup && (
        <ScrollView contentContainerStyle={styles.detailPad} showsVerticalScrollIndicator={false}>
          <TouchableOpacity onPress={() => setActiveId(null)} style={[styles.back, { backgroundColor: colors.surfaceVariant }]}>
            <Ionicons name="arrow-back" size={16} color={colors.primary} />
            <Text style={[styles.backText, { color: colors.primary }]}>رجوع إلى القائمة</Text>
          </TouchableOpacity>
          <View style={[styles.typeRow, { backgroundColor: colors.primaryLight }]}>
            <Ionicons name="swap-horizontal" size={16} color={colors.primary} />
            <Text style={[styles.typeText, { color: colors.primary }]}>
              {TYPE_LABELS[groupType(activeGroup)]} • {toAr(activeGroup.refs.length)} مواضع
            </Text>
          </View>
          {comparison?.verses.map((v, i) => {
            const ayah = getAyah(v.surahId, v.ayahNumber);
            return (
              <DiffVerse key={i} verse={v} surahLabel={surahName(v.surahId)} ayahId={ayah?.id || 0}
                isPlaying={playingId === ayah?.id} onToggle={toggle} />
            );
          })}
        </ScrollView>
      )}

      {/* Group list */}
      {!activeGroup && (
        <FlatList
          data={results}
          keyExtractor={(g) => g.id}
          contentContainerStyle={styles.listPad}
          showsVerticalScrollIndicator={false}
          ListEmptyComponent={
            <View style={styles.empty}><Text style={{ color: colors.textSecondary }}>لا توجد مجموعات متشابهة في هذا الاختيار.</Text></View>
          }
          renderItem={({ item }) => (
            <TouchableOpacity onPress={() => setActiveId(item.id)}
              style={[styles.row, { backgroundColor: colors.surface, borderColor: colors.borderLight }, Shadows.sm]}>
              <View style={styles.rowMain}>
                <Text style={[styles.rowRefs, { color: colors.text }]} numberOfLines={2}>{refsSummary(item)}</Text>
                <Text style={[styles.rowCount, { color: colors.textSecondary }]}>{toAr(item.refs.length)} مواضع</Text>
              </View>
              <View style={[styles.rowBadge, { backgroundColor: colors.surfaceVariant }]}>
                <Text style={{ color: colors.primary, fontSize: Fonts.sizes.xs, fontWeight: '800' }}>{TYPE_LABELS[groupType(item)]}</Text>
              </View>
            </TouchableOpacity>
          )}
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  tabs: { flexDirection: 'row', marginHorizontal: Spacing.lg, marginTop: Spacing.sm, borderRadius: BorderRadius.lg, padding: 4, gap: 4 },
  tab: { flex: 1, paddingVertical: Spacing.sm, borderRadius: BorderRadius.md, alignItems: 'center' },
  tabText: { fontSize: Fonts.sizes.xs, fontWeight: '800' },
  picker: { paddingHorizontal: Spacing.lg, paddingVertical: Spacing.md, gap: Spacing.xs },
  chip: { paddingHorizontal: Spacing.md, paddingVertical: 7, borderRadius: BorderRadius.full, borderWidth: 1, marginEnd: 0 },
  chipText: { fontSize: Fonts.sizes.xs, fontWeight: '700' },
  listPad: { paddingHorizontal: Spacing.lg, paddingBottom: 40, gap: Spacing.sm },
  row: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', padding: Spacing.md, borderRadius: BorderRadius.lg, borderWidth: 1, gap: Spacing.sm },
  rowMain: { flex: 1, alignItems: rtlAlign, gap: 3 },
  rowRefs: { fontSize: Fonts.sizes.sm, fontWeight: '800', textAlign: rtlText, writingDirection: 'rtl' },
  rowCount: { fontSize: Fonts.sizes.xs, fontWeight: '600' },
  rowBadge: { paddingHorizontal: Spacing.sm, paddingVertical: 5, borderRadius: BorderRadius.full },
  empty: { paddingVertical: 40, alignItems: 'center' },
  detailPad: { padding: Spacing.lg, gap: Spacing.sm },
  back: { flexDirection: 'row', alignItems: 'center', alignSelf: 'flex-start', paddingHorizontal: Spacing.md, paddingVertical: Spacing.sm, borderRadius: BorderRadius.full, gap: 6, maxWidth: width },
  backText: { fontSize: Fonts.sizes.sm, fontWeight: '800' },
  typeRow: { flexDirection: 'row', alignItems: 'center', alignSelf: 'flex-start', paddingHorizontal: Spacing.md, paddingVertical: 6, borderRadius: BorderRadius.full, gap: 6, marginBottom: Spacing.xs },
  typeText: { fontSize: Fonts.sizes.xs, fontWeight: '800' },
});
