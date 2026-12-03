import React, { useState } from 'react';
import { View, Text, StyleSheet, TouchableOpacity } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useTheme } from '../../context/ThemeContext';
import { Fonts, Spacing, BorderRadius, rtlRow, rtlText } from '../../constants/theme';

const PREVIEW_CHARS = 520;

export interface QuoteBook {
  /** Shown as «قال الإمام <author>»; bibliographic details live in Settings → مصادر وتوثيق الأقسام. */
  author: string;
  accent: { light: string; dark: string };
  tint: { light: string; dark: string };
}

interface QuoteCardProps {
  book: QuoteBook;
  text: string;
  /** The book's own heading line, shown bold above the passage (e.g. al-Wahidi's «قوله تعالى: …»). */
  heading?: string;
}

/** One verbatim passage from a classical book, tinted by book, collapsible when long. */
export default function QuoteCard({ book, text, heading }: QuoteCardProps) {
  const { colors, isDark } = useTheme();
  const [expanded, setExpanded] = useState(false);
  const accent = isDark ? book.accent.dark : book.accent.light;
  const tint = isDark ? book.tint.dark : book.tint.light;
  const isLong = text.length > PREVIEW_CHARS;
  const shown = expanded || !isLong ? text : text.slice(0, PREVIEW_CHARS).replace(/\s+\S*$/, '') + ' …';

  return (
    <View style={[styles.card, { backgroundColor: tint, borderColor: accent + '33' }]}>
      <View style={[styles.accentBar, { backgroundColor: accent }]} />
      <View style={styles.inner}>
        <View style={styles.titleRow}>
          <View style={[styles.bookIcon, { backgroundColor: accent + '22' }]}>
            <Ionicons name="library-outline" size={15} color={accent} />
          </View>
          <Text style={[styles.bookTitle, { color: accent }]}>قال الإمام {book.author}</Text>
        </View>
        {heading ? <Text style={[styles.heading, { color: colors.text }]}>{heading}</Text> : null}
        <Text style={[styles.body, { color: colors.text }]}>{shown}</Text>
        {isLong && (
          <TouchableOpacity onPress={() => setExpanded(!expanded)} style={styles.moreBtn}>
            <Text style={[styles.moreText, { color: accent }]}>{expanded ? 'إخفاء' : 'عرض النص كاملاً'}</Text>
            <Ionicons name={expanded ? 'chevron-up' : 'chevron-down'} size={14} color={accent} />
          </TouchableOpacity>
        )}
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
  heading: { fontSize: Fonts.sizes.sm, fontWeight: '800', lineHeight: 26, textAlign: rtlText, writingDirection: 'rtl' },
  body: { fontSize: Fonts.sizes.md, lineHeight: 30, textAlign: rtlText, writingDirection: 'rtl' },
  moreBtn: { flexDirection: rtlRow, alignItems: 'center', gap: 4, alignSelf: 'flex-start' },
  moreText: { fontSize: Fonts.sizes.sm, fontWeight: '800' },
});
