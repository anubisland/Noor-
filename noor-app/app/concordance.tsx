import React, { useEffect, useMemo, useState } from 'react';
import { View, Text, StyleSheet, FlatList, TouchableOpacity, InteractionManager } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useTheme } from '../context/ThemeContext';
import { Fonts, Spacing, BorderRadius, rtlRow, rtlAlign, rtlText, stripeBg } from '../constants/theme';
import Header from '../components/ui/Header';
import SearchBar from '../components/ui/SearchBar';
import LemmaCard from '../components/concordance/LemmaCard';
import { formsLabel, placesLabel, toArabicDigits } from '../services/arabicLabels';
import { JAMID, ROOTS, TOTAL_OCCURRENCES, isJamid, lemmasOf, rootCount, searchRoots, warmWordIndex } from '../services/concordanceRoots';

const JAMID_HEADER = '__jamid__';

/** فهرس ألفاظ القرآن: roots A→Z (searchable by root or by any Quranic word), then a root's derived words and their places. */
export default function ConcordanceScreen() {
  const { colors } = useTheme();
  const [query, setQuery] = useState('');
  const [root, setRoot] = useState<string | null>(null);
  const searching = query.trim().length >= 2;
  // Roots, then a section of proper names and fixed nouns (as in the printed index).
  const roots = useMemo(() => (searching ? searchRoots(query) : [...ROOTS, JAMID_HEADER, ...JAMID]), [query, searching]);

  // Build the word-search index once the list has rendered, so the first search is instant.
  useEffect(() => {
    const task = InteractionManager.runAfterInteractions(warmWordIndex);
    return () => task.cancel();
  }, []);

  if (root) {
    const lemmas = lemmasOf(root);
    return (
      <View style={[styles.container, { backgroundColor: colors.background }]}>
        <Header
          title={isJamid(root) ? `لفظ «${root}»` : `جذر «${root}»`}
          subtitle={isJamid(root) ? placesLabel(rootCount(root)) : `${placesLabel(rootCount(root))} • ${formsLabel(lemmas.length)}`}
          showBack
          onBackPress={() => setRoot(null)}
        />
        <FlatList
          data={lemmas}
          keyExtractor={(l) => l.lemma}
          renderItem={({ item }) => <LemmaCard root={root} lemma={item} />}
          contentContainerStyle={styles.listContent}
        />
      </View>
    );
  }

  return (
    <View style={[styles.container, { backgroundColor: colors.background }]}>
      <Header title="فهرس ألفاظ القرآن" subtitle="مرتّب على الجذور" showBack />
      <SearchBar value={query} onChangeText={setQuery} placeholder="ابحث بالجذر أو بأي كلمة: رحم، يرحمكم، الرحمن..." />
      <FlatList
        data={roots}
        keyExtractor={(r) => r}
        initialNumToRender={20}
        contentContainerStyle={styles.listContent}
        ListHeaderComponent={
          <Text style={[styles.sectionTitle, { color: colors.text }]}>
            {searching
              ? `نتائج البحث (${toArabicDigits(roots.length)})`
              : `الجذور (${toArabicDigits(ROOTS.length)}) • ${placesLabel(TOTAL_OCCURRENCES)}`}
          </Text>
        }
        ListEmptyComponent={
          <Text style={[styles.empty, { color: colors.textSecondary }]}>لا يوجد جذر ولا كلمة في القرآن بهذا اللفظ</Text>
        }
        renderItem={({ item, index }) => item === JAMID_HEADER ? (
          <Text style={[styles.sectionTitle, styles.subSection, { color: colors.text }]}>
            الأعلام والألفاظ الجامدة ({toArabicDigits(JAMID.length)})
          </Text>
        ) : (
          <TouchableOpacity
            style={[styles.row, { backgroundColor: stripeBg(index, colors), borderColor: colors.borderLight }]}
            onPress={() => setRoot(item)}
          >
            <View style={[styles.rootBadge, { backgroundColor: colors.primaryLight }]}>
              <Text style={[styles.rootText, { color: colors.primary }]}>{item}</Text>
            </View>
            <View style={styles.rowInfo}>
              <Text style={[styles.rowMeta, { color: colors.text }]}>{placesLabel(rootCount(item))}</Text>
              <Text style={[styles.rowSub, { color: colors.textSecondary }]}>
                {isJamid(item) ? 'علَم أو لفظ جامد' : formsLabel(lemmasOf(item).length)}
              </Text>
            </View>
            <Ionicons name="chevron-back" size={20} color={colors.textLight} />
          </TouchableOpacity>
        )}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  listContent: { padding: Spacing.md, paddingBottom: 60 },
  sectionTitle: { fontSize: Fonts.sizes.md, fontWeight: '800', marginBottom: Spacing.sm, textAlign: rtlText },
  subSection: { marginTop: Spacing.lg },
  empty: { textAlign: 'center', paddingVertical: 40, fontSize: Fonts.sizes.sm, fontWeight: '600' },
  row: {
    flexDirection: rtlRow,
    alignItems: 'center',
    gap: Spacing.md,
    paddingHorizontal: Spacing.md,
    paddingVertical: Spacing.sm,
    borderRadius: BorderRadius.md,
    borderWidth: 1,
    marginBottom: 6,
  },
  rootBadge: { minWidth: 64, paddingHorizontal: Spacing.sm, paddingVertical: 6, borderRadius: BorderRadius.md, alignItems: 'center' },
  rootText: { fontSize: Fonts.sizes.lg, fontWeight: '800' },
  rowInfo: { flex: 1, alignItems: rtlAlign },
  rowMeta: { fontSize: Fonts.sizes.sm, fontWeight: '800', textAlign: rtlText },
  rowSub: { fontSize: Fonts.sizes.xs, fontWeight: '600', textAlign: rtlText },
});
