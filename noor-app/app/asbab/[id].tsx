import React, { useState } from 'react';
import { View, Text, StyleSheet, ScrollView, TouchableOpacity, FlatList } from 'react-native';
import { useLocalSearchParams } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { useTheme } from '../../context/ThemeContext';
import { Fonts, Spacing, BorderRadius, Shadows, rtlRow, rtlAlign, rtlText } from '../../constants/theme';
import Header from '../../components/ui/Header';
import AyahGroupCard from '../../components/asbab/AyahGroupCard';
import SurahPickerModal from '../../components/asbab/SurahPickerModal';
import { surahsMetadata } from '../../data/metadata';
import { ASBAB_BOOKS, SURAHS_WITH_ASBAB, TOTAL_ASBAB_GROUPS, getAsbabCount, getAsbabGroups } from '../../services/asbabBooks';

const toArabicDigits = (value: number | string) =>
  String(value).replace(/[0-9]/g, (d) => '٠١٢٣٤٥٦٧٨٩'[Number(d)]);

const SOURCE_NOTICE =
  'النصوص منقولة بنصّها من كتابَي «أسباب النزول» للواحدي و«لباب النقول» للسيوطي. ' +
  'وتضمّ هذه الكتب الصحيح والضعيف من الروايات، وقد يذكر السيوطي درجة الإسناد في موضعه؛ ' +
  'والمرجع في الحكم على الأسانيد أهل العلم.';

export default function AsbabNuzulScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const [viewSurahId, setViewSurahId] = useState(0);
  const surahId = viewSurahId > 0 ? viewSurahId : parseInt(id || '0', 10);
  const [pickerOpen, setPickerOpen] = useState(false);
  const { colors, isDark } = useTheme();
  const surahMeta = surahsMetadata.find((s) => s.id === surahId);

  const selectSurah = (sId: number) => {
    setPickerOpen(false);
    setViewSurahId(sId);
  };

  return (
    <View style={[styles.container, { backgroundColor: colors.background }]}>
      <Header
        title={surahMeta ? surahMeta.name : 'أسباب النزول'}
        subtitle={surahMeta ? 'أسباب النزول' : 'من كتب أهل العلم المعتمدة'}
        showBack
        onBackPress={viewSurahId > 0 ? () => setViewSurahId(0) : undefined}
        rightIcon="list-outline"
        onRightPress={() => setPickerOpen(true)}
      />

      {surahMeta ? (
        <FlatList
          data={getAsbabGroups(surahId)}
          keyExtractor={(g, i) => `${g.ayahs.join('-')}-${i}`}
          renderItem={({ item }) => <AyahGroupCard surahId={surahId} group={item} />}
          contentContainerStyle={styles.listContent}
          initialNumToRender={4}
          windowSize={7}
          ListHeaderComponent={
            <View style={[styles.surahCard, { backgroundColor: colors.surface, borderColor: colors.borderLight }, Shadows.sm]}>
              <View style={styles.surahInfo}>
                <Text style={[styles.surahName, { color: colors.text }]}>{surahMeta.name}</Text>
                <Text style={[styles.surahMeta, { color: colors.textSecondary }]}>
                  {surahMeta.revelationType === 'meccan' ? 'مكية' : 'مدنية'} • {toArabicDigits(surahMeta.versesCount)} آية •{' '}
                  {toArabicDigits(getAsbabCount(surahId))} موضعًا
                </Text>
              </View>
              <TouchableOpacity
                style={[styles.changeBtn, { backgroundColor: colors.primaryLight }]}
                onPress={() => setPickerOpen(true)}
              >
                <Ionicons name="swap-horizontal" size={16} color={colors.primary} />
                <Text style={[styles.changeText, { color: colors.primary }]}>تغيير السورة</Text>
              </TouchableOpacity>
            </View>
          }
          ListEmptyComponent={
            <View style={styles.empty}>
              <Ionicons name="document-text-outline" size={44} color={colors.textLight} />
              <Text style={[styles.emptyText, { color: colors.textSecondary }]}>
                لم يذكر الواحدي ولا السيوطي سببَ نزولٍ لآيات هذه السورة
              </Text>
            </View>
          }
        />
      ) : (
        <ScrollView contentContainerStyle={styles.listContent} showsVerticalScrollIndicator={false}>
          <View style={[styles.notice, { backgroundColor: colors.primaryLight, borderColor: colors.primary + '40' }]}>
            <Ionicons name="shield-checkmark-outline" size={22} color={colors.primary} />
            <Text style={[styles.noticeText, { color: colors.text }]}>{SOURCE_NOTICE}</Text>
          </View>

          <View style={styles.booksRow}>
            {Object.values(ASBAB_BOOKS).map((book) => (
              <View key={book.id} style={[styles.bookCard, { backgroundColor: colors.surface, borderColor: (isDark ? book.accent.dark : book.accent.light) + '55' }]}>
                <View style={[styles.bookDot, { backgroundColor: isDark ? book.accent.dark : book.accent.light }]} />
                <Text style={[styles.bookTitle, { color: colors.text }]}>{book.title}</Text>
                <Text style={[styles.bookAuthor, { color: colors.textSecondary }]}>
                  {book.author} (ت {book.died})
                </Text>
              </View>
            ))}
          </View>

          <Text style={[styles.sectionTitle, { color: colors.text }]}>
            السور ({toArabicDigits(SURAHS_WITH_ASBAB.length)}) • {toArabicDigits(TOTAL_ASBAB_GROUPS)} موضعًا
          </Text>
          <View style={styles.chips}>
            {SURAHS_WITH_ASBAB.map((sId) => {
              const meta = surahsMetadata.find((s) => s.id === sId);
              return (
                <TouchableOpacity
                  key={sId}
                  style={[styles.chip, { backgroundColor: colors.surface, borderColor: colors.borderLight }]}
                  onPress={() => selectSurah(sId)}
                >
                  <Text style={[styles.chipText, { color: colors.text }]}>{meta?.name ?? sId}</Text>
                  <View style={[styles.chipBadge, { backgroundColor: colors.secondaryLight }]}>
                    <Text style={[styles.chipBadgeText, { color: colors.secondary }]}>{toArabicDigits(getAsbabCount(sId))}</Text>
                  </View>
                </TouchableOpacity>
              );
            })}
          </View>
        </ScrollView>
      )}

      <SurahPickerModal visible={pickerOpen} onClose={() => setPickerOpen(false)} onSelect={selectSurah} />
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  listContent: { padding: Spacing.md, paddingBottom: 60 },
  notice: {
    flexDirection: rtlRow,
    gap: Spacing.sm,
    padding: Spacing.md,
    borderRadius: BorderRadius.lg,
    borderWidth: 1,
    marginBottom: Spacing.md,
  },
  noticeText: { flex: 1, fontSize: Fonts.sizes.sm, lineHeight: 24, fontWeight: '600', textAlign: rtlText, writingDirection: 'rtl' },
  booksRow: { flexDirection: rtlRow, gap: Spacing.sm, marginBottom: Spacing.lg },
  bookCard: { flex: 1, padding: Spacing.md, borderRadius: BorderRadius.lg, borderWidth: 1.5, alignItems: rtlAlign, gap: 4 },
  bookDot: { width: 10, height: 10, borderRadius: 5 },
  bookTitle: { fontSize: Fonts.sizes.sm, fontWeight: '800', textAlign: rtlText },
  bookAuthor: { fontSize: Fonts.sizes.xs, fontWeight: '600', textAlign: rtlText },
  sectionTitle: { fontSize: Fonts.sizes.md, fontWeight: '800', marginBottom: Spacing.sm, textAlign: rtlText },
  chips: { flexDirection: rtlRow, flexWrap: 'wrap', gap: Spacing.sm },
  chip: {
    flexDirection: rtlRow,
    alignItems: 'center',
    gap: 6,
    paddingVertical: 7,
    paddingHorizontal: Spacing.md,
    borderRadius: BorderRadius.full,
    borderWidth: 1,
  },
  chipText: { fontSize: Fonts.sizes.sm, fontWeight: '700' },
  chipBadge: { minWidth: 22, paddingHorizontal: 6, borderRadius: 11, alignItems: 'center' },
  chipBadgeText: { fontSize: Fonts.sizes.xs, fontWeight: '800' },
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
