import React from 'react';
import { Text, StyleSheet, TouchableOpacity } from 'react-native';
import { useRouter } from 'expo-router';
import { useTheme } from '../../context/ThemeContext';
import { Fonts, Spacing, BorderRadius, rtlText, stripeBg } from '../../constants/theme';
import { surahsMetadata } from '../../data/metadata';
import { toArabicDigits } from '../../services/arabicLabels';
import { ayahWords, Occurrence } from '../../services/concordanceRoots';

const surahName = (surah: number) =>
  (surahsMetadata.find((s) => s.id === surah)?.name ?? '').replace(/^سُورَةُ\s*/, '');

interface OccurrenceRowProps {
  occurrence: Occurrence;
  index: number;
}

/** One place a word occurs: the ayah with that word highlighted; tap opens the surah. */
export default function OccurrenceRow({ occurrence: [surah, ayah, word], index }: OccurrenceRowProps) {
  const { colors } = useTheme();
  const router = useRouter();
  const aw = ayahWords(surah, ayah);
  const target = aw ? aw.wordToken[word] : -1;
  if (__DEV__ && (!aw || target === undefined)) {
    console.warn(`OccurrenceRow ${surah}:${ayah}:${word}: word not found in quranData`);
  }

  return (
    <TouchableOpacity
      style={[styles.row, { backgroundColor: stripeBg(index, colors), borderColor: colors.borderLight }]}
      onPress={() => router.push(`/surah/${surah}`)}
      activeOpacity={0.8}
    >
      <Text style={[styles.ref, { color: colors.primary }]}>
        سورة {surahName(surah)} • الآية {toArabicDigits(ayah)}
      </Text>
      <Text style={[styles.ayah, { color: colors.text }]}>
        {aw?.tokens.map((t, i) => (
          <Text key={i} style={i === target ? [styles.hit, { color: colors.primary, backgroundColor: colors.primaryLight }] : undefined}>
            {t}
            {i < aw.tokens.length - 1 ? ' ' : ''}
          </Text>
        ))}
      </Text>
    </TouchableOpacity>
  );
}

const styles = StyleSheet.create({
  row: { borderRadius: BorderRadius.md, borderWidth: 1, padding: Spacing.md, marginTop: 6, gap: 4 },
  ref: { fontSize: Fonts.sizes.xs, fontWeight: '800', textAlign: rtlText },
  ayah: { fontSize: 19, fontFamily: Fonts.arabic.quran, lineHeight: 38, textAlign: rtlText, writingDirection: 'rtl' },
  hit: { fontWeight: '700', borderRadius: 4 },
});
