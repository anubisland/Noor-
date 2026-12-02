import React from 'react';
import { View, Text, StyleSheet, TouchableOpacity } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useTheme } from '../../context/ThemeContext';
import { Fonts, Spacing, BorderRadius, rtlRow, rtlAlign, rtlText } from '../../constants/theme';
import type { ComparedVerse } from '../../services/mutashabihatDiff';

type Props = {
  verse: ComparedVerse;
  surahLabel: string;
  ayahId: number;
  isPlaying: boolean;
  onToggle: (ayahId: number) => void;
};

export default function DiffVerse({ verse, surahLabel, ayahId, isPlaying, onToggle }: Props) {
  const { colors } = useTheme();
  return (
    <View style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.borderLight }]}>
      <View style={styles.header}>
        <Text style={[styles.ref, { color: colors.textSecondary }]}>
          {surahLabel} • الآية {verse.ayahNumber}
        </Text>
        <TouchableOpacity
          onPress={() => onToggle(ayahId)}
          style={[styles.audioBtn, { backgroundColor: isPlaying ? colors.primary : colors.primaryLight }]}
          accessibilityRole="button"
          accessibilityLabel={isPlaying ? 'إيقاف التلاوة' : 'تشغيل التلاوة'}
        >
          <Ionicons name={isPlaying ? 'stop' : 'play'} size={16} color={isPlaying ? '#FFF' : colors.primary} />
        </TouchableOpacity>
      </View>
      <Text style={[styles.verse, { color: colors.text }]} numberOfLines={0}>
        {verse.tokens.map((t, i) =>
          t.changed ? (
            <Text key={i} style={{ backgroundColor: colors.warningLight, color: colors.warning, fontWeight: '800' }}>
              {t.raw}
            </Text>
          ) : (
            <Text key={i}>{t.raw + ' '}</Text>
          )
        )}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    padding: Spacing.md,
    borderRadius: BorderRadius.lg,
    borderWidth: 1,
    gap: Spacing.sm,
  },
  header: {
    flexDirection: rtlRow,
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  ref: { fontSize: Fonts.sizes.xs, fontWeight: '700' },
  audioBtn: {
    width: 30,
    height: 30,
    borderRadius: 15,
    justifyContent: 'center',
    alignItems: 'center',
  },
  verse: {
    fontSize: 21,
    fontFamily: Fonts.arabic.quran,
    lineHeight: 40,
    textAlign: rtlText,
    writingDirection: 'rtl',
  },
});
