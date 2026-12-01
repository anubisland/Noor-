import React, { useMemo } from 'react';
import { View, Text, StyleSheet, FlatList, TouchableOpacity, Modal } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useTheme } from '../../context/ThemeContext';
import { useApp } from '../../context/AppContext';
import { Fonts, Spacing, BorderRadius, rtlText, stripeBg } from '../../constants/theme';
import { getAyahsByPage, Ayah } from '../../data/quran';
import { surahsMetadata } from '../../data/metadata';
import { englishTranslation } from '../../data/translations/en';
import { englishBatch1 } from '../../data/translations/en-batch1';
import { englishBatch2 } from '../../data/translations/en-batch2';
import { englishBatch3 } from '../../data/translations/en-batch3';
import { getTafsirForAyah } from '../../data/tafsir';
import { ALL_TAFSIR_SOURCES } from '../../constants/config';
import { audioService } from '../../services/audioService';
import AyahView from './AyahView';

interface MushafPageAyahsModalProps {
  visible: boolean;
  // The paper page whose ayahs are being listed; null closes the list.
  pageNumber: number | null;
  // The "${surahId}:${ayahNumber}" flagged as the stop position on this page.
  stopKey?: string;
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

const ALL_TRANSLATIONS = [...englishTranslation, ...englishBatch1, ...englishBatch2, ...englishBatch3];

// List the ayahs of a single paper-mushaf page so the reader can flag one as the
// stop position or save it. A Madinah page may span several short surahs, so
// every row is keyed by its own surahId:ayahNumber (and shows its surah name),
// which keeps the stop marker and the favourite precise on shared pages.
export default function MushafPageAyahsModal({
  visible, pageNumber, stopKey, onClose, onSetStop, onOpenInList, onSearch,
}: MushafPageAyahsModalProps) {
  const { colors } = useTheme();
  const { selectedTafsirs, showTranslation, showTafsir, fontSize } = useApp();

  const ayahs = useMemo(
    () => (pageNumber != null ? getAyahsByPage(pageNumber) : []),
    [pageNumber]
  );
  const transMap = useMemo(() => {
    const m = new Map<string, string>();
    for (const t of ALL_TRANSLATIONS) m.set(`${t.surahId}:${t.ayahNumber}`, t.text);
    return m;
  }, []);

  const surahNameOf = (sid: number) => surahsMetadata.find((s) => s.id === sid)?.name || '';
  const tafsirsFor = (a: Ayah) =>
    selectedTafsirs
      .map((id) => {
        const source = ALL_TAFSIR_SOURCES.find((s) => s.id === id);
        const text = getTafsirForAyah(a.surahId, a.ayahNumber, id);
        return text && source ? { sourceName: source.name, text } : null;
      })
      .filter(Boolean) as { sourceName: string; text: string }[];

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
              <Text style={[styles.headerSub, { color: colors.textSecondary }]}>اضغط على الآية لخياراتها، أو حدّدها كموضع توقف</Text>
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
              const key = `${item.surahId}:${item.ayahNumber}`;
              const isStop = stopKey === key;
              return (
                <View style={[styles.row, { backgroundColor: stripeBg(index, colors), borderColor: isStop ? colors.secondary : colors.borderLight }, isStop && { borderWidth: 2 }]}>
                  <View style={styles.rowHeader}>
                    <Text style={[styles.rowSurah, { color: colors.primary }]}>{surahNameOf(item.surahId)}</Text>
                    <View style={styles.rowActions}>
                      <TouchableOpacity style={styles.openBtn} onPress={() => onOpenInList(item)} activeOpacity={0.7}>
                        <Ionicons name="list-outline" size={15} color={colors.primary} />
                        <Text style={[styles.openBtnText, { color: colors.primary }]}>فتح آية آية</Text>
                      </TouchableOpacity>
                      <TouchableOpacity
                        style={[styles.stopBtn, { backgroundColor: isStop ? colors.secondary : colors.primaryLight }]}
                        onPress={() => onSetStop(item)}
                        activeOpacity={0.7}
                      >
                        <Ionicons name={isStop ? 'flag' : 'flag-outline'} size={14} color={isStop ? '#FFF' : colors.primary} />
                        <Text style={[styles.stopBtnText, { color: isStop ? '#FFF' : colors.primary }]}>
                          {isStop ? 'موضع التوقف' : 'تحديد التوقف'}
                        </Text>
                      </TouchableOpacity>
                    </View>
                  </View>
                  <AyahView
                    index={index}
                    surahId={item.surahId}
                    surahName={surahNameOf(item.surahId)}
                    ayahNumber={item.ayahNumber}
                    arabicText={item.text}
                    translation={transMap.get(key)}
                    showTranslation={showTranslation}
                    tafsirs={showTafsir ? tafsirsFor(item) : undefined}
                    showTafsir={showTafsir}
                    fontSize={fontSize}
                    onPlayAudio={() => audioService.playAyah(item.id)}
                    bookmarkMode="mushaf"
                  />
                </View>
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
  sheet: { maxHeight: '82%', borderTopLeftRadius: BorderRadius.lg, borderTopRightRadius: BorderRadius.lg },
  header: { flexDirection: 'row', alignItems: 'center', padding: Spacing.md, gap: Spacing.sm },
  headerBtn: { width: 38, height: 38, alignItems: 'center', justifyContent: 'center' },
  headerTitleWrap: { flex: 1, alignItems: 'center' },
  headerTitle: { fontFamily: Fonts.arabic.bold, fontSize: 16 },
  headerSub: { fontFamily: Fonts.arabic.regular, fontSize: 12, marginTop: 2 },
  listContent: { padding: Spacing.md, paddingBottom: Spacing.xl, gap: Spacing.sm },
  row: { padding: Spacing.sm, borderRadius: BorderRadius.md, borderWidth: 1 },
  rowHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 4, gap: Spacing.sm },
  rowSurah: { fontFamily: Fonts.arabic.bold, fontSize: 13, flexShrink: 1 },
  rowActions: { flexDirection: 'row', alignItems: 'center', gap: Spacing.sm },
  openBtn: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  openBtnText: { fontFamily: Fonts.arabic.regular, fontSize: 12 },
  stopBtn: { flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 8, paddingVertical: 4, borderRadius: BorderRadius.sm },
  stopBtnText: { fontFamily: Fonts.arabic.regular, fontSize: 12 },
});
