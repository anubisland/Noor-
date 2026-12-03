import React, { useState, useMemo, useEffect } from 'react';
import { View, Text, StyleSheet, ScrollView, TouchableOpacity, FlatList } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useTheme } from '../../context/ThemeContext';
import { Fonts, Spacing, BorderRadius, Shadows, rtlAlign, rtlText } from '../../constants/theme';
import Header from '../../components/ui/Header';
import { useAyahAudio } from '../../hooks/useAyahAudio';
import { malakEntries, MutashabihRef } from '../../data/mutashabihatMalak';
import { getAyah } from '../../data/quran';
import { surahsMetadata } from '../../data/metadata';

const toAr = (n: number | string) => String(n).replace(/[0-9]/g, (d) => '٠١٢٣٤٥٦٧٨٩'[parseInt(d, 10)]);
const surahName = (id: number) => surahsMetadata.find((s) => s.id === id)?.name ?? `سورة ${id}`;
const refLabel = (r: MutashabihRef) => `${surahName(r.surahId)} ${toAr(r.ayah)}`;
const ayahId = (r: MutashabihRef) => getAyah(r.surahId, r.ayah)?.id ?? 0;
const ayahText = (r: MutashabihRef) => getAyah(r.surahId, r.ayah)?.text ?? '';

export default function MutashabihatScreen() {
  const { colors } = useTheme();
  const { playingId, toggle } = useAyahAudio();
  const [mode, setMode] = useState<'surah' | 'juz'>('surah');
  const [selSurah, setSelSurah] = useState(2);
  const [selJuz, setSelJuz] = useState(1);
  const [activeId, setActiveId] = useState<string | null>(null);

  const surahsPresent = useMemo(() => [...new Set(malakEntries.map((e) => e.surahId))].sort((a, b) => a - b), []);
  const juzPresent = useMemo(() => [...new Set(malakEntries.map((e) => e.juz))].filter((j) => j > 0).sort((a, b) => a - b), []);

  useEffect(() => { setActiveId(null); }, [mode, selSurah, selJuz]);
  useEffect(() => { if (!surahsPresent.includes(selSurah) && surahsPresent[0]) setSelSurah(surahsPresent[0]); }, [mode, surahsPresent, selSurah]);
  useEffect(() => { if (mode === 'juz' && !juzPresent.includes(selJuz) && juzPresent[0]) setSelJuz(juzPresent[0]); }, [mode, juzPresent, selJuz]);

  const list = useMemo(() => (mode === 'surah' ? malakEntries.filter((e) => e.surahId === selSurah) : malakEntries.filter((e) => e.juz === selJuz)), [mode, selSurah, selJuz]);
  const active = activeId ? malakEntries.find((e) => e.id === activeId) || null : null;

  const chip = (a: boolean) => [styles.chip, { borderColor: a ? colors.primary : colors.border }, a && { backgroundColor: colors.primary }];
  const chipText = (a: boolean) => [styles.chipText, { color: a ? '#FFF' : colors.textSecondary }];

  const Verse = ({ r, i }: { r: MutashabihRef; i: number }) => (
    <View style={[styles.vcard, { backgroundColor: colors.surface, borderColor: colors.borderLight }]}>
      <View style={styles.vhead}>
        <Text style={[styles.vref, { color: colors.textSecondary }]}>{refLabel(r)}</Text>
        <TouchableOpacity onPress={() => toggle(ayahId(r))} style={[styles.audio, { backgroundColor: playingId === ayahId(r) ? colors.primary : colors.primaryLight }]} accessibilityLabel={playingId === ayahId(r) ? 'إيقاف' : 'تشغيل'}>
          <Ionicons name={playingId === ayahId(r) ? 'stop' : 'play'} size={16} color={playingId === ayahId(r) ? '#FFF' : colors.primary} />
        </TouchableOpacity>
      </View>
      <Text style={[styles.vtext, { color: colors.text }]} numberOfLines={0}>{ayahText(r)}</Text>
    </View>
  );

  return (
    <View style={[styles.container, { backgroundColor: colors.background }]}>
      <Header title="المتشابهات القرآنية" subtitle="تتبُّع الفروق بين الآيات وتوجيهها" showBack />

      <View style={[styles.tabs, { backgroundColor: colors.surfaceVariant }]}>
        {([['surah', 'بالسورة'], ['juz', 'بالجزء']] as ['surah' | 'juz', string][]).map(([k, label]) => (
          <TouchableOpacity key={k} onPress={() => setMode(k)} style={[styles.tab, mode === k && { backgroundColor: colors.primary }]}>
            <Text style={[styles.tabText, { color: mode === k ? '#FFF' : colors.textSecondary }]}>{label}</Text>
          </TouchableOpacity>
        ))}
      </View>

      {!active && (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.picker}>
          {mode === 'surah' ? surahsPresent.map((id) => { const a = id === selSurah; return <TouchableOpacity key={id} onPress={() => setSelSurah(id)} style={chip(a)}><Text style={chipText(a)}>{surahName(id)}</Text></TouchableOpacity>; })
            : juzPresent.map((jz) => { const a = jz === selJuz; return <TouchableOpacity key={jz} onPress={() => setSelJuz(jz)} style={chip(a)}><Text style={chipText(a)}>الجزء {toAr(jz)}</Text></TouchableOpacity>; })}
        </ScrollView>
      )}

      {active ? (
        <ScrollView contentContainerStyle={styles.detail} showsVerticalScrollIndicator={false}>
          <TouchableOpacity onPress={() => setActiveId(null)} style={[styles.back, { backgroundColor: colors.surfaceVariant }]}>
            <Ionicons name="arrow-back" size={16} color={colors.primary} />
            <Text style={[styles.backText, { color: colors.primary }]}>رجوع</Text>
          </TouchableOpacity>
          <Verse r={active.primary} i={0} />
          <View style={[styles.linkRow, { backgroundColor: colors.primaryLight }]}>
            <Ionicons name="swap-horizontal" size={16} color={colors.primary} />
            <Text style={[styles.linkText, { color: colors.primary }]}>مقابلة مع {toAr(active.parallels.length)}</Text>
          </View>
          {active.parallels.map((p, i) => <Verse key={ayahId(p)} r={p} i={i + 1} />)}
          {active.tawjeeh ? (
            <View style={[styles.taw, { backgroundColor: colors.surfaceVariant, borderColor: colors.borderLight }]}>
              <Text style={[styles.tawTitle, { color: colors.primary }]}>وجه الفرق والتوجيه</Text>
              <Text style={[styles.tawText, { color: colors.text }]} numberOfLines={0}>{active.tawjeeh.replace(/^والجواب[^:]*:\s*/, '')}</Text>
            </View>
          ) : null}
        </ScrollView>
      ) : (
        <FlatList
          data={list}
          keyExtractor={(e) => e.id}
          contentContainerStyle={styles.list}
          showsVerticalScrollIndicator={false}
          ListEmptyComponent={<View style={styles.empty}><Text style={{ color: colors.textSecondary }}>لا توجد متشابهات ضمن هذا الاختيار.</Text></View>}
          renderItem={({ item }) => (
            <TouchableOpacity onPress={() => setActiveId(item.id)} style={[styles.row, { backgroundColor: colors.surface, borderColor: colors.borderLight }, Shadows.sm]}>
              <View style={styles.rowMain}>
                <Text style={[styles.rowPrimary, { color: colors.text }]}>{refLabel(item.primary)}</Text>
                <Text style={[styles.rowPara, { color: colors.textSecondary }]} numberOfLines={1}>{item.parallels.map(refLabel).join(' · ')}</Text>
              </View>
              <Ionicons name="chevron-back" size={18} color={colors.textLight} />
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
  chip: { paddingHorizontal: Spacing.md, paddingVertical: 7, borderRadius: BorderRadius.full, borderWidth: 1 },
  chipText: { fontSize: Fonts.sizes.xs, fontWeight: '700' },
  list: { paddingHorizontal: Spacing.lg, paddingBottom: 40, gap: Spacing.sm },
  row: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', padding: Spacing.md, borderRadius: BorderRadius.lg, borderWidth: 1, gap: Spacing.sm },
  rowMain: { flex: 1, alignItems: rtlAlign, gap: 3 },
  rowPrimary: { fontSize: Fonts.sizes.md, fontWeight: '800', textAlign: rtlText, writingDirection: 'rtl' },
  rowPara: { fontSize: Fonts.sizes.xs, fontWeight: '600', textAlign: rtlText, writingDirection: 'rtl' },
  empty: { paddingVertical: 40, alignItems: 'center' },
  detail: { padding: Spacing.lg, gap: Spacing.sm },
  back: { flexDirection: 'row', alignItems: 'center', alignSelf: 'flex-start', paddingHorizontal: Spacing.md, paddingVertical: Spacing.sm, borderRadius: BorderRadius.full, gap: 6 },
  backText: { fontSize: Fonts.sizes.sm, fontWeight: '800' },
  vcard: { padding: Spacing.md, borderRadius: BorderRadius.lg, borderWidth: 1, gap: Spacing.sm },
  vhead: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  vref: { fontSize: Fonts.sizes.xs, fontWeight: '700' },
  audio: { width: 30, height: 30, borderRadius: 15, justifyContent: 'center', alignItems: 'center' },
  vtext: { fontSize: 22, fontFamily: Fonts.arabic.quran, lineHeight: 42, textAlign: rtlText, writingDirection: 'rtl' },
  linkRow: { flexDirection: 'row', alignItems: 'center', alignSelf: 'flex-start', paddingHorizontal: Spacing.md, paddingVertical: 5, borderRadius: BorderRadius.full, gap: 6 },
  linkText: { fontSize: Fonts.sizes.xs, fontWeight: '800' },
  taw: { padding: Spacing.md, borderRadius: BorderRadius.lg, borderWidth: 1, gap: 6 },
  tawTitle: { fontSize: Fonts.sizes.sm, fontWeight: '800' },
  tawText: { fontSize: Fonts.sizes.md, lineHeight: 28, textAlign: rtlText, writingDirection: 'rtl' },
});
