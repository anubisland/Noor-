import React from 'react';
import { View, Text, StyleSheet, TouchableOpacity } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useTheme } from '../../context/ThemeContext';
import { Fonts, Spacing, BorderRadius, Shadows, rtlRow, rtlText } from '../../constants/theme';
import { quranData } from '../../data/quran';
import { surahsMetadata } from '../../data/metadata';
import { audioService } from '../../services/audioService';
import { toArabicDigits } from '../../services/arabicLabels';
import { MUTASHABIHAT_BOOKS, MutashabihCard as CardData } from '../../services/mutashabihatBooks';
import QuoteCard from '../books/QuoteCard';

const findAyah = (surah: number, ayah: number) =>
  quranData.find((s) => s.id === surah)?.ayahs.find((a) => a.ayahNumber === ayah);

const surahName = (surah: number) =>
  (surahsMetadata.find((s) => s.id === surah)?.name ?? '').replace(/^سُورَةُ\s*/, '');

interface MutashabihCardProps {
  surahId: number;
  card: CardData;
}

/** The discussed ayah (centred, white), its similar ayahs (right-aligned, grey), then the scholars' explanations. */
export default function MutashabihCard({ surahId, card }: MutashabihCardProps) {
  const { colors } = useTheme();
  const primary = findAyah(surahId, card.ayah);
  if (__DEV__ && (!primary || card.related.some(([s, a]) => !findAyah(s, a)))) {
    console.warn(`MutashabihCard ${surahId}:${card.ayah}: ayah missing from quranData`, card.related);
  }

  return (
    <View style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.borderLight }, Shadows.sm]}>
      <View style={[styles.primaryBox, { backgroundColor: colors.surface, borderColor: colors.primary + '40' }]}>
        <View style={styles.primaryHead}>
          <View style={[styles.badge, { backgroundColor: colors.primaryLight }]}>
            <Ionicons name="bookmark" size={13} color={colors.primary} />
            <Text style={[styles.badgeText, { color: colors.primary }]}>الآية {toArabicDigits(card.ayah)}</Text>
          </View>
          {primary && (
            <TouchableOpacity onPress={() => audioService.playAyah(primary.id)} hitSlop={8}>
              <Ionicons name="volume-high" size={18} color={colors.primary} />
            </TouchableOpacity>
          )}
        </View>
        <Text style={[styles.primaryText, { color: colors.text }]}>
          {primary ? `${primary.text} ﴿${toArabicDigits(card.ayah)}﴾` : ''}
        </Text>
      </View>

      {card.related.map(([s, a]) => {
        const ayah = findAyah(s, a);
        if (!ayah) return null;
        return (
          <View key={`${s}:${a}`} style={[styles.relatedBox, { backgroundColor: colors.stripe, borderColor: colors.borderLight }]}>
            <Text style={[styles.relatedRef, { color: colors.primary }]}>
              {s === surahId ? 'في السورة نفسها' : `سورة ${surahName(s)}`} • الآية {toArabicDigits(a)}
            </Text>
            <Text style={[styles.relatedText, { color: colors.text }]}>{ayah.text}</Text>
          </View>
        );
      })}

      {card.sources.map((source, i) => (
        <QuoteCard key={`${source.book}-${i}`} book={MUTASHABIHAT_BOOKS[source.book]} text={source.text} />
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  card: { borderRadius: BorderRadius.lg, borderWidth: 1, padding: Spacing.md, marginBottom: Spacing.md, gap: Spacing.sm },
  primaryBox: { borderRadius: BorderRadius.md, borderWidth: 1.5, padding: Spacing.md, gap: Spacing.sm },
  primaryHead: { flexDirection: rtlRow, alignItems: 'center', justifyContent: 'space-between' },
  badge: {
    flexDirection: rtlRow,
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: Spacing.md,
    paddingVertical: 5,
    borderRadius: BorderRadius.full,
  },
  badgeText: { fontSize: Fonts.sizes.sm, fontWeight: '800' },
  primaryText: { fontSize: 22, fontFamily: Fonts.arabic.quran, lineHeight: 42, textAlign: 'center', writingDirection: 'rtl' },
  relatedBox: { borderRadius: BorderRadius.md, borderWidth: 1, padding: Spacing.md, gap: 4 },
  relatedRef: { fontSize: Fonts.sizes.xs, fontWeight: '800', textAlign: rtlText },
  relatedText: { fontSize: 20, fontFamily: Fonts.arabic.quran, lineHeight: 38, textAlign: rtlText, writingDirection: 'rtl' },
});
