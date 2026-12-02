import React, { useState, useMemo } from 'react';
import { View, Text, StyleSheet, FlatList, TouchableOpacity, StatusBar, Platform } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { useTheme } from '../context/ThemeContext';
import { Fonts, Spacing, BorderRadius, Shadows, rtlRow, rtlText, stripeBg } from '../constants/theme';
import SearchBar from '../components/ui/SearchBar';
import { searchConcordance, concordanceStats, topFrequentWords, WordOccurrence } from '../services/concordance';
import { normalizeArabic, normalizeWithMap, findOriginalRanges } from '../services/arabicSearch';

const toArabicDigits = (n: number): string =>
  String(n).split('').map((d) => '٠١٢٣٤٥٦٧٨٩'[parseInt(d, 10)] || d).join('');

export default function ConcordanceScreen() {
  const { colors } = useTheme();
  const router = useRouter();
  const [query, setQuery] = useState('');
  const [limit, setLimit] = useState(200);
  const [stats] = useState(() => concordanceStats());
  const top = useMemo(() => topFrequentWords(60), []);

  const result = useMemo(() => searchConcordance(query, limit), [query, limit]);

  const onQueryChange = (t: string) => { setQuery(t); setLimit(200); };

  const highlight = (text: string) => {
    const q = normalizeArabic(query.trim());
    if (!q) return <Text>{text}</Text>;
    const { normalized, map } = normalizeWithMap(text);
    const ranges = findOriginalRanges(normalized, map, q);
    if (ranges.length === 0) return <Text>{text}</Text>;
    const nodes: React.ReactNode[] = [];
    let cursor = 0;
    ranges.forEach(([start, end], i) => {
      if (start > cursor) nodes.push(<Text key={`t${i}`}>{text.slice(cursor, start)}</Text>);
      nodes.push(
        <Text key={`h${i}`} style={{ backgroundColor: colors.warningLight, color: colors.warning, fontWeight: '700' }}>
          {text.slice(start, end)}
        </Text>
      );
      cursor = end;
    });
    if (cursor < text.length) nodes.push(<Text key="tail">{text.slice(cursor)}</Text>);
    return <Text>{nodes}</Text>;
  };

  const openOccurrence = (o: WordOccurrence) => {
    router.push({ pathname: `/surah/${o.surahId}`, params: { initialAyah: String(o.ayahNumber) } });
  };

  return (
    <View style={[styles.container, { backgroundColor: colors.background }]}>
      <StatusBar barStyle="light-content" backgroundColor={colors.primary} />

      <View style={[styles.header, { backgroundColor: colors.primary }]}>
        <View style={styles.headerRow}>
          <TouchableOpacity
            onPress={() => { if (router.canGoBack()) router.back(); else router.replace('/'); }}
            style={styles.backBtn}
            hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
          >
            <Ionicons name="arrow-forward" size={24} color="#FFF" />
          </TouchableOpacity>
          <Text style={styles.headerTitle}>فهرس ألفاظ القرآن</Text>
        </View>
        <Text style={styles.headerSubtitle}>
          ابحث عن كلمة لترى كل مواضعها في القرآن ({toArabicDigits(stats.distinctWords)} لفظًا)
        </Text>
        <Text style={styles.headerSource}>
          مفهرس ألفاظ مبني من نصّ القرآن داخل التطبيق • بمنهجية مستوحاة من المعجم المفهرس لعبد الباقي
        </Text>
      </View>

      <SearchBar value={query} onChangeText={setQuery} placeholder="اكتب كلمة للبحث في كل مواضعها..." autoFocus />

      {query.trim().length < 2 ? (
        <FlatList
          data={top}
          keyExtractor={(it) => it.word}
          contentContainerStyle={styles.listContent}
          ListHeaderComponent={
            <View style={styles.topIntro}>
              <Text style={[styles.topIntroTitle, { color: colors.text }]}>أكثر الألفاظ تكرارًا</Text>
              <Text style={[styles.topIntroNote, { color: colors.textSecondary }]}>
                أعلى ٦٠ لفظًا في القرآن بحسب عدد مواضعها، من فهرس التطبيق نفسه (بمنهجية المعجم المفهرس).
                اختر كلمة لعرض كل مواضعها.
              </Text>
            </View>
          }
          renderItem={({ item, index }) => (
            <TouchableOpacity
              style={[styles.item, { backgroundColor: stripeBg(index, colors), borderColor: colors.borderLight }, Shadows.sm]}
              onPress={() => setQuery(item.word)}
              activeOpacity={0.7}
            >
              <View style={styles.itemRefRow}>
                <Text style={[styles.itemRef, { color: colors.textLight }]}>{toArabicDigits(index + 1)}</Text>
                <Text style={[styles.topWord, { color: colors.text }]}>{item.word}</Text>
                <Text style={[styles.topCount, { color: colors.primary }]}>({toArabicDigits(item.count)})</Text>
              </View>
            </TouchableOpacity>
          )}
        />
      ) : (
        <FlatList
          data={result.exact}
          keyExtractor={(item) => `${item.surahId}_${item.ayahNumber}`}
          contentContainerStyle={styles.listContent}
          onEndReachedThreshold={0.4}
          onEndReached={() => { if (result.totalExact > result.exact.length) setLimit((l) => l + 200); }}
          ListHeaderComponent={
            <>
              {result.exact.length === 0 ? (
                <Text style={[styles.noExact, { color: colors.textSecondary }]}>
                  لا توجد كلمة مطابقة تمامًا لـ "{query}" — جرّب الكلمات ذات الصلة بالأسفل.
                </Text>
              ) : (
                <Text style={[styles.resultCount, { color: colors.textSecondary }]}>
                  {result.totalExact > result.exact.length
                    ? `عرض ${toArabicDigits(result.exact.length)} من ${toArabicDigits(result.totalExact)} موضعًا — اسحب لتحميل المزيد`
                    : `${toArabicDigits(result.exact.length)} موضع للكلمة`}
                </Text>
              )}
              {result.relatedWords.length > 0 && (
                <View style={styles.relatedWrap}>
                  <Text style={[styles.relatedTitle, { color: colors.text }]}>كلمات ذات صلة</Text>
                  <View style={styles.chipsWrap}>
                    {result.relatedWords.map((w) => (
                      <TouchableOpacity
                        key={w.word}
                        style={[styles.chip, { backgroundColor: colors.surfaceVariant, borderColor: colors.border }]}
                        onPress={() => setQuery(w.word)}
                      >
                        <Text style={[styles.chipText, { color: colors.primary }]}>
                          {w.word} ({toArabicDigits(w.count)})
                        </Text>
                      </TouchableOpacity>
                    ))}
                  </View>
                </View>
              )}
            </>
          }
          renderItem={({ item, index }) => (
            <TouchableOpacity
              style={[styles.item, { backgroundColor: stripeBg(index, colors), borderColor: colors.borderLight }, Shadows.sm]}
              onPress={() => openOccurrence(item)}
              activeOpacity={0.7}
            >
              <View style={styles.itemRefRow}>
                <Text style={[styles.itemRef, { color: colors.primary }]}>
                  سورة {item.surahName} • الآية {toArabicDigits(item.ayahNumber)} • صفحة {toArabicDigits(item.page)}
                </Text>
              </View>
              <Text style={[styles.itemText, { color: colors.text }]} numberOfLines={2}>
                {highlight(item.ayahText)}
              </Text>
            </TouchableOpacity>
          )}
          ListEmptyComponent={
            query.trim().length >= 2 && result.exact.length === 0 ? null : null
          }
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  header: {
    paddingTop: Platform.OS === 'ios' ? 50 : (StatusBar.currentHeight || 0) + 10,
    paddingBottom: Spacing.xl,
    paddingHorizontal: Spacing.lg,
  },
  headerRow: { flexDirection: rtlRow, alignItems: 'center', gap: Spacing.md },
  backBtn: { padding: Spacing.xs },
  headerTitle: { color: '#FFF', fontSize: Fonts.sizes.title, fontWeight: '800' },
  headerSubtitle: { color: 'rgba(255,255,255,0.8)', fontSize: Fonts.sizes.sm, marginTop: Spacing.xs },
  headerSource: { color: 'rgba(255,255,255,0.65)', fontSize: Fonts.sizes.xs, marginTop: 6, textAlign: 'center' },
  emptyState: { flex: 1, justifyContent: 'center', alignItems: 'center', gap: Spacing.md, paddingHorizontal: Spacing.xxl },
  emptyTitle: { fontSize: Fonts.sizes.xl, fontWeight: '700', textAlign: 'center' },
  emptySubtitle: { fontSize: Fonts.sizes.md, textAlign: 'center', lineHeight: 22 },
  topIntro: { marginBottom: Spacing.md, paddingHorizontal: Spacing.xs },
  topIntroTitle: { fontSize: Fonts.sizes.lg, fontWeight: '800', textAlign: rtlText, writingDirection: 'rtl' },
  topIntroNote: { fontSize: Fonts.sizes.sm, lineHeight: 22, marginTop: 6, textAlign: rtlText, writingDirection: 'rtl' },
  topWord: { fontSize: Fonts.sizes.lg, fontWeight: '700', textAlign: rtlText, writingDirection: 'rtl', flex: 1 },
  topCount: { fontSize: Fonts.sizes.sm, fontWeight: '800' },
  listContent: { padding: Spacing.md, paddingBottom: 100 },
  resultCount: { fontSize: Fonts.sizes.sm, fontWeight: '700', marginBottom: Spacing.sm, textAlign: rtlText },
  noExact: { fontSize: Fonts.sizes.md, fontWeight: '700', marginBottom: Spacing.md, textAlign: rtlText, writingDirection: 'rtl' },
  relatedWrap: { marginBottom: Spacing.md },
  relatedTitle: { fontSize: Fonts.sizes.md, fontWeight: '800', marginBottom: Spacing.xs, textAlign: rtlText, writingDirection: 'rtl' },
  chipsWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, ...(Platform.OS === 'web' ? { direction: 'rtl' as any } : {}) },
  chip: { paddingHorizontal: Spacing.sm, paddingVertical: 5, borderRadius: BorderRadius.full, borderWidth: 1 },
  chipText: { fontSize: 13, fontWeight: '700' },
  item: { padding: Spacing.md, borderRadius: BorderRadius.lg, borderWidth: 1, marginBottom: Spacing.sm },
  itemRefRow: { flexDirection: rtlRow, alignItems: 'center', marginBottom: Spacing.sm },
  itemRef: { fontSize: Fonts.sizes.sm, fontWeight: '800', color: '#1B7F5A', textAlign: rtlText },
  itemText: { fontSize: Fonts.sizes.lg, lineHeight: 32, textAlign: rtlText, writingDirection: 'rtl' },
});
