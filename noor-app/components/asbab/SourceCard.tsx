import React, { useState } from 'react';
import { View, Text, StyleSheet, TouchableOpacity } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useTheme } from '../../context/ThemeContext';
import { Fonts, Spacing, BorderRadius, rtlRow, rtlText } from '../../constants/theme';
import { ASBAB_BOOKS, AsbabSource } from '../../services/asbabBooks';

const PREVIEW_CHARS = 520;

interface SourceCardProps {
  source: AsbabSource;
}

/** One verbatim quotation from a classical book, tinted by book. */
export default function SourceCard({ source }: SourceCardProps) {
  const { colors, isDark } = useTheme();
  const [expanded, setExpanded] = useState(false);
  const book = ASBAB_BOOKS[source.book];
  const accent = isDark ? book.accent.dark : book.accent.light;
  const tint = isDark ? book.tint.dark : book.tint.light;

  // Wahidi passages start with the book's own heading line («قوله تعالى: {...} [n].»).
  const [first, ...restLines] = source.text.split('\n');
  const hasHeading = source.book === 'wahidi' && first.startsWith('قوله تعالى');
  const body = hasHeading ? restLines.join('\n') : source.text;
  const isLong = body.length > PREVIEW_CHARS;
  const shown = expanded || !isLong ? body : body.slice(0, PREVIEW_CHARS).replace(/\s+\S*$/, '') + ' …';

  return (
    <View style={[styles.card, { backgroundColor: tint, borderColor: accent + '33' }]}>
      <View style={[styles.accentBar, { backgroundColor: accent }]} />
      <View style={styles.inner}>
        <View style={styles.titleRow}>
          <View style={[styles.bookIcon, { backgroundColor: accent + '22' }]}>
            <Ionicons name="library-outline" size={15} color={accent} />
          </View>
          <Text style={[styles.bookTitle, { color: accent }]}>
            {book.title} — {book.author}
          </Text>
          <Text style={[styles.died, { color: colors.textSecondary }]}>ت {book.died}</Text>
        </View>

        {hasHeading && <Text style={[styles.heading, { color: colors.text }]}>{first}</Text>}
        <Text style={[styles.body, { color: colors.text }]}>{shown}</Text>

        {isLong && (
          <TouchableOpacity onPress={() => setExpanded(!expanded)} style={styles.moreBtn}>
            <Text style={[styles.moreText, { color: accent }]}>{expanded ? 'إخفاء' : 'عرض النص كاملاً'}</Text>
            <Ionicons name={expanded ? 'chevron-up' : 'chevron-down'} size={14} color={accent} />
          </TouchableOpacity>
        )}

        <Text style={[styles.citation, { color: colors.textSecondary }]}>
          نقلاً بنصّه عن «{book.title}» للإمام {book.author}
        </Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    flexDirection: rtlRow,
    borderRadius: BorderRadius.md,
    borderWidth: 1,
    overflow: 'hidden',
    marginTop: Spacing.sm,
  },
  accentBar: { width: 4 },
  inner: { flex: 1, padding: Spacing.md, gap: 6 },
  titleRow: { flexDirection: rtlRow, alignItems: 'center', gap: 6 },
  bookIcon: { width: 26, height: 26, borderRadius: 13, alignItems: 'center', justifyContent: 'center' },
  bookTitle: { flex: 1, fontSize: Fonts.sizes.sm, fontWeight: '800', textAlign: rtlText },
  died: { fontSize: Fonts.sizes.xs, fontWeight: '600' },
  heading: { fontSize: Fonts.sizes.sm, fontWeight: '800', lineHeight: 26, textAlign: rtlText, writingDirection: 'rtl' },
  body: { fontSize: Fonts.sizes.md, lineHeight: 30, textAlign: rtlText, writingDirection: 'rtl' },
  moreBtn: { flexDirection: rtlRow, alignItems: 'center', gap: 4, alignSelf: 'flex-start' },
  moreText: { fontSize: Fonts.sizes.sm, fontWeight: '800' },
  citation: { fontSize: Fonts.sizes.xs, fontWeight: '600', marginTop: 2, textAlign: rtlText },
});
