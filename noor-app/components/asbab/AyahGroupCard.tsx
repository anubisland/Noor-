import React from 'react';
import { View, Text, StyleSheet, TouchableOpacity } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { useTheme } from '../../context/ThemeContext';
import { Fonts, Spacing, BorderRadius, Shadows, rtlRow } from '../../constants/theme';
import { quranData } from '../../data/quran';
import { audioService } from '../../services/audioService';
import { toArabicDigits } from '../../services/arabicLabels';
import { ASBAB_BOOKS, AsbabGroup, AsbabSource } from '../../services/asbabBooks';
import QuoteCard from '../books/QuoteCard';


function ayahLabel(ayahs: number[]): string {
  if (ayahs.length === 0) return 'عن السورة عامة';
  const first = ayahs[0];
  const last = ayahs[ayahs.length - 1];
  return last > first ? `الآيات ${toArabicDigits(first)}–${toArabicDigits(last)}` : `الآية ${toArabicDigits(first)}`;
}

/** al-Wahidi's passages open with his own heading line («قوله تعالى: {...} [n].»). */
function splitHeading(source: AsbabSource): { heading?: string; text: string } {
  const [first, ...rest] = source.text.split('\n');
  if (source.book === 'wahidi' && first.startsWith('قوله تعالى') && rest.length) {
    return { heading: first, text: rest.join('\n') };
  }
  return { text: source.text };
}

interface AyahGroupCardProps {
  surahId: number;
  group: AsbabGroup;
}

/** One ayah (or ayah range) with every book passage about its occasion of revelation. */
export default function AyahGroupCard({ surahId, group }: AyahGroupCardProps) {
  const { colors } = useTheme();
  const router = useRouter();
  const surah = quranData.find((s) => s.id === surahId);
  const ayahObjs = group.ayahs
    .map((n) => surah?.ayahs.find((a) => a.ayahNumber === n))
    .filter((a): a is NonNullable<typeof a> => Boolean(a));

  return (
    <View style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.borderLight }, Shadows.sm]}>
      <View style={styles.headerRow}>
        <View style={[styles.ayahBadge, { backgroundColor: colors.primaryLight }]}>
          <Ionicons name="bookmark" size={13} color={colors.primary} />
          <Text style={[styles.ayahBadgeText, { color: colors.primary }]}>{ayahLabel(group.ayahs)}</Text>
        </View>
        <Text style={[styles.sourceCount, { color: colors.textSecondary }]}>
          {group.sources.length === 1 ? 'نص واحد' : group.sources.length === 2 ? 'نصّان' : `${toArabicDigits(group.sources.length)} نصوص`}
        </Text>
      </View>

      {ayahObjs.length > 0 && (
        <View style={[styles.verseBox, { backgroundColor: colors.background, borderColor: colors.borderLight }]}>
          <Text style={[styles.verseText, { color: colors.text }]}>
            {ayahObjs.map((a) => `${a.text} ﴿${toArabicDigits(a.ayahNumber)}﴾`).join(' ')}
          </Text>
          <View style={styles.verseActions}>
            <TouchableOpacity
              style={[styles.actionBtn, { backgroundColor: colors.primaryLight }]}
              onPress={() => audioService.playAyah(ayahObjs[0].id)}
            >
              <Ionicons name="volume-high" size={15} color={colors.primary} />
              <Text style={[styles.actionText, { color: colors.primary }]}>استمع</Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={[styles.actionBtn, { backgroundColor: colors.primaryLight }]}
              onPress={() => router.push(`/surah/${surahId}`)}
            >
              <Ionicons name="book-outline" size={15} color={colors.primary} />
              <Text style={[styles.actionText, { color: colors.primary }]}>في المصحف</Text>
            </TouchableOpacity>
          </View>
        </View>
      )}

      {group.sources.map((source, i) => (
        <QuoteCard key={`${source.book}-${i}`} book={ASBAB_BOOKS[source.book]} {...splitHeading(source)} />
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    borderRadius: BorderRadius.lg,
    borderWidth: 1,
    padding: Spacing.md,
    marginBottom: Spacing.md,
  },
  headerRow: { flexDirection: rtlRow, alignItems: 'center', justifyContent: 'space-between' },
  ayahBadge: {
    flexDirection: rtlRow,
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: Spacing.md,
    paddingVertical: 5,
    borderRadius: BorderRadius.full,
  },
  ayahBadgeText: { fontSize: Fonts.sizes.sm, fontWeight: '800' },
  sourceCount: { fontSize: Fonts.sizes.xs, fontWeight: '700' },
  verseBox: { marginTop: Spacing.sm, borderRadius: BorderRadius.md, borderWidth: 1, padding: Spacing.md, gap: Spacing.sm },
  verseText: {
    fontSize: 21,
    fontFamily: Fonts.arabic.quran,
    lineHeight: 40,
    textAlign: 'center',
    writingDirection: 'rtl',
  },
  verseActions: { flexDirection: rtlRow, justifyContent: 'center', gap: Spacing.sm },
  actionBtn: {
    flexDirection: rtlRow,
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: Spacing.md,
    paddingVertical: 6,
    borderRadius: BorderRadius.full,
  },
  actionText: { fontSize: Fonts.sizes.xs, fontWeight: '800' },
});
