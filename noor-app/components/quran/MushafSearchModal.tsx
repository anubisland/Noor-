import React, { useState, useMemo } from 'react';
import {
  View, Text, StyleSheet, FlatList, TouchableOpacity, Modal,
  StatusBar, Platform, TextInput,
} from 'react-native';
import StatusBarSpacer from '../ui/StatusBarSpacer';
import { Ionicons } from '@expo/vector-icons';
import { useTheme } from '../../context/ThemeContext';
import { Fonts, Spacing, BorderRadius, Shadows, rtlRow, rtlText } from '../../constants/theme';
import { quranData } from '../../data/quran';
import { surahsMetadata } from '../../data/metadata';
import { normalizeArabic, normalizeWithMap, findOriginalRanges } from '../../services/arabicSearch';

interface MushafSearchModalProps {
  visible: boolean;
  onClose: () => void;
  // Called with the matched ayah's location so the reader can jump to its page.
  onJump: (surahId: number, page: number, ayahNumber: number) => void;
}

interface Match {
  surahId: number;
  surahName: string;
  ayahNumber: number;
  page: number;
  text: string;
}

const toArabicDigits = (n: number): string =>
  String(n).split('').map((d) => '٠١٢٣٤٥٦٧٨٩'[parseInt(d, 10)] || d).join('');

// Search every ayah by its Uthmani text, ignoring tashkeel and hamza forms,
// matching a word or any part of a phrase.
export default function MushafSearchModal({ visible, onClose, onJump }: MushafSearchModalProps) {
  const { colors } = useTheme();
  const [query, setQuery] = useState('');

  const results = useMemo((): Match[] => {
    const q = normalizeArabic(query.trim());
    if (!q || q.length < 2) return [];
    const found: Match[] = [];
    for (const surah of quranData) {
      const meta = surahsMetadata.find((s) => s.id === surah.id);
      for (const ayah of surah.ayahs) {
        if (normalizeArabic(ayah.text).includes(q)) {
          found.push({
            surahId: surah.id,
            surahName: meta?.name || '',
            ayahNumber: ayah.ayahNumber,
            page: ayah.page,
            text: ayah.text,
          });
          if (found.length >= 80) return found;
        }
      }
    }
    return found;
  }, [query]);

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

  return (
    <Modal visible={visible} animationType="slide" onRequestClose={onClose}>
      <View style={[styles.container, { backgroundColor: colors.background }]}>
        <StatusBarSpacer />

        <View style={[styles.header, { backgroundColor: colors.primary }]}>
          <View style={styles.headerRow}>
            <TouchableOpacity onPress={onClose} style={styles.closeBtn} hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }} accessibilityRole="button" accessibilityLabel="إغلاق">
              <Ionicons name="close" size={24} color="#FFF" />
            </TouchableOpacity>
            <Text style={styles.headerTitle}>بحث في المصحف الورقي</Text>
          </View>

          <View style={styles.searchWrap}>
            <Ionicons name="search" size={20} color="rgba(255,255,255,0.85)" style={styles.searchIcon} />
            <TextInput
              value={query}
              onChangeText={setQuery}
              placeholder="ابحث بآية أو جزء من آية..."
              placeholderTextColor="rgba(255,255,255,0.6)"
              style={styles.input}
              autoFocus
              textAlign="right"
            />
            {query.length > 0 && (
              <TouchableOpacity onPress={() => setQuery('')} hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}>
                <Ionicons name="close-circle" size={20} color="rgba(255,255,255,0.85)" />
              </TouchableOpacity>
            )}
          </View>
        </View>

        {query.trim().length < 2 ? (
          <View style={styles.emptyState}>
            <Ionicons name="book-outline" size={60} color={colors.textLight} />
            <Text style={[styles.emptyTitle, { color: colors.text }]}>ابحث في آيات المصحف</Text>
            <Text style={[styles.emptySubtitle, { color: colors.textSecondary }]}>
              اكتب كلمة أو جزء من آية، وسيأخذك البحث إلى صفحتها في المصحف الورقي
            </Text>
          </View>
        ) : results.length === 0 ? (
          <View style={styles.emptyState}>
            <Ionicons name="search-outline" size={48} color={colors.textLight} />
            <Text style={[styles.emptyTitle, { color: colors.textSecondary }]}>لا توجد نتائج لـ "{query}"</Text>
          </View>
        ) : (
          <FlatList
            data={results}
            keyExtractor={(item) => `${item.surahId}_${item.ayahNumber}`}
            contentContainerStyle={styles.listContent}
            ListHeaderComponent={
              <Text style={[styles.resultCount, { color: colors.textSecondary }]}>
                {results.length} نتيجة
              </Text>
            }
            renderItem={({ item, index }) => (
              <TouchableOpacity
                style={[styles.resultItem, { backgroundColor: index % 2 === 0 ? colors.surface : colors.surfaceVariant, borderColor: colors.borderLight }, Shadows.sm]}
                onPress={() => { onJump(item.surahId, item.page, item.ayahNumber); onClose(); }}
              >
                <View style={styles.resultRefRow}>
                  <Ionicons name="book" size={16} color={colors.primary} />
                  <Text style={[styles.resultRef, { color: colors.primary }]}>
                    {item.surahName} • آية {toArabicDigits(item.ayahNumber)} • صفحة {toArabicDigits(item.page)}
                  </Text>
                </View>
                <Text style={[styles.resultText, { color: colors.text }]} numberOfLines={2}>
                  {highlight(item.text)}
                </Text>
              </TouchableOpacity>
            )}
          />
        )}
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  header: {
    paddingTop: Platform.OS === 'ios' ? 50 : 10,
    paddingBottom: Spacing.md,
    paddingHorizontal: Spacing.lg,
  },
  headerRow: { flexDirection: rtlRow, alignItems: 'center', gap: Spacing.md, marginBottom: Spacing.sm },
  closeBtn: { padding: Spacing.xs },
  headerTitle: { color: '#FFF', fontSize: Fonts.sizes.title, fontWeight: '800' },
  searchWrap: {
    flexDirection: rtlRow,
    alignItems: 'center',
    backgroundColor: 'rgba(255,255,255,0.16)',
    borderRadius: BorderRadius.lg,
    paddingHorizontal: Spacing.md,
    paddingVertical: Spacing.sm,
    gap: Spacing.sm,
  },
  searchIcon: { marginHorizontal: 2 },
  input: {
    flex: 1,
    color: '#FFF',
    fontSize: Fonts.sizes.md,
    writingDirection: 'rtl',
    textAlign: rtlText,
    paddingVertical: 2,
  },
  emptyState: { flex: 1, justifyContent: 'center', alignItems: 'center', gap: Spacing.md, paddingHorizontal: Spacing.xxl },
  emptyTitle: { fontSize: Fonts.sizes.xl, fontWeight: '700', textAlign: 'center' },
  emptySubtitle: { fontSize: Fonts.sizes.md, textAlign: 'center', lineHeight: 22 },
  listContent: { padding: Spacing.md, paddingBottom: 100 },
  resultCount: { fontSize: Fonts.sizes.sm, fontWeight: '700', marginBottom: Spacing.sm, marginHorizontal: Spacing.sm, textAlign: rtlText },
  resultItem: { padding: Spacing.md, borderRadius: BorderRadius.lg, borderWidth: 1, marginBottom: Spacing.sm },
  resultRefRow: { flexDirection: rtlRow, alignItems: 'center', gap: Spacing.sm, marginBottom: Spacing.sm },
  resultRef: { fontSize: Fonts.sizes.sm, fontWeight: '800', color: '#1B7F5A', textAlign: rtlText },
  resultText: { fontSize: Fonts.sizes.lg, lineHeight: 32, textAlign: rtlText, writingDirection: 'rtl' },
});
