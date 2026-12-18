import React, { useMemo, useState } from 'react';
import { View, Text, StyleSheet, TouchableOpacity, Modal, FlatList, TextInput } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useTheme } from '../../context/ThemeContext';
import { Fonts, Spacing, BorderRadius, rtlRow, rtlAlign, rtlText, stripeBg } from '../../constants/theme';
import { surahsMetadata } from '../../data/metadata';

const stripTashkeel = (text: string) =>
  text.replace(/[ؐ-ًؚ-ٰٟۖ-ۭ]/g, '').replace(/ٱ/g, 'ا').trim();

interface SurahPickerModalProps {
  visible: boolean;
  onClose: () => void;
  onSelect: (surahId: number) => void;
  /** Entries this section has for a surah. */
  getCount: (surahId: number) => number;
  /** Subtitle for a surah with entries, e.g. «٥ مواضع». */
  countLabel: (count: number) => string;
  /** Subtitle for a surah without entries. */
  emptyLabel: string;
}

export default function SurahPickerModal({ visible, onClose, onSelect, getCount, countLabel, emptyLabel }: SurahPickerModalProps) {
  const { colors } = useTheme();
  const [search, setSearch] = useState('');

  const surahs = useMemo(() => {
    const q = stripTashkeel(search.trim());
    if (!q) return surahsMetadata;
    return surahsMetadata.filter(
      (s) => stripTashkeel(s.name).includes(q) || s.nameEn.toLowerCase().includes(q.toLowerCase()) || String(s.id) === q,
    );
  }, [search]);

  return (
    <Modal visible={visible} animationType="slide" transparent onRequestClose={onClose}>
      <View style={styles.overlay}>
        <View style={[styles.sheet, { backgroundColor: colors.background }]}>
          <View style={[styles.header, { borderBottomColor: colors.borderLight }]}>
            <Text style={[styles.title, { color: colors.text }]}>اختر السورة</Text>
            <TouchableOpacity onPress={onClose} accessibilityRole="button" accessibilityLabel="إغلاق">
              <Ionicons name="close" size={24} color={colors.text} />
            </TouchableOpacity>
          </View>

          <View style={[styles.searchBar, { backgroundColor: colors.surfaceVariant, borderColor: colors.border }]}>
            <Ionicons name="search" size={20} color={colors.textLight} />
            <TextInput
              value={search}
              onChangeText={setSearch}
              placeholder="ابحث عن سورة..."
              placeholderTextColor={colors.textLight}
              style={[styles.searchInput, { color: colors.text }]}
              textAlign="right"
            />
          </View>

          <FlatList
            data={surahs}
            keyExtractor={(item) => String(item.id)}
            renderItem={({ item, index }) => {
              const count = getCount(item.id);
              return (
                <TouchableOpacity
                  style={[styles.item, { backgroundColor: stripeBg(index, colors), borderBottomColor: colors.borderLight }]}
                  onPress={() => onSelect(item.id)}
                >
                  <View style={[styles.number, { backgroundColor: colors.primaryLight }]}>
                    <Text style={[styles.numberText, { color: colors.primary }]}>{item.id}</Text>
                  </View>
                  <View style={styles.info}>
                    <Text style={[styles.name, { color: colors.text }]}>{item.name}</Text>
                    <Text style={[styles.meta, { color: colors.textSecondary }]}>
                      {count > 0 ? countLabel(count) : emptyLabel}
                    </Text>
                  </View>
                  <Ionicons name="chevron-back" size={20} color={colors.textLight} />
                </TouchableOpacity>
              );
            }}
          />
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  overlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.45)', justifyContent: 'flex-end' },
  sheet: { height: '85%', borderTopLeftRadius: BorderRadius.xl, borderTopRightRadius: BorderRadius.xl, overflow: 'hidden' },
  header: {
    flexDirection: rtlRow,
    alignItems: 'center',
    justifyContent: 'space-between',
    padding: Spacing.lg,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  title: { fontSize: Fonts.sizes.lg, fontWeight: '800' },
  searchBar: {
    flexDirection: rtlRow,
    alignItems: 'center',
    gap: Spacing.sm,
    margin: Spacing.md,
    paddingHorizontal: Spacing.md,
    borderRadius: BorderRadius.md,
    borderWidth: 1,
  },
  searchInput: { flex: 1, paddingVertical: Spacing.sm, fontSize: Fonts.sizes.md },
  item: {
    flexDirection: rtlRow,
    alignItems: 'center',
    gap: Spacing.md,
    paddingHorizontal: Spacing.lg,
    paddingVertical: Spacing.md,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  number: { width: 36, height: 36, borderRadius: 18, alignItems: 'center', justifyContent: 'center' },
  numberText: { fontSize: Fonts.sizes.sm, fontWeight: '800' },
  info: { flex: 1, alignItems: rtlAlign },
  name: { fontSize: Fonts.sizes.md, fontWeight: '800', textAlign: rtlText },
  meta: { fontSize: Fonts.sizes.xs, fontWeight: '600', textAlign: rtlText },
});
