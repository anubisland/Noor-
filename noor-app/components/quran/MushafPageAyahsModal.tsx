import React, { useMemo, useState, useEffect, useCallback } from 'react';
import { View, Text, StyleSheet, FlatList, TouchableOpacity } from 'react-native';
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
import { isOnDemandSource, loadRemoteSurahTafsir, getCachedRemoteSurahTafsir } from '../../services/tafsirRemote';
import { ALL_TAFSIR_SOURCES } from '../../constants/config';
import { audioService } from '../../services/audioService';
import AyahView, { TafsirEntry } from './AyahView';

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
  // Local playback control so the popup can stop/pause itself (the bottom
  // audio player sits behind this bottom sheet and is unreachable while open).
  const [playingId, setPlayingId] = useState(0);

  const togglePlay = async (a: Ayah) => {
    if (playingId === a.id) {
      await audioService.pause();
      setPlayingId(0);
    } else {
      await audioService.playAyah(a.id);
      setPlayingId(a.id);
    }
  };

  const stopPlay = async () => {
    await audioService.stop();
    setPlayingId(0);
  };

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

  const [remoteTafsirs, setRemoteTafsirs] = useState<
    Record<string, { status: 'loading' | 'ok' | 'error'; map?: Map<number, string> }>
  >({});
  const [retryTick, setRetryTick] = useState(0);

  const pageSurahIdsKey = useMemo(
    () => Array.from(new Set(ayahs.map((a) => a.surahId))).join(','),
    [ayahs]
  );
  const onDemandIdsKey = useMemo(
    () => selectedTafsirs.filter((id) => isOnDemandSource(id)).join(','),
    [selectedTafsirs]
  );

  useEffect(() => {
    if (!visible || !showTafsir || !pageSurahIdsKey || !onDemandIdsKey) return;
    let cancelled = false;
    const surahIds = pageSurahIdsKey.split(',').map(Number);
    const sourceIds = onDemandIdsKey.split(',');
    for (const sid of surahIds) {
      for (const sourceId of sourceIds) {
        const rkey = `${sid}:${sourceId}`;
        const cached = getCachedRemoteSurahTafsir(sourceId, sid);
        if (cached) {
          setRemoteTafsirs((prev) => ({ ...prev, [rkey]: { status: 'ok', map: cached } }));
          continue;
        }
        setRemoteTafsirs((prev) => ({ ...prev, [rkey]: { status: 'loading' } }));
        loadRemoteSurahTafsir(sourceId, sid)
          .then((map) => {
            if (!cancelled) {
              setRemoteTafsirs((prev) => ({ ...prev, [rkey]: { status: 'ok', map } }));
            }
          })
          .catch(() => {
            if (!cancelled) {
              setRemoteTafsirs((prev) => ({ ...prev, [rkey]: { status: 'error' } }));
            }
          });
      }
    }
    return () => { cancelled = true; };
  }, [visible, showTafsir, pageSurahIdsKey, onDemandIdsKey, retryTick]);

  const handleRetry = useCallback(() => setRetryTick((t) => t + 1), []);

  const tafsirsFor = (a: Ayah): TafsirEntry[] => {
    const entries: TafsirEntry[] = [];
    for (const id of selectedTafsirs) {
      const source = ALL_TAFSIR_SOURCES.find((s) => s.id === id);
      if (!source) continue;
      if (isOnDemandSource(id)) {
        const rkey = `${a.surahId}:${id}`;
        const cached = getCachedRemoteSurahTafsir(id, a.surahId);
        if (cached) {
          const text = cached.get(a.ayahNumber);
          entries.push({
            sourceId: id,
            sourceName: source.name,
            text: text ?? '',
            status: cached.has(a.ayahNumber) && text ? 'ok' : 'empty',
          });
        } else {
          const state = remoteTafsirs[rkey];
          if (!state || state.status === 'loading') {
            entries.push({ sourceId: id, sourceName: source.name, text: '', status: 'loading' });
          } else if (state.status === 'error') {
            entries.push({ sourceId: id, sourceName: source.name, text: '', status: 'error', onRetry: handleRetry });
          } else {
            const text = state.map?.get(a.ayahNumber);
            entries.push({
              sourceId: id,
              sourceName: source.name,
              text: text ?? '',
              status: state.map?.has(a.ayahNumber) && text ? 'ok' : 'empty',
            });
          }
        }
      } else {
        const text = getTafsirForAyah(a.surahId, a.ayahNumber, id);
        if (text) {
          entries.push({ sourceId: id, sourceName: source.name, text, status: 'ok' });
        }
      }
    }
    return entries;
  };

  if (!visible) return null;
  // Inline absolute overlay (NOT a native <Modal>): on Android a native Modal
  // blocks router navigation and hides the screen-level audio player, which is
  // why tafsir/search failed and audio could not be stopped until the popup was
  // closed. A normal overlay keeps the full AyahView controls working.
  return (
    <View style={[styles.overlay, { backgroundColor: 'rgba(0,0,0,0.45)' }]}>
      <TouchableOpacity style={StyleSheet.absoluteFill} activeOpacity={1} onPress={onClose} />
      <View style={[styles.sheet, { backgroundColor: colors.background }]}>
          <View style={styles.header}>
            <TouchableOpacity style={styles.headerBtn} onPress={onClose} activeOpacity={0.7} accessibilityRole="button" accessibilityLabel="إغلاق">
              <Ionicons name="close" size={22} color={colors.text} />
            </TouchableOpacity>
            <View style={styles.headerTitleWrap}>
              <Text style={[styles.headerTitle, { color: colors.text }]}>آيات الصفحة {pageNumber != null ? toArabicDigits(pageNumber) : ''}</Text>
              <Text style={[styles.headerSub, { color: colors.textSecondary }]}>اضغط على الآية لخياراتها، أو حدّدها كموضع توقف</Text>
            </View>
            {playingId > 0 && (
              <TouchableOpacity style={[styles.headerBtn, { backgroundColor: 'rgba(231,76,60,0.12)' }]} onPress={stopPlay} activeOpacity={0.7} accessibilityRole="button" accessibilityLabel="إيقاف">
                <Ionicons name="stop-circle" size={22} color={colors.error} />
              </TouchableOpacity>
            )}
            <TouchableOpacity style={styles.headerBtn} onPress={onSearch} activeOpacity={0.7} accessibilityRole="button" accessibilityLabel="بحث">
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
                    onPlayAudio={() => togglePlay(item)}
                    isPlaying={playingId === item.id}
                    bookmarkMode="mushaf"
                  />
                </View>
              );
            }}
          />
        </View>
      </View>
  );
}

const styles = StyleSheet.create({
  overlay: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, justifyContent: 'flex-end', zIndex: 50 },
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
