import React, { useMemo } from 'react';
import { View, Text, StyleSheet, FlatList, TouchableOpacity, Modal } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useTheme } from '../../context/ThemeContext';
import { useApp } from '../../context/AppContext';
import { Fonts, Spacing, BorderRadius, Shadows, rtlText, stripeBg } from '../../constants/theme';
import { getAyahsByPage, Ayah } from '../../data/quran';
import { surahsMetadata } from '../../data/metadata';
import { audioService } from '../../services/audioService';

interface MushafPageAyahsModalProps {
  visible: boolean;
  // The paper page whose ayahs are being listed; null closes the list.
  pageNumber: number | null;
  // The ayah number currently flagged as the stop position on this page, if any.
  stopAyahNumber?: number;
  onClose: () => void;
  // Mark the ayah the reader stopped on (a stop marker on the paper page).
  onSetStop: (ayah: Ayah) => void;
  // Open the ayah in the ayah-by-ayah (list) reader.
  onOpenInList: (ayah: Ayah) => void;
  // Reuse the existing paper-mushaf full search.
  onSearch: () => void;
}

const toArabicDigits = (n: number): string =>
  String(n).split('').map((d) => '٠١٢٣٤٥٦٧٨٩'[parseInt(d, 10)] || d).join('');

// List the ayahs of a single paper-mushaf page so the reader can pick one to
// flag as the stop position or save to favourites. Because a Madinah page can
// span two surahs, each row carries its own surahId/name, so a favourite saved
// here is precise even at a shared-page boundary.
export default function MushafPageAyahsModal({
  visible, pageNumber, stopAyahNumber, onClose, onSetStop, onOpenInList, onSearch,
}: MushafPageAyahsModalProps) {
  const { colors } = useTheme();
  const { addBookmark, removeBookmark, isBookmarked, bookmarks } = useApp();

  const ayahs = useMemo(
    () => (pageNumber != null ? getAyahsByPage(pageNumber) : []),
    [pageNumber]
  );

  const surahNameOf = (sid: number) =>
    surahsMetadata.find((s) => s.id === sid)?.name || '';

  const toggleFavorite = (ayah: Ayah) => {
    const existing = bookmarks.find(
      (b) => b.surahId === ayah.surahId && b.ayahNumber === ayah.ayahNumber
    );
    if (existing) {
      removeBookmark(existing.id);
    } else {
      addBookmark({
        surahId: ayah.surahId,
        surahName: surahNameOf(ayah.surahId),
        ayahNumber: ayah.ayahNumber,
        mode: 'mushaf',
      });
    }
  };

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <View style={[styles.overlay, { backgroundColor: 'rgba(0,0,0,0.45)' }]}>
        <View style={[styles.sheet, { backgroundColor: colors.background }]}>
          <View style={styles.header}>
            <TouchableOpacity style={styles.headerBtn} onPress={onClose} activeOpacity={0.7}>
              <Ionicons name="close" size={22} color={colors.text} />
            </TouchableOpacity>
            <View style={styles.headerTitleWrap}>
              <Text style={[styles.headerTitle, { color: colors.text }]}>آيات الصفحة {pageNumber != null ? toArabicDigits(pageNumber) : ''}</Text>
              <Text style={[styles.headerSub, { color: colors.textSecondary }]}>اختر آية لتحديدها أو حفظها في المفضلة</Text>
            </View>
            <TouchableOpacity style={styles.headerBtn} onPress={onSearch} activeOpacity={0.7}>
              <Ionicons name="search" size={22} color={colors.primary} />
            </TouchableOpacity>
          </View>

          <FlatList
            data={ayahs}
            keyExtractor={(a) => `${a.surahId}:${a.ayahNumber}`}
            contentContainerStyle={styles.listContent}
            renderItem={({ item, index }) => {
              const fav = isBookmarked(item.surahId, item.ayahNumber);
              const isStop = stopAyahNumber === item.ayahNumber;
              return (
                <TouchableOpacity
                  activeOpacity={0.85}
                  onPress={() => onSetStop(item)}
                  style={[
                    styles.row,
                    { backgroundColor: stripeBg(index, colors), borderColor: isStop ? colors.secondary : colors.borderLight },
                    isStop && { borderWidth: 2 },
                  ]}
                >
                  <View style={styles.rowHeader}>
                    <View style={styles.rowMeta}>
                      <Text style={[styles.rowSurah, { color: colors.primary }]}>{surahNameOf(item.surahId)}</Text>
                      <Text style={[styles.rowAyah, { color: colors.textSecondary }]}>الآية {toArabicDigits(item.ayahNumber)}</Text>
                      {isStop && (
                        <View style={[styles.stopBadge, { backgroundColor: colors.secondary }]}>
                          <Text style={styles.stopBadgeText}>موضع التوقف</Text>
                        </View>
                      )}
                    </View>
                    <View style={styles.rowActions}>
                      <TouchableOpacity
                        style={styles.actionBtn}
                        onPress={() => audioService.playAyah(item.id)}
                        activeOpacity={0.7}
                      >
                        <Ionicons name="volume-high" size={17} color={colors.primary} />
                      </TouchableOpacity>
                      <TouchableOpacity
                        style={styles.actionBtn}
                        onPress={() => onOpenInList(item)}
                        activeOpacity={0.7}
                      >
                        <Ionicons name="list-outline" size={18} color={colors.primary} />
                      </TouchableOpacity>
                      <TouchableOpacity
                        style={styles.actionBtn}
                        onPress={() => toggleFavorite(item)}
                        activeOpacity={0.7}
                      >
                        <Ionicons name={fav ? 'bookmark' : 'bookmark-outline'} size={18} color={fav ? colors.secondary : colors.primary} />
                      </TouchableOpacity>
                    </View>
                  </View>
                  <Text style={[styles.rowText, { color: colors.text }]} numberOfLines={3}>
                    {item.text}
                  </Text>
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
  overlay: { flex: 1, justifyContent: 'flex-end' },
  sheet: { maxHeight: '78%', borderTopLeftRadius: BorderRadius.xl, borderTopRightRadius: BorderRadius.xl },
  header: { flexDirection: 'row', alignItems: 'center', padding: Spacing.md, gap: Spacing.sm },
  headerBtn: { width: 38, height: 38, alignItems: 'center', justifyContent: 'center' },
  headerTitleWrap: { flex: 1, alignItems: 'center' },
  headerTitle: { fontFamily: Fonts.arabic.bold, fontSize: 16 },
  headerSub: { fontFamily: Fonts.arabic.regular, fontSize: 12, marginTop: 2 },
  listContent: { padding: Spacing.md, paddingBottom: Spacing.xl, gap: Spacing.sm },
  row: { padding: Spacing.md, borderRadius: BorderRadius.md, borderWidth: 1 },
  rowHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 },
  rowMeta: { flexDirection: 'row', alignItems: 'center', gap: Spacing.sm, flexWrap: 'wrap' },
  rowSurah: { fontFamily: Fonts.arabic.bold, fontSize: 14 },
  rowAyah: { fontFamily: Fonts.arabic.regular, fontSize: 12 },
  stopBadge: { paddingHorizontal: 8, paddingVertical: 2, borderRadius: BorderRadius.sm },
  stopBadgeText: { color: '#FFF', fontFamily: Fonts.arabic.regular, fontSize: 11 },
  rowActions: { flexDirection: 'row', gap: Spacing.sm },
  actionBtn: { width: 34, height: 34, alignItems: 'center', justifyContent: 'center' },
  rowText: { fontFamily: Fonts.arabic.quran, fontSize: 20, lineHeight: 34, textAlign: 'right' },
});
