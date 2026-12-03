import React, { useState } from 'react';
import { View, Text, StyleSheet, TouchableOpacity } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useTheme } from '../../context/ThemeContext';
import { Fonts, Spacing, BorderRadius, Shadows, rtlRow, rtlText } from '../../constants/theme';
import { placesLabel } from '../../services/arabicLabels';
import { LemmaSummary, occurrencesOf } from '../../services/concordanceRoots';
import OccurrenceRow from './OccurrenceRow';

const PAGE = 30;

interface LemmaCardProps {
  root: string;
  lemma: LemmaSummary;
}

/** One derived word of a root; expands to list every ayah it occurs in, 30 at a time. */
export default function LemmaCard({ root, lemma }: LemmaCardProps) {
  const { colors } = useTheme();
  const [open, setOpen] = useState(false);
  const [shown, setShown] = useState(PAGE);
  const occurrences = open ? occurrencesOf(root, lemma.lemma) : [];

  return (
    <View style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.borderLight }, Shadows.sm]}>
      <TouchableOpacity style={styles.head} onPress={() => setOpen(!open)} activeOpacity={0.8}>
        <Text style={[styles.lemma, { color: colors.text }]}>{lemma.lemma}</Text>
        <View style={[styles.count, { backgroundColor: colors.primaryLight }]}>
          <Text style={[styles.countText, { color: colors.primary }]}>{placesLabel(lemma.count)}</Text>
        </View>
        <Ionicons name={open ? 'chevron-up' : 'chevron-down'} size={20} color={colors.textLight} />
      </TouchableOpacity>

      {open && occurrences.slice(0, shown).map((occ, i) => <OccurrenceRow key={occ.join(':')} occurrence={occ} index={i} />)}

      {open && shown < occurrences.length && (
        <TouchableOpacity style={[styles.more, { backgroundColor: colors.primaryLight }]} onPress={() => setShown(shown + PAGE)}>
          <Text style={[styles.moreText, { color: colors.primary }]}>عرض المزيد</Text>
        </TouchableOpacity>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  card: { borderRadius: BorderRadius.lg, borderWidth: 1, padding: Spacing.md, marginBottom: Spacing.sm },
  head: { flexDirection: rtlRow, alignItems: 'center', gap: Spacing.sm },
  lemma: { flex: 1, fontSize: 22, fontFamily: Fonts.arabic.quran, textAlign: rtlText, lineHeight: 40 },
  count: { paddingHorizontal: Spacing.md, paddingVertical: 4, borderRadius: BorderRadius.full },
  countText: { fontSize: Fonts.sizes.xs, fontWeight: '800' },
  more: { marginTop: Spacing.sm, alignSelf: 'center', paddingHorizontal: Spacing.lg, paddingVertical: 8, borderRadius: BorderRadius.full },
  moreText: { fontSize: Fonts.sizes.sm, fontWeight: '800' },
});
