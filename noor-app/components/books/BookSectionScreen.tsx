import React, { useState } from 'react';
import { View, Text, StyleSheet, TouchableOpacity, FlatList } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useTheme } from '../../context/ThemeContext';
import { Fonts, Spacing, BorderRadius, Shadows, rtlRow, rtlAlign, rtlText, stripeBg } from '../../constants/theme';
import Header from '../ui/Header';
import SurahPickerModal from './SurahPickerModal';
import { surahsMetadata } from '../../data/metadata';
import { placesLabel, toArabicDigits } from '../../services/arabicLabels';

export interface BookSectionConfig<T> {
  /** Section name, e.g. «أسباب النزول». */
  title: string;
  surahs: number[];
  total: number;
  getItems: (surahId: number) => T[];
  keyOf: (item: T, index: number) => string;
  renderItem: (surahId: number, item: T) => React.ReactElement;
  /** Shown for a surah with no entries. */
  emptyText: string;
  /** Picker subtitle for a surah with / without entries. */
  pickerCountLabel: (count: number) => string;
  pickerEmptyLabel: string;
}

interface BookSectionScreenProps<T> {
  config: BookSectionConfig<T>;
  /** Surah to open directly (from the route); 0 = the surah list. */
  initialSurahId?: number;
}

/** A book-sourced section: an ordered surah list, then the selected surah's cards. */
export default function BookSectionScreen<T>({ config, initialSurahId = 0 }: BookSectionScreenProps<T>) {
  const [viewSurahId, setViewSurahId] = useState(0);
  const surahId = viewSurahId > 0 ? viewSurahId : initialSurahId;
  const [pickerOpen, setPickerOpen] = useState(false);
  const { colors } = useTheme();
  const surahMeta = surahsMetadata.find((s) => s.id === surahId);
  const countOf = (sId: number) => config.getItems(sId).length;

  const selectSurah = (sId: number) => {
    setPickerOpen(false);
    setViewSurahId(sId);
  };

  return (
    <View style={[styles.container, { backgroundColor: colors.background }]}>
      <Header
        title={surahMeta ? surahMeta.name : config.title}
        subtitle={surahMeta ? config.title : 'اختر السورة'}
        showBack
        onBackPress={viewSurahId > 0 ? () => setViewSurahId(0) : undefined}
        rightIcon="list-outline"
        onRightPress={() => setPickerOpen(true)}
      />

      {surahMeta ? (
        <FlatList
          data={config.getItems(surahId)}
          keyExtractor={config.keyOf}
          renderItem={({ item }) => config.renderItem(surahId, item)}
          contentContainerStyle={styles.listContent}
          initialNumToRender={4}
          windowSize={7}
          ListHeaderComponent={
            <View style={[styles.surahCard, { backgroundColor: colors.surface, borderColor: colors.borderLight }, Shadows.sm]}>
              <View style={styles.surahInfo}>
                <Text style={[styles.surahName, { color: colors.text }]}>{surahMeta.name}</Text>
                <Text style={[styles.surahMeta, { color: colors.textSecondary }]}>
                  {surahMeta.revelationType === 'meccan' ? 'مكية' : 'مدنية'} • {toArabicDigits(surahMeta.versesCount)} آية •{' '}
                  {placesLabel(countOf(surahId))}
                </Text>
              </View>
              <TouchableOpacity style={[styles.changeBtn, { backgroundColor: colors.primaryLight }]} onPress={() => setPickerOpen(true)}>
                <Ionicons name="swap-horizontal" size={16} color={colors.primary} />
                <Text style={[styles.changeText, { color: colors.primary }]}>تغيير السورة</Text>
              </TouchableOpacity>
            </View>
          }
          ListEmptyComponent={
            <View style={styles.empty}>
              <Ionicons name="document-text-outline" size={44} color={colors.textLight} />
              <Text style={[styles.emptyText, { color: colors.textSecondary }]}>{config.emptyText}</Text>
            </View>
          }
        />
      ) : (
        <FlatList
          data={config.surahs}
          keyExtractor={(sId) => String(sId)}
          contentContainerStyle={styles.listContent}
          ListHeaderComponent={
            <Text style={[styles.sectionTitle, { color: colors.text }]}>
              السور ({toArabicDigits(config.surahs.length)}) • {placesLabel(config.total)}
            </Text>
          }
          renderItem={({ item: sId, index }) => {
            const meta = surahsMetadata.find((s) => s.id === sId);
            return (
              <TouchableOpacity
                style={[styles.row, { backgroundColor: stripeBg(index, colors), borderColor: colors.borderLight }]}
                onPress={() => selectSurah(sId)}
              >
                <View style={[styles.rowNumber, { backgroundColor: colors.primaryLight }]}>
                  <Text style={[styles.rowNumberText, { color: colors.primary }]}>{toArabicDigits(sId)}</Text>
                </View>
                <View style={styles.rowInfo}>
                  <Text style={[styles.rowName, { color: colors.text }]}>{meta?.name ?? sId}</Text>
                  <Text style={[styles.rowMeta, { color: colors.textSecondary }]}>
                    {meta?.revelationType === 'meccan' ? 'مكية' : 'مدنية'} • {placesLabel(countOf(sId))}
                  </Text>
                </View>
                <Ionicons name="chevron-back" size={20} color={colors.textLight} />
              </TouchableOpacity>
            );
          }}
        />
      )}

      <SurahPickerModal
        visible={pickerOpen}
        onClose={() => setPickerOpen(false)}
        onSelect={selectSurah}
        getCount={countOf}
        countLabel={config.pickerCountLabel}
        emptyLabel={config.pickerEmptyLabel}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  listContent: { padding: Spacing.md, paddingBottom: 60 },
  row: {
    flexDirection: rtlRow,
    alignItems: 'center',
    gap: Spacing.md,
    paddingHorizontal: Spacing.md,
    paddingVertical: Spacing.md,
    borderRadius: BorderRadius.md,
    borderWidth: 1,
    marginBottom: 6,
  },
  rowNumber: { width: 38, height: 38, borderRadius: 19, alignItems: 'center', justifyContent: 'center' },
  rowNumberText: { fontSize: Fonts.sizes.sm, fontWeight: '800' },
  rowInfo: { flex: 1, alignItems: rtlAlign },
  rowName: { fontSize: Fonts.sizes.md, fontWeight: '800', textAlign: rtlText },
  rowMeta: { fontSize: Fonts.sizes.xs, fontWeight: '600', textAlign: rtlText },
  sectionTitle: { fontSize: Fonts.sizes.md, fontWeight: '800', marginBottom: Spacing.sm, textAlign: rtlText },
  surahCard: {
    flexDirection: rtlRow,
    alignItems: 'center',
    padding: Spacing.md,
    borderRadius: BorderRadius.lg,
    borderWidth: 1,
    marginBottom: Spacing.md,
    gap: Spacing.sm,
  },
  surahInfo: { flex: 1, alignItems: rtlAlign },
  surahName: { fontSize: Fonts.sizes.lg, fontWeight: '800', textAlign: rtlText },
  surahMeta: { fontSize: Fonts.sizes.xs, fontWeight: '600', textAlign: rtlText },
  changeBtn: {
    flexDirection: rtlRow,
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: Spacing.md,
    paddingVertical: 7,
    borderRadius: BorderRadius.full,
  },
  changeText: { fontSize: Fonts.sizes.xs, fontWeight: '800' },
  empty: { alignItems: 'center', paddingVertical: 50, gap: Spacing.sm },
  emptyText: { fontSize: Fonts.sizes.sm, fontWeight: '600', textAlign: 'center' },
});
