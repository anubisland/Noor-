import React, { useState, useEffect, useCallback, useRef, useMemo } from 'react';
import { View, Text, StyleSheet, FlatList, TouchableOpacity, Modal, TextInput, NativeSyntheticEvent, NativeScrollEvent, Dimensions, Platform, PanResponder } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { useTheme } from '../../context/ThemeContext';
import { useApp } from '../../context/AppContext';
import {  Fonts, Spacing, BorderRadius, rtlRow, rtlAlign, rtlText, stripeBg } from '../../constants/theme';
import Header from '../../components/ui/Header';
import AyahView, { TafsirEntry } from '../../components/quran/AyahView';
import MushafPageView, { getPageItemDimensions, PAGE_ASPECT_RATIO } from '../../components/quran/MushafPageView';
import MushafSearchModal from '../../components/quran/MushafSearchModal';
import MushafPageAyahsModal from '../../components/quran/MushafPageAyahsModal';
import WordExportModal from '../../components/quran/WordExportModal';
import AudioPlayer from '../../components/quran/AudioPlayer';
import { quranData, getAyahsByPage, Ayah } from '../../data/quran';
import { surahsMetadata } from '../../data/metadata';
import { englishTranslation } from '../../data/translations/en';
import { englishBatch1 } from '../../data/translations/en-batch1';
import { englishBatch2 } from '../../data/translations/en-batch2';
import { englishBatch3 } from '../../data/translations/en-batch3';
import { getTafsirForAyah } from '../../data/tafsir';
import { isOnDemandSource, loadRemoteSurahTafsir, getCachedRemoteSurahTafsir } from '../../services/tafsirRemote';
import { ALL_TAFSIR_SOURCES } from '../../constants/config';
import { audioService } from '../../services/audioService';
import { normalizeArabic } from '../../services/arabicSearch';

const allTranslations = [...englishTranslation, ...englishBatch1, ...englishBatch2, ...englishBatch3];

// Narrow (mobile) screens: shrink toolbar pills so the row fits without horizontal overflow.
const COMPACT = Dimensions.get('window').width < 768;

const toArabicDigits = (num: number | string): string =>
  String(num).replace(/[0-9]/g, (d) => '٠١٢٣٤٥٦٧٨٩'[parseInt(d, 10)]);

// Plain object, not StyleSheet: the app text-size setting scales StyleSheet font sizes, and this
// small label must stay smaller than the Mushaf page text at any setting.
const SMALL_FIXED_TEXT = { fontSize: 11, lineHeight: 16 };
// Two stacked lines (stop label over hint) in the same fixed bar.
const STACKED_TEXT = { fontSize: 9, lineHeight: 13 };

export default function SurahScreen() {
  const { id, initialMode, initialAyah, initialPage } = useLocalSearchParams<{ id: string; initialMode?: 'list' | 'mushaf'; initialAyah?: string; initialPage?: string }>();
  const surahId = parseInt(id || '1');
  const router = useRouter();
  const { colors } = useTheme();
  const {
    setLastRead,
    fontSize,
    setFontSize,
    showTranslation,
    setShowTranslation,
    showTafsir,
    setShowTafsir,
    selectedTafsirs,
    selectedEnglishTafsir,
    setSelectedEnglishTafsir,
  } = useApp();

  const [isPlaying, setIsPlaying] = useState(false);
  const [isPaused, setIsPaused] = useState(false);
  const [currentPlayingAyah, setCurrentPlayingAyah] = useState(0);
  const [activeActionAyah, setActiveActionAyah] = useState<number | null>(null);
  const [repeatCount, setRepeatCount] = useState(0);
  const [showSettings, setShowSettings] = useState(false);
  const [showWordExport, setShowWordExport] = useState(false);
  const [showSurahPicker, setShowSurahPicker] = useState(false);
  const [surahSearchQuery, setSurahSearchQuery] = useState('');
  const [viewMode, setViewMode] = useState<'list' | 'mushaf'>(initialMode === 'mushaf' ? 'mushaf' : 'list');
  const [showMushafSearch, setShowMushafSearch] = useState(false);
  // Paper-mushaf page whose ayah list is open (tap a page to choose a stop/favourite).
  const [mushafPickerPage, setMushafPickerPage] = useState<number | null>(null);
  // Per-page stop marker: page -> "${surahId}:${ayahNumber}" the reader stopped
  // on. Keyed by surah+ayah so short-surah pages (several surahs on one page)
  // never collide on a bare ayah number.
  const [stopAyahByPage, setStopAyahByPage] = useState<Record<number, string>>({});

  const filteredSurahs = useMemo(() => {
    if (!surahSearchQuery.trim()) return surahsMetadata;
    const raw = surahSearchQuery.trim();
    const q = normalizeArabic(raw).toLowerCase();
    return surahsMetadata.filter((s) =>
      normalizeArabic(s.name).includes(q) ||
      s.nameEn.toLowerCase().includes(q) ||
      String(s.id).includes(raw) ||
      String(s.page).includes(raw)
    );
  }, [surahSearchQuery]);

  const handleSelectSurah = (targetSurahId: number) => {
    setShowSurahPicker(false);
    setSurahSearchQuery('');
    if (targetSurahId !== surahId) {
      router.replace({
        pathname: `/surah/${targetSurahId}`,
        params: { initialMode: viewMode },
      });
    }
  };

  const handleNextSurah = () => {
    if (surahId < 114) {
      handleSelectSurah(surahId + 1);
    }
  };

  const handlePreviousSurah = () => {
    if (surahId > 1) {
      handleSelectSurah(surahId - 1);
    }
  };

  const surahMeta = surahsMetadata.find((s) => s.id === surahId);
  const surahAyahs = quranData.find((s) => s.id === surahId)?.ayahs || [];
  // Page the reader opens on: this surah's first Mushaf page.
  const startPage = surahMeta?.page || surahAyahs[0]?.page || 1;

  // The paper mushaf is a CONTINUOUS 1..604 reading surface (like a real
  // mushaf), so a reader can flow across surah boundaries. Indexing helpers
  // below rely on indexOf(page) === page - 1, which this ordering guarantees.
  const TOTAL_PAGES = 604;
  const surahPages = useMemo(() => {
    const arr: number[] = [];
    for (let p = 1; p <= TOTAL_PAGES; p++) arr.push(p);
    return arr;
  }, []);

  // Measure the actual mushaf scroll area so each page fills it EXACTLY
  // (no fragment of the next page peeks at the bottom). Falls back to the
  // window-based estimate until the first onLayout fires.
  const [mushafAreaHeight, setMushafAreaHeight] = useState<number | null>(null);
  const mushafDims = useMemo(() => {
    const win = Dimensions.get('window');
    const maxW = win.width > 600 ? Math.min(win.width - 24, 680) : win.width - 12;
    if (mushafAreaHeight && mushafAreaHeight > 240) {
      // Reserve inside each item for the footer (26) + vertical margins (16).
      let pageHeight = Math.max(200, mushafAreaHeight - 42); // short screens: shrink, never overflow
      let pageWidth = Math.round(pageHeight * PAGE_ASPECT_RATIO);
      if (pageWidth > maxW) {
        pageWidth = maxW;
        pageHeight = Math.round(pageWidth / PAGE_ASPECT_RATIO);
      }
      // itemHeight == viewport → exactly one page per screen, no peek.
      return { pageWidth, pageHeight, itemHeight: Math.max(pageHeight + 42, mushafAreaHeight) };
    }
    return getPageItemDimensions();
  }, [mushafAreaHeight]);
  const PAGE_ITEM_HEIGHT = mushafDims.itemHeight;

  const [currentVisibleAyah, setCurrentVisibleAyah] = useState<number>(1);
  const [currentVisiblePage, setCurrentVisiblePage] = useState<number>(startPage);

  const currentVisibleAyahRef = useRef<number>(1);
  const currentVisiblePageRef = useRef<number>(startPage);
  // A request to move the paper mushaf to a page (opening a surah, a favourite, a
  // search result). `seq` makes a repeated request for the same page still move the
  // reader. Scrolling by hand never writes here, so a layout change can never pull the
  // reader back to an old target page.
  const [anchor, setAnchor] = useState<{ page: number; seq: number }>({ page: startPage, seq: 0 });
  const itemHeightRef = useRef(0);

  const goToPaperPage = useCallback((page: number) => {
    if (!Number.isFinite(page)) return;
    currentVisiblePageRef.current = page;
    setCurrentVisiblePage(page);
    setAnchor((prev) => ({ page, seq: prev.seq + 1 }));
  }, []);

  // Header surah for the paper mushaf. Shared pages (e.g. 235 = end of Hud +
  // start of Yusuf) need a context rule: keep the opened surah while its text
  // is still on the page; otherwise show the surah that starts on this page,
  // or the first surah on the page for long stretches.
  const displaySurah = useMemo(() => {
    if (viewMode !== 'mushaf') return surahMeta;
    const openedSurahOnCurrentPage = surahAyahs.some((a) => a.page === currentVisiblePage);
    if (openedSurahOnCurrentPage) return surahMeta;
    const startsHere = surahsMetadata.find((s) => s.page === currentVisiblePage);
    if (startsHere) return startsHere;
    const firstSurahId = getAyahsByPage(currentVisiblePage)[0]?.surahId;
    return surahsMetadata.find((s) => s.id === firstSurahId) || surahMeta;
  }, [viewMode, currentVisiblePage, surahMeta, surahAyahs]);

  const currentStopLabel = useMemo(() => {
    const key = stopAyahByPage[currentVisiblePage];
    if (!key) return null;
    const [stopSurahId, stopAyahNumber] = key.split(':');
    const stopSurahName = surahsMetadata.find((s) => s.id === Number(stopSurahId))?.name || '';
    return `${stopSurahName} • الآية ${toArabicDigits(stopAyahNumber)}`;
  }, [stopAyahByPage, currentVisiblePage]);

  const flatListRef = useRef<FlatList>(null);
  const mushafFlatListRef = useRef<FlatList>(null);
  const repeatRef = useRef(0);
  const currentRepeatRef = useRef(0);
  const currentPlayingRef = useRef(0);

  const onViewableAyahsChanged = useRef(({ viewableItems }: { viewableItems: any[] }) => {
    if (viewableItems && viewableItems.length > 0) {
      // Pick the top visible item so we sync with the verse the user is actually looking at
      const topItem = viewableItems[0];
      if (topItem && topItem.item && typeof topItem.item.ayahNumber === 'number') {
        currentVisibleAyahRef.current = topItem.item.ayahNumber;
        setCurrentVisibleAyah(topItem.item.ayahNumber);
        if (topItem.item.page) {
          currentVisiblePageRef.current = topItem.item.page;
          setCurrentVisiblePage(topItem.item.page);
        }
      }
    }
  }).current;

  const viewabilityConfig = useRef({
    itemVisiblePercentThreshold: 20,
  }).current;

  const onViewablePagesChanged = useRef(({ viewableItems }: { viewableItems: any[] }) => {
    if (viewableItems && viewableItems.length > 0) {
      const pageItem = viewableItems[0];
      if (typeof pageItem?.item === 'number') {
        const page = pageItem.item;
        currentVisiblePageRef.current = page;
        setCurrentVisiblePage(page);
      }
    }
  }).current;

  const pageViewabilityConfig = useRef({
    itemVisiblePercentThreshold: 50,
  }).current;

  const handleMushafScrollEnd = useCallback((e: NativeSyntheticEvent<NativeScrollEvent>) => {
    const offsetY = e.nativeEvent.contentOffset.y;
    const index = Math.max(
      0,
      Math.min(Math.round(offsetY / PAGE_ITEM_HEIGHT), surahPages.length - 1)
    );
    const page = surahPages[index];
    if (page) {
      currentVisiblePageRef.current = page;
      setCurrentVisiblePage(page);
    }
  }, [PAGE_ITEM_HEIGHT, surahPages]);

  const handleMushafScroll = useCallback(
    (e: NativeSyntheticEvent<NativeScrollEvent>) => {
      const offsetY = e.nativeEvent.contentOffset.y;
      const pageIndex = Math.max(
        0,
        Math.min(Math.round(offsetY / PAGE_ITEM_HEIGHT), surahPages.length - 1)
      );
      const page = surahPages[pageIndex];
      if (page && page !== currentVisiblePageRef.current) {
        currentVisiblePageRef.current = page;
        setCurrentVisiblePage(page);
      }
    },
    [surahPages, PAGE_ITEM_HEIGHT]
  );

  const ayahOffsets = useMemo(() => {
    const offsets: number[] = [];
    let currentY = 160; // Banner + Bismillah in ListHeaderComponent
    for (let i = 0; i < surahAyahs.length; i++) {
      offsets.push(currentY);
      const a = surahAyahs[i];
      const textLen = a.text.length;
      const lines = Math.max(1, Math.ceil(textLen / 60));
      let h = 48 + lines * (fontSize * 1.8);
      if (showTranslation) h += 55;
      if (showTafsir) h += 180;
      currentY += h + 8;
    }
    return offsets;
  }, [surahAyahs, fontSize, showTranslation, showTafsir]);

  const translationsMap = useMemo(() => {
    const map = new Map<number, string>();
    for (const t of allTranslations) {
      if (t.surahId === surahId) {
        map.set(t.ayahNumber, t.text);
      }
    }
    return map;
  }, [surahId]);

  const getTranslation = useCallback((ayahNumber: number): string | undefined => {
    return translationsMap.get(ayahNumber);
  }, [translationsMap]);

  const [remoteTafsirs, setRemoteTafsirs] = useState<
    Record<string, { status: 'loading' | 'ok' | 'error'; map?: Map<number, string> }>
  >({});
  const [remoteRetryTick, setRemoteRetryTick] = useState(0);

  const selectedOnDemandKey = useMemo(
    () => selectedTafsirs.filter((tid) => isOnDemandSource(tid)).join(','),
    [selectedTafsirs]
  );

  // Load any selected on-demand tafsirs (e.g. الوسيط، السعدي، ابن كثير، الطبري، القرطبي)
  // for this surah as soon as inline tafsir is enabled.
  useEffect(() => {
    if (!showTafsir || !selectedOnDemandKey) return;
    let cancelled = false;
    const ids = selectedOnDemandKey.split(',');
    ids.forEach((sourceId) => {
      const rkey = `${surahId}:${sourceId}`;
      const cached = getCachedRemoteSurahTafsir(sourceId, surahId);
      if (cached) {
        setRemoteTafsirs((prev) => ({ ...prev, [rkey]: { status: 'ok', map: cached } }));
        return;
      }
      setRemoteTafsirs((prev) => ({ ...prev, [rkey]: { status: 'loading' } }));
      loadRemoteSurahTafsir(sourceId, surahId)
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
    });
    return () => { cancelled = true; };
  }, [showTafsir, surahId, selectedOnDemandKey, remoteRetryTick]);

  const handleRetryRemoteTafsir = useCallback(() => {
    setRemoteRetryTick((t) => t + 1);
  }, []);

  const getTafsirs = useCallback((ayahNumber: number): TafsirEntry[] => {
    const entries: TafsirEntry[] = [];
    for (const tid of selectedTafsirs) {
      const source = ALL_TAFSIR_SOURCES.find((s) => s.id === tid);
      if (!source) continue;
      if (isOnDemandSource(tid)) {
        const rkey = `${surahId}:${tid}`;
        const cached = getCachedRemoteSurahTafsir(tid, surahId);
        if (cached) {
          const text = cached.get(ayahNumber);
          entries.push({
            sourceId: tid,
            sourceName: source.name,
            text: text ?? '',
            status: cached.has(ayahNumber) && text ? 'ok' : 'empty',
          });
        } else {
          const state = remoteTafsirs[rkey];
          if (!state || state.status === 'loading') {
            entries.push({ sourceId: tid, sourceName: source.name, text: '', status: 'loading' });
          } else if (state.status === 'error') {
            entries.push({
              sourceId: tid,
              sourceName: source.name,
              text: '',
              status: 'error',
              onRetry: handleRetryRemoteTafsir,
            });
          } else {
            const text = state.map?.get(ayahNumber);
            entries.push({
              sourceId: tid,
              sourceName: source.name,
              text: text ?? '',
              status: state.map?.has(ayahNumber) && text ? 'ok' : 'empty',
            });
          }
        }
      } else {
        const text = getTafsirForAyah(surahId, ayahNumber, tid);
        if (text) {
          entries.push({ sourceId: tid, sourceName: source.name, text, status: 'ok' });
        }
      }
    }
    return entries;
  }, [surahId, selectedTafsirs, remoteTafsirs, handleRetryRemoteTafsir]);

  useEffect(() => {
    if (surahMeta && surahAyahs.length > 0) {
      setLastRead({
        surahId,
        surahName: surahMeta.name,
        ayahNumber: 1,
        timestamp: Date.now(),
      });
    }
  }, [surahId]);

  useEffect(() => {
    currentPlayingRef.current = currentPlayingAyah;
    // Auto-scroll to the currently playing ayah
    if (currentPlayingAyah > 0 && flatListRef.current) {
      const index = surahAyahs.findIndex((a) => a.ayahNumber === currentPlayingAyah);
      if (index >= 0) {
        try {
          flatListRef.current.scrollToIndex({
            index,
            animated: true,
            viewPosition: 0.3,
          });
        } catch (e) {
          flatListRef.current.scrollToOffset({ offset: index * 150, animated: true });
        }
      }
    }
  }, [currentPlayingAyah, surahAyahs]);

  // LIST mode: scroll to initialAyah when opened from Bookmarks/navigation.
  useEffect(() => {
    if (!initialAyah || viewMode !== 'list' || surahAyahs.length === 0) return;
    const targetIndex = surahAyahs.findIndex((a) => a.ayahNumber === parseInt(initialAyah, 10));
    if (targetIndex >= 0) {
      setTimeout(() => {
        try {
          flatListRef.current?.scrollToIndex({ index: targetIndex, animated: true, viewPosition: 0.2 });
        } catch {
          flatListRef.current?.scrollToOffset({ offset: targetIndex * 160, animated: true });
        }
      }, 300);
    }
  }, [initialAyah, viewMode, surahAyahs]);

  // MUSHAF anchor page (the page to land on): explicit ayah (favourites) >
  // explicit page (search) > this surah's start page. Kept separate from
  // currentVisiblePage (actual scroll position) to avoid feedback loops, and the
  // surah-start anchor only applies when the surah actually changes (so toggling
  // list<->mushaf stays on the current ayah's page).
  // Route parameters are applied ONCE per opening (they stay in the URL afterwards);
  // re-applying them on a mode switch used to send the reader back to the favourite.
  const appliedOpeningRef = useRef<string | null>(null);
  useEffect(() => {
    const opening = `${surahId}|${initialAyah ?? ''}|${initialPage ?? ''}`;
    if (appliedOpeningRef.current === opening) return;
    appliedOpeningRef.current = opening;
    if (initialAyah) {
      const num = parseInt(initialAyah, 10);
      const a = surahAyahs.find((x) => x.ayahNumber === num);
      if (a) {
        goToPaperPage(a.page);
        if (initialMode === 'mushaf') setStopAyahByPage((prev) => ({ ...prev, [a.page]: `${surahId}:${num}` }));
        return;
      }
    }
    if (initialPage) {
      goToPaperPage(parseInt(initialPage, 10));
      return;
    }
    goToPaperPage(startPage);
  }, [initialAyah, initialPage, initialMode, surahId, surahAyahs, startPage, goToPaperPage]);

  // Scroll the mushaf to the anchor page. Uses a RAW offset (not scrollToIndex,
  // which can fail for far indices) and waits until the page height has been
  // measured (mushafAreaHeight), so opening/switching a surah always lands on
  // its page. Re-issued on a frame + a short delay to beat layout timing.
  itemHeightRef.current = PAGE_ITEM_HEIGHT;
  // Cancels the pending re-issue of a programmatic scroll; called when the reader starts a
  // swipe, so a quick swipe right after opening a favourite is never pulled back.
  const cancelPendingScrollRef = useRef<() => void>(() => {});
  const scrollMushafTo = useCallback((page: number) => {
    const offset = Math.max(0, page - 1) * itemHeightRef.current;
    const raf = requestAnimationFrame(() => {
      mushafFlatListRef.current?.scrollToOffset({ offset, animated: false });
    });
    const t = setTimeout(() => {
      mushafFlatListRef.current?.scrollToOffset({ offset, animated: false });
    }, 160);
    const cancel = () => {
      cancelAnimationFrame(raf);
      clearTimeout(t);
    };
    cancelPendingScrollRef.current = cancel;
    return cancel;
  }, []);

  // ---- Native page turning ----
  // Android ignored the app's scroll requests while its own fling was running, and its own
  // paging snapped 1449px apart on 1600px pages (release builds, measured). So on native the
  // list does not scroll by finger at all: a vertical swipe turns exactly one page.
  const turnPage = useCallback((dir: number) => {
    cancelPendingScrollRef.current(); // a swipe right after opening a favourite is never pulled back
    const h = itemHeightRef.current;
    const current = Math.max(0, surahPages.indexOf(currentVisiblePageRef.current));
    const target = Math.max(0, Math.min(current + dir, surahPages.length - 1));
    if (target === current) return;
    mushafFlatListRef.current?.scrollToOffset({ offset: target * h, animated: true });
    const page = surahPages[target];
    currentVisiblePageRef.current = page;
    setCurrentVisiblePage(page);
  }, [surahPages]);
  const turnPageRef = useRef(turnPage);
  turnPageRef.current = turnPage;
  const mushafSwipe = useMemo(() => PanResponder.create({
    // Only clear vertical drags: taps still reach the page (ayah selection).
    onMoveShouldSetPanResponderCapture: (_e, g) => Math.abs(g.dy) > 12 && Math.abs(g.dy) > Math.abs(g.dx) * 1.5,
    onPanResponderRelease: (_e, g) => {
      if (Math.abs(g.dy) > 40 || (Math.abs(g.vy) > 0.3 && Math.abs(g.dy) > 12)) {
        turnPageRef.current(g.dy < 0 ? 1 : -1);
      }
    },
    onPanResponderTerminationRequest: () => false,
  }), []);

  const measured = mushafAreaHeight != null;
  // A navigation request (open surah / favourite / search / jump): go to its page.
  useEffect(() => {
    if (viewMode !== 'mushaf' || !measured) return; // wait for the real page height
    return scrollMushafTo(anchor.page);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [anchor, measured]);

  // Entering the paper view, or the page size changing (rotation, font scale): keep the
  // page the reader is ON — never jump back to an earlier navigation target.
  useEffect(() => {
    if (viewMode !== 'mushaf' || !measured) return;
    return scrollMushafTo(currentVisiblePageRef.current);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [viewMode, PAGE_ITEM_HEIGHT]);

  useEffect(() => { repeatRef.current = repeatCount; }, [repeatCount]);

  // Audio status callback
  useEffect(() => {
    audioService.setStatusCallback((status) => {
      if (status.didJustFinish) {
        const ayahNum = currentPlayingRef.current;
        if (repeatRef.current > 0 && currentRepeatRef.current < repeatRef.current) {
          currentRepeatRef.current++;
          const ayah = surahAyahs.find((a) => a.ayahNumber === ayahNum);
          if (ayah) audioService.playAyah(ayah.id);
        } else {
          currentRepeatRef.current = 0;
          if (ayahNum < surahAyahs.length) {
            const nextNum = ayahNum + 1;
            const nextAyah = surahAyahs.find((a) => a.ayahNumber === nextNum);
            if (nextAyah) {
              setCurrentPlayingAyah(nextNum);
              audioService.playAyah(nextAyah.id);
            }
          } else {
            setIsPlaying(false);
            setIsPaused(false);
            setCurrentPlayingAyah(0);
            audioService.stop();
          }
        }
      }
    });
    return () => { audioService.stop(); };
  }, [surahAyahs]);

  const handlePlayAyah = async (ayahNumber: number) => {
    if (currentPlayingAyah === ayahNumber && isPlaying) {
      await audioService.pause();
      setIsPlaying(false);
      setIsPaused(true);
    } else if (currentPlayingAyah === ayahNumber && isPaused) {
      await audioService.resume();
      setIsPlaying(true);
      setIsPaused(false);
    } else {
      const ayah = surahAyahs.find((a) => a.ayahNumber === ayahNumber);
      if (ayah) {
        setCurrentPlayingAyah(ayahNumber);
        setIsPlaying(true);
        setIsPaused(false);
        currentRepeatRef.current = 0;
        await audioService.playAyah(ayah.id);
      }
    }
  };

  const handlePlay = async () => {
    if (isPaused) {
      await audioService.resume();
      setIsPlaying(true);
      setIsPaused(false);
    } else if (currentPlayingAyah > 0) {
      const ayah = surahAyahs.find((a) => a.ayahNumber === currentPlayingAyah);
      if (ayah) {
        await audioService.playAyah(ayah.id);
        setIsPlaying(true);
        setIsPaused(false);
      }
    }
  };

  const handlePause = async () => {
    await audioService.pause();
    setIsPlaying(false);
    setIsPaused(true);
  };

  const handleNext = async () => {
    if (currentPlayingAyah < surahAyahs.length) {
      const nextNum = currentPlayingAyah + 1;
      const nextAyah = surahAyahs.find((a) => a.ayahNumber === nextNum);
      if (nextAyah) {
        setCurrentPlayingAyah(nextNum);
        currentRepeatRef.current = 0;
        await audioService.playAyah(nextAyah.id);
        setIsPlaying(true);
        setIsPaused(false);
      }
    }
  };

  const handlePrevious = async () => {
    if (currentPlayingAyah > 1) {
      const prevNum = currentPlayingAyah - 1;
      const prevAyah = surahAyahs.find((a) => a.ayahNumber === prevNum);
      if (prevAyah) {
        setCurrentPlayingAyah(prevNum);
        currentRepeatRef.current = 0;
        await audioService.playAyah(prevAyah.id);
        setIsPlaying(true);
        setIsPaused(false);
      }
    }
  };

  const handleStop = async () => {
    await audioService.stop();
    setIsPlaying(false);
    setIsPaused(false);
    setCurrentPlayingAyah(0);
  };

  // Jump the mushaf reader to a specific page; if the page belongs to another
  // surah, navigate there in mushaf mode and land on that page.
  const jumpToPage = useCallback((targetSurahId: number, page: number, ayahNumber: number) => {
    if (targetSurahId === surahId) {
      goToPaperPage(page); // the anchor effect does the one scroll
    } else {
      router.replace({
        pathname: `/surah/${targetSurahId}`,
        params: { initialMode: 'mushaf', initialPage: String(page), initialAyah: String(ayahNumber) },
      });
    }
  }, [surahId, router, goToPaperPage]);

  // Mark an ayah as the reader's stop position on a paper page.
  const handleSetStop = useCallback((ayah: Ayah) => {
    if (mushafPickerPage != null) {
      setStopAyahByPage((prev) => ({ ...prev, [mushafPickerPage]: `${ayah.surahId}:${ayah.ayahNumber}` }));
    }
  }, [mushafPickerPage]);

  // Open a paper-page ayah in the ayah-by-ayah (list) reader, navigating to its
  // own surah when the page spans two surahs.
  const handleOpenAyahInList = useCallback((ayah: Ayah) => {
    setMushafPickerPage(null);
    router.push({
      pathname: `/surah/${ayah.surahId}`,
      params: { initialMode: 'list', initialAyah: String(ayah.ayahNumber) },
    });
  }, [router]);

  // Stable page renderer so a page change (header update) does not re-render every page.
  const playAyahRef = useRef<(n: number) => void>(() => {});
  playAyahRef.current = (n: number) => handlePlayAyah(n);
  const onSelectMushafAyah = useCallback((ayah: Ayah) => playAyahRef.current(ayah.ayahNumber), []);
  const selectedMushafAyahId = currentPlayingAyah > 0
    ? surahAyahs.find((a) => a.ayahNumber === currentPlayingAyah)?.id
    : undefined;
  const renderMushafPage = useCallback(({ item: pageNum }: { item: number }) => (
    <TouchableOpacity
      activeOpacity={1}
      // Exactly one viewport per page: the item's real height must equal getItemLayout's
      // length, or small differences add up page after page and the next page peeks in.
      style={[styles.mushafPageTouch, { height: PAGE_ITEM_HEIGHT }]}
      onPress={() => setMushafPickerPage(pageNum)}
    >
      <MushafPageView
        pageNumber={pageNum}
        ayahs={getAyahsByPage(pageNum)}
        selectedAyahId={selectedMushafAyahId}
        onSelectAyah={onSelectMushafAyah}
        fontSize={fontSize}
        dims={mushafDims}
      />
    </TouchableOpacity>
  ), [PAGE_ITEM_HEIGHT, selectedMushafAyahId, onSelectMushafAyah, fontSize, mushafDims]);

  // Jump the ayah list to a row once it is visible (see onScrollToIndexFailed for far rows).
  const pendingListIndexRef = useRef<number | null>(null);
  const listScrollAttemptRef = useRef(0);
  useEffect(() => {
    if (viewMode !== 'list' || pendingListIndexRef.current == null) return;
    const index = pendingListIndexRef.current;
    pendingListIndexRef.current = null;
    listScrollAttemptRef.current = 0;
    const raf = requestAnimationFrame(() => {
      try {
        flatListRef.current?.scrollToIndex({ index, animated: false, viewPosition: 0 });
      } catch {
        // reported through onScrollToIndexFailed
      }
    });
    return () => cancelAnimationFrame(raf);
  }, [viewMode]);

  const handleToggleViewMode = () => {
    if (viewMode === 'list') {
      // Transition from List (آية آية) to Mushaf
      const targetAyahNum = activeActionAyah || (currentPlayingAyah > 0 ? currentPlayingAyah : currentVisibleAyahRef.current);
      const targetAyahObj = surahAyahs.find((a) => a.ayahNumber === targetAyahNum) || surahAyahs[0];
      const targetPage = targetAyahObj ? targetAyahObj.page : (startPage || 1);

      goToPaperPage(targetPage); // the anchor effect scrolls once the paper view is shown
      setViewMode('mushaf');
    } else {
      // Transition from Mushaf to List (آية آية)
      const targetPage = currentVisiblePageRef.current;
      const ayahsOnPage = surahAyahs.filter((a) => a.page === targetPage);
      // Prioritize currently playing ayah if it is on this page, otherwise first ayah on page
      const playingOnPage = currentPlayingAyah > 0 && surahAyahs.find((a) => a.ayahNumber === currentPlayingAyah && a.page === targetPage);
      const targetAyahNum = playingOnPage ? currentPlayingAyah : (ayahsOnPage[0]?.ayahNumber || 1);
      const targetAyahIndex = surahAyahs.findIndex((a) => a.ayahNumber === targetAyahNum);

      currentVisibleAyahRef.current = targetAyahNum;
      setCurrentVisibleAyah(targetAyahNum);
      // Scrolled once the list is visible (a hidden list cannot measure or scroll).
      pendingListIndexRef.current = targetAyahIndex >= 0 ? targetAyahIndex : null;
      setViewMode('list');
    }
  };

  if (!surahMeta) {
    return (
      <View style={[styles.container, { backgroundColor: colors.background }]}>
        <Header title="خطأ" showBack />
        <View style={styles.center}>
          <Text style={{ color: colors.text }}>السورة غير موجودة</Text>
        </View>
      </View>
    );
  }

  return (
    <View style={[styles.container, { backgroundColor: colors.background }]}>
      <Header
        title={displaySurah?.name ?? surahMeta.name}
        subtitle={`${toArabicDigits(displaySurah?.versesCount ?? surahMeta.versesCount)} آية • الصفحة ${toArabicDigits(currentVisiblePage)}‏`}
        showBack
        onTitlePress={() => setShowSurahPicker(true)}
        rightIcon="options-outline"
        onRightPress={() => setShowSettings(true)}
      />

      {/* Quick Reading Toolbar */}
      <View style={[styles.toolbarContainer, { backgroundColor: '#EAF6EE', borderBottomColor: '#C6E7D0' }]}>
        {viewMode === 'mushaf' ? (
          <View style={styles.mushafToolbarRow}>
            {/* Next Surah — far right, arrow points right */}
            <TouchableOpacity
              style={[
                styles.toolbarPill,
                surahId >= 114 ? styles.toolbarPillDisabled : styles.toolbarPillInactive,
              ]}
              disabled={surahId >= 114}
              onPress={handleNextSurah}
            >
              <Text style={{ color: surahId >= 114 ? '#9CA3AF' : '#1B7F5A', fontSize: 13, lineHeight: 16 }}>{"▶"}</Text>
              <Text style={[styles.toolbarPillText, { color: surahId >= 114 ? '#9CA3AF' : '#1B7F5A' }]}>
                التالية
              </Text>
            </TouchableOpacity>

            {/* Surah Index Selector */}
            <TouchableOpacity
              style={[styles.toolbarPill, styles.toolbarPillActive, { flex: 1, justifyContent: 'center' }]}
              onPress={() => setShowSurahPicker(true)}
            >
              <Ionicons name="albums-outline" size={16} color="#1B7F5A" />
              <Text style={[styles.toolbarPillText, { color: '#1B7F5A', fontWeight: '700' }]} numberOfLines={1}>
                فهرس السور ({displaySurah?.name ?? surahMeta.name})
              </Text>
            </TouchableOpacity>

            {/* Toggle to List View */}
            <TouchableOpacity
              style={[styles.toolbarPill, styles.toolbarPillInactive]}
              onPress={handleToggleViewMode}
            >
              <Ionicons name="list-outline" size={16} color="#374151" />
              <Text style={[styles.toolbarPillText, { color: '#374151' }]}>
                آية آية
              </Text>
            </TouchableOpacity>

            {/* Search the paper mushaf (tap a page also opens this) */}
            <TouchableOpacity
              style={[styles.toolbarPill, styles.toolbarPillInactive]}
              onPress={() => setShowMushafSearch(true)}
            >
              <Ionicons name="search" size={16} color="#1B7F5A" />
            </TouchableOpacity>

            {/* Previous Surah — far left, arrow points left */}
            <TouchableOpacity
              style={[
                styles.toolbarPill,
                surahId <= 1 ? styles.toolbarPillDisabled : styles.toolbarPillInactive,
              ]}
              disabled={surahId <= 1}
              onPress={handlePreviousSurah}
            >
              <Text style={[styles.toolbarPillText, { color: surahId <= 1 ? '#9CA3AF' : '#1B7F5A' }]}>
                السابقة
              </Text>
              <Text style={{ color: surahId <= 1 ? '#9CA3AF' : '#1B7F5A', fontSize: 13, lineHeight: 16 }}>{"◀"}</Text>
            </TouchableOpacity>
          </View>
        ) : (
          <View style={styles.listToolbarRow}>
            {/* Surah Selector in List View */}
            <TouchableOpacity
              style={[styles.toolbarPill, styles.toolbarPillInactive]}
              onPress={() => setShowSurahPicker(true)}
            >
              <Ionicons name="albums-outline" size={16} color="#1B7F5A" />
              <Text style={[styles.toolbarPillText, { color: '#1B7F5A' }]}>
                السور
              </Text>
            </TouchableOpacity>

            {/* Translation Toggle */}
            <TouchableOpacity
              style={[
                styles.toolbarPill,
                showTranslation ? styles.toolbarPillActive : styles.toolbarPillInactive,
              ]}
              onPress={() => setShowTranslation(!showTranslation)}
            >
              <Ionicons
                name={showTranslation ? "checkmark-circle" : "language-outline"}
                size={16}
                color={showTranslation ? '#1B7F5A' : '#374151'}
              />
              <Text style={[styles.toolbarPillText, { color: showTranslation ? '#1B7F5A' : '#374151' }]}>
                الترجمة
              </Text>
            </TouchableOpacity>

            {/* Tafsir Toggle */}
            <TouchableOpacity
              style={[
                styles.toolbarPill,
                showTafsir ? styles.toolbarPillActive : styles.toolbarPillInactive,
              ]}
              onPress={() => setShowTafsir(!showTafsir)}
            >
              <Ionicons
                name={showTafsir ? "checkmark-circle" : "book-outline"}
                size={16}
                color={showTafsir ? '#1B7F5A' : '#374151'}
              />
              <Text style={[styles.toolbarPillText, { color: showTafsir ? '#1B7F5A' : '#374151' }]}>
                التفسير
              </Text>
            </TouchableOpacity>

            {/* Full Surah Tafsir */}
            <TouchableOpacity
              style={[styles.toolbarPill, styles.toolbarPillInactive]}
              onPress={() => router.push(`/tafsir/surah/${surahId}`)}
            >
              <Ionicons name="document-text-outline" size={16} color="#1B7F5A" />
              <Text style={[styles.toolbarPillText, { color: '#1B7F5A' }]}>
                تفسير السورة
              </Text>
            </TouchableOpacity>

            {/* Export / Share Word */}
            <TouchableOpacity
              style={[styles.toolbarPill, styles.toolbarPillInactive]}
              onPress={() => setShowWordExport(true)}
            >
              <Ionicons name="share-outline" size={16} color="#2563EB" />
              <Text style={[styles.toolbarPillText, { color: '#2563EB' }]}>
                Word
              </Text>
            </TouchableOpacity>

            {/* Font Size controls */}
            <View style={styles.fontControlsInline}>
              <TouchableOpacity
                style={[styles.fontInlineBtn, { backgroundColor: '#FFFFFF', borderColor: '#C6E7D0', borderWidth: 1 }]}
                onPress={() => setFontSize(Math.max(18, fontSize - 2))}
              >
                <Text style={[styles.fontInlineText, { color: '#1B7F5A' }]}>أ-</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[styles.fontInlineBtn, { backgroundColor: '#FFFFFF', borderColor: '#C6E7D0', borderWidth: 1 }]}
                onPress={() => setFontSize(Math.min(42, fontSize + 2))}
              >
                <Text style={[styles.fontInlineText, { color: '#1B7F5A' }]}>أ+</Text>
              </TouchableOpacity>
            </View>

            {/* View Mode Toggle Button */}
            <TouchableOpacity
              style={[styles.toolbarPill, styles.toolbarPillInactive]}
              onPress={handleToggleViewMode}
            >
              <Ionicons name="book-outline" size={16} color="#374151" />
              <Text style={[styles.toolbarPillText, { color: '#374151' }]}>
                المصحف
              </Text>
            </TouchableOpacity>
          </View>
        )}
      </View>

      {/* Main Content Area: Dual persistent views */}
      <View style={styles.mainContent}>
        {/* Mushaf (المصحف الورقي) View */}
        <View
          style={[
            styles.viewContainer,
            viewMode === 'mushaf' ? styles.visibleView : styles.invisibleView,
          ]}
        >
          {/* Stop marker + hint as top lines, not floating over the mushaf page. */}
          {/* Fixed-height bar above the page (the page area never resizes while scrolling): the hint,
              and on the favourite's page the stop label stacked above it. Fixed small text so it never
              outgrows the Mushaf text when the app text size is enlarged. */}
          <View style={styles.mushafHintBar}>
            {currentStopLabel ? (
              <View style={[styles.mushafStopFixedBar, { backgroundColor: colors.secondary, paddingVertical: 0 }]}>
                <Ionicons name="flag" size={9} color="#FFF" />
                <Text style={[styles.mushafStopBadgeText, STACKED_TEXT]} numberOfLines={1}>
                  توقف عند {currentStopLabel}
                </Text>
              </View>
            ) : null}
            <Text
              style={[styles.mushafHintText, currentStopLabel ? STACKED_TEXT : SMALL_FIXED_TEXT, { color: colors.textSecondary }]}
              numberOfLines={1}
            >
              اضغط على أي صفحة لاختيار آية (تحديد/مفضلة)، وللبحث استخدم زرّ العدسة
            </Text>
          </View>
          <View
            style={styles.mushafScrollWrap}
            // Whole pixels, rounded DOWN: a page never exceeds the viewport (no peek), and page
            // boundaries stay exact integers so fractions can't add up over 604 pages.
            onLayout={(e) => setMushafAreaHeight(Math.floor(e.nativeEvent.layout.height))}
            {...(Platform.OS === 'web' ? {} : mushafSwipe.panHandlers)}
          >
            {/* Created only once the real area height is known, and recreated if it changes:
                Android keeps the paging/snap settings a list was created with, so a list made with
                the first, estimated page height kept paging by that height (1449px of a 1600px page)
                and showed part of the previous page after every swipe. */}
            {mushafAreaHeight != null && (
            <FlatList
              key={`mushaf-${PAGE_ITEM_HEIGHT}`}
              ref={mushafFlatListRef}
              data={surahPages}
              keyExtractor={(item) => `mushaf_page_${item}`}
              onScroll={handleMushafScroll}
              // One page per swipe. Web: CSS paging (the list is exactly one page tall, style below).
              // Native: no finger scrolling; the swipe handler on the wrapper turns one page (see turnPage).
              pagingEnabled={Platform.OS === 'web'}
              scrollEnabled={Platform.OS === 'web'}
              onScrollEndDrag={Platform.OS === 'web' ? handleMushafScrollEnd : undefined}
              onMomentumScrollEnd={handleMushafScrollEnd}
              scrollEventThrottle={16}
              style={{ height: PAGE_ITEM_HEIGHT, flexGrow: 0 }}
              onViewableItemsChanged={onViewablePagesChanged}
              viewabilityConfig={pageViewabilityConfig}
              getItemLayout={(data, index) => ({
                length: PAGE_ITEM_HEIGHT,
                offset: PAGE_ITEM_HEIGHT * index,
                index,
              })}
              onScrollToIndexFailed={(info) => {
                const targetOffset = PAGE_ITEM_HEIGHT * info.index;
                mushafFlatListRef.current?.scrollToOffset({ offset: targetOffset, animated: false });
                setTimeout(() => {
                  mushafFlatListRef.current?.scrollToIndex({ index: info.index, animated: false, viewPosition: 0 });
                }, 80);
              }}
              renderItem={renderMushafPage}
              // A page fills the screen: keep only a few mounted (default ~21 is heavy on phones).
              windowSize={5}
              contentContainerStyle={styles.mushafContent}
              showsVerticalScrollIndicator={false}
            />
            )}
          </View>
        </View>

        {/* List (آية آية) View */}
        <View
          style={[
            styles.viewContainer,
            viewMode === 'list' ? styles.visibleView : styles.invisibleView,
          ]}
        >
          {/* Fixed hint bar (does NOT scroll with the list) */}
          <View style={[styles.listHintFixed, { backgroundColor: colors.background, borderBottomColor: colors.borderLight }]}>
            <Text style={[styles.hintText, { color: colors.textSecondary }]}>
              اضغط على أي آية لإظهار خياراتها: تشغيل • تفسير • ترجمة • حفظ • بحث
            </Text>
          </View>
          <FlatList
            ref={flatListRef}
            data={surahAyahs}
            keyExtractor={(item) => `${item.surahId}_${item.ayahNumber}`}
            onViewableItemsChanged={onViewableAyahsChanged}
            viewabilityConfig={viewabilityConfig}
            maxToRenderPerBatch={30}
            ListHeaderComponent={
              <View style={styles.listHeaderWrap}>
                {/* Surah Info Banner */}
                <View style={[styles.surahBanner, { backgroundColor: colors.surfaceVariant, borderColor: colors.borderLight }]}>
                  <Text style={[styles.bannerText, { color: colors.textSecondary }]}>
                    {surahMeta.revelationType === 'meccan' ? 'مكية' : 'مدنية'} •{' '}
                    الجزء {surahMeta.juz[0]} • الترتيب {surahMeta.order}
                  </Text>
                </View>

                {/* Bismillah: only for surahs other than Al-Fatiha (1) and At-Tawbah (9) */}
                {surahId !== 1 && surahId !== 9 && (
                  <View style={[styles.bismillah, { backgroundColor: '#EAF6EE', borderColor: '#C6E7D0', borderWidth: 1 }]}>
                    <Text style={[styles.bismillahText, { color: colors.primary }]}>
                      بِسْمِ ٱللّّٰهِ ٱلرَّّحْمٰنِ ٱلرَّحِيمِ
                    </Text>
                  </View>
                )}
              </View>
            }
            onScrollToIndexFailed={(info) => {
              // Ayahs have different heights, so a far ayah is reached in steps: jump to an
              // estimate from the MEASURED average height, let those rows render, try again.
              // The list only grows a batch at a time, so a far ayah (2:265) can take a few
              // dozen rounds; 60 covers the longest surah.
              if (listScrollAttemptRef.current++ >= 60) return;
              const estimate = info.averageItemLength > 0 ? info.averageItemLength * info.index : ayahOffsets[info.index] || 0;
              flatListRef.current?.scrollToOffset({ offset: estimate, animated: false });
              setTimeout(() => {
                try {
                  flatListRef.current?.scrollToIndex({ index: info.index, animated: false, viewPosition: 0 });
                } catch {
                  // reported again through onScrollToIndexFailed
                }
              }, 100);
            }}
          renderItem={({ item, index }) => (
            <AyahView
              index={index}
              surahId={surahId}
              surahName={surahMeta.name}
              ayahNumber={item.ayahNumber}
              arabicText={item.text}
              translation={getTranslation(item.ayahNumber)}
              showTranslation={showTranslation}
              tafsirs={showTafsir ? getTafsirs(item.ayahNumber) : undefined}
              showTafsir={showTafsir}
              fontSize={fontSize}
              onPlayAudio={() => handlePlayAyah(item.ayahNumber)}
              isPlaying={isPlaying && currentPlayingAyah === item.ayahNumber}
              highlighted={currentPlayingAyah === item.ayahNumber}
              showActions={activeActionAyah === item.ayahNumber}
              onToggleActions={() =>
                setActiveActionAyah((prev) => (prev === item.ayahNumber ? null : item.ayahNumber))
              }
            />
          )}
          contentContainerStyle={styles.listContent}
          showsVerticalScrollIndicator={false}
        />
      </View>
      </View>

      {/* Audio Player */}
      {(isPlaying || isPaused) && currentPlayingAyah > 0 && (
        <AudioPlayer
          isPlaying={isPlaying}
          currentAyah={currentPlayingAyah}
          totalAyahs={surahAyahs.length}
          surahName={surahMeta.name}
          onPlay={handlePlay}
          onPause={handlePause}
          onNext={handleNext}
          onPrevious={handlePrevious}
          onStop={handleStop}
          repeatCount={repeatCount}
          onRepeatChange={setRepeatCount}
        />
      )}

      {/* Paper-mushaf search */}
      <MushafSearchModal
        visible={showMushafSearch}
        onClose={() => setShowMushafSearch(false)}
        onJump={jumpToPage}
      />

      {/* Paper-mushaf page ayah picker (stop marker + favourite from a page) */}
      <MushafPageAyahsModal
        visible={mushafPickerPage != null}
        pageNumber={mushafPickerPage}
        stopKey={mushafPickerPage != null ? stopAyahByPage[mushafPickerPage] : undefined}
        onClose={() => setMushafPickerPage(null)}
        onSetStop={handleSetStop}
        onOpenInList={handleOpenAyahInList}
        onSearch={() => { setMushafPickerPage(null); setShowMushafSearch(true); }}
      />

      {/* Word Export & Share Modal */}
      <WordExportModal
        visible={showWordExport}
        onClose={() => setShowWordExport(false)}
        surahId={displaySurah?.id ?? surahId}
        defaultIncludeTafsir={showTafsir}
      />

      {/* Settings Modal */}
      <Modal visible={showSettings} transparent animationType="fade" onRequestClose={() => setShowSettings(false)}>
        <TouchableOpacity style={styles.modalOverlay} activeOpacity={1} onPress={() => setShowSettings(false)}>
          <View style={[styles.settingsPanel, { backgroundColor: colors.surface }]}>
            <Text style={[styles.settingsTitle, { color: colors.text }]}>إعدادات القراءة</Text>
            <View style={styles.settingRow}>
              <Text style={[styles.settingLabel, { color: colors.textSecondary }]}>حجم الخط</Text>
              <View style={styles.fontControls}>
                <TouchableOpacity style={[styles.fontBtn, { backgroundColor: colors.primaryLight }]} onPress={() => setFontSize(Math.max(18, fontSize - 2))}>
                  <Text style={[styles.fontBtnText, { color: colors.primary }]}>-</Text>
                </TouchableOpacity>
                <Text style={[styles.fontValue, { color: colors.text }]}>{fontSize}</Text>
                <TouchableOpacity style={[styles.fontBtn, { backgroundColor: colors.primaryLight }]} onPress={() => setFontSize(Math.min(40, fontSize + 2))}>
                  <Text style={[styles.fontBtnText, { color: colors.primary }]}>+</Text>
                </TouchableOpacity>
              </View>
            </View>
            <TouchableOpacity style={[styles.settingRow, { borderTopWidth: 1, borderTopColor: colors.borderLight }]} onPress={() => setShowTranslation(!showTranslation)}>
              <Text style={[styles.settingLabel, { color: colors.textSecondary }]}>الترجمة الإنجليزية</Text>
              <Ionicons name={showTranslation ? 'checkmark-circle' : 'ellipse-outline'} size={24} color={showTranslation ? colors.primary : colors.textLight} />
            </TouchableOpacity>
            <TouchableOpacity style={[styles.settingRow, { borderTopWidth: 1, borderTopColor: colors.borderLight }]} onPress={() => setShowTafsir(!showTafsir)}>
              <View style={styles.settingColumn}>
                <Text style={[styles.settingLabel, { color: colors.textSecondary }]}>التفاسير المختارة</Text>
                {showTafsir && (
                  <Text style={[styles.tafsirSummary, { color: colors.primary }]}>
                    {selectedTafsirs
                      .map((tid) => ALL_TAFSIR_SOURCES.find((s) => s.id === tid)?.name)
                      .filter(Boolean)
                      .join('، ') || 'لم يتم اختيار تفسير'}
                  </Text>
                )}
              </View>
              <Ionicons name={showTafsir ? 'checkmark-circle' : 'ellipse-outline'} size={24} color={showTafsir ? colors.primary : colors.textLight} />
            </TouchableOpacity>

            <TouchableOpacity
              style={[styles.settingRow, { borderTopWidth: 1, borderTopColor: colors.borderLight }]}
              onPress={() => {
                setShowSettings(false);
                router.push(`/tafsir/surah/${displaySurah?.id ?? surahId}`);
              }}
            >
              <Text style={[styles.settingLabel, { color: colors.primary }]}>تفسير السورة كاملة</Text>
              <Ionicons name="document-text-outline" size={24} color={colors.primary} />
            </TouchableOpacity>

            <TouchableOpacity
              style={[styles.settingRow, { borderTopWidth: 1, borderTopColor: colors.borderLight }]}
              onPress={() => {
                setShowSettings(false);
                setShowWordExport(true);
              }}
            >
              <Text style={[styles.settingLabel, { color: '#2563EB' }]}>تصدير / مشاركة كملف Word</Text>
              <Ionicons name="document-attach-outline" size={24} color="#2563EB" />
            </TouchableOpacity>

            {/* English Tafsir Selection */}
            <View style={[styles.settingRow, { borderTopWidth: 1, borderTopColor: colors.borderLight, flexDirection: 'column', alignItems: 'stretch', gap: 6 }]}>
              <Text style={[styles.settingLabel, { color: colors.textSecondary }]}>مصدر التفسير بالإنجليزية</Text>
              <View style={{ flexDirection: 'row', gap: 8, marginTop: 4 }}>
                <TouchableOpacity
                  style={[
                    styles.toolbarPill,
                    selectedEnglishTafsir === 'mukhtasar' ? styles.toolbarPillActive : styles.toolbarPillInactive,
                    { flex: 1, justifyContent: 'center' },
                  ]}
                  onPress={() => setSelectedEnglishTafsir('mukhtasar')}
                >
                  <Text
                    style={[
                      styles.toolbarPillText,
                      { color: selectedEnglishTafsir === 'mukhtasar' ? '#1B7F5A' : '#374151', textAlign: 'center' },
                    ]}
                  >
                    المختصر (افتراضي)
                  </Text>
                </TouchableOpacity>
                <TouchableOpacity
                  style={[
                    styles.toolbarPill,
                    selectedEnglishTafsir === 'jalalayn' ? styles.toolbarPillActive : styles.toolbarPillInactive,
                    { flex: 1, justifyContent: 'center' },
                  ]}
                  onPress={() => setSelectedEnglishTafsir('jalalayn')}
                >
                  <Text
                    style={[
                      styles.toolbarPillText,
                      { color: selectedEnglishTafsir === 'jalalayn' ? '#1B7F5A' : '#374151', textAlign: 'center' },
                    ]}
                  >
                    الجلالين
                  </Text>
                </TouchableOpacity>
              </View>
            </View>
            <TouchableOpacity style={[styles.settingRow, { borderTopWidth: 1, borderTopColor: colors.borderLight }]} onPress={() => { setShowSettings(false); handlePlayAyah(1); }}>
              <Text style={[styles.settingLabel, { color: colors.primary }]}>تشغيل من البداية</Text>
              <Ionicons name="play-circle" size={24} color={colors.primary} />
            </TouchableOpacity>
          </View>
        </TouchableOpacity>
      </Modal>

      {/* Surah Picker (inline overlay: a native Modal blocks router navigation on
          Android, which is why selecting a surah left it open in the paper mushaf). */}
      {showSurahPicker && (
        <View style={[styles.surahModalOverlay, { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, zIndex: 60 }]}>
          <TouchableOpacity
            style={StyleSheet.absoluteFill}
            activeOpacity={1}
            onPress={() => { setShowSurahPicker(false); setSurahSearchQuery(''); }}
          />
          <View style={[styles.surahModalContainer, { backgroundColor: colors.surface }]}>
            {/* Modal Header */}
            <View style={[styles.surahModalHeader, { borderBottomColor: colors.borderLight }]}>
              <View style={{ width: 36 }} />
              <View style={{ alignItems: 'center' }}>
                <Text style={[styles.surahModalTitle, { color: colors.primary }]}>فهرس سور القرآن الكريم</Text>
                <Text style={[styles.surahModalSubtitle, { color: colors.textLight }]}>
                  {viewMode === 'mushaf' ? 'اختر سورة لفتحها في المصحف مباشرة' : 'اختر سورة للقراءة'}
                </Text>
              </View>
              <TouchableOpacity
                onPress={() => {
                  setShowSurahPicker(false);
                  setSurahSearchQuery('');
                }}
                style={styles.surahModalCloseBtn}
              >
                <Ionicons name="close" size={24} color={colors.textSecondary} />
              </TouchableOpacity>
            </View>

            {/* Search Input */}
            <View style={[styles.surahSearchBox, { backgroundColor: colors.surfaceVariant, borderColor: colors.borderLight }]}>
              <Ionicons name="search-outline" size={20} color={colors.textLight} />
              <TextInput
                style={[styles.surahSearchInput, { color: colors.text }]}
                placeholder="ابحث عن اسم السورة أو رقمها أو رقم الصفحة..."
                placeholderTextColor={colors.textLight}
                value={surahSearchQuery}
                onChangeText={setSurahSearchQuery}
                textAlign="right"
              />
              {surahSearchQuery.length > 0 && (
                <TouchableOpacity onPress={() => setSurahSearchQuery('')}>
                  <Ionicons name="close-circle" size={18} color={colors.textLight} />
                </TouchableOpacity>
              )}
            </View>

            {/* Surah List */}
            <FlatList
              data={filteredSurahs}
              keyExtractor={(item) => `picker_surah_${item.id}`}
              showsVerticalScrollIndicator={false}
              contentContainerStyle={{ paddingBottom: 24, paddingHorizontal: 16 }}
              renderItem={({ item, index }) => {
                const isCurrent = item.id === surahId;
                return (
                  <TouchableOpacity
                    style={[
                      styles.surahPickerCard,
                      {
                        backgroundColor: isCurrent ? '#EAF6EE' : stripeBg(index, colors),
                        borderColor: isCurrent ? '#1B7F5A' : colors.borderLight,
                      },
                    ]}
                    onPress={() => handleSelectSurah(item.id)}
                  >
                    {/* 1. Surah Number Circle (Right side in RTL) */}
                    <View
                      style={[
                        styles.surahPickerNumberCircle,
                        { backgroundColor: isCurrent ? '#1B7F5A' : colors.surfaceVariant },
                      ]}
                    >
                      <Text
                        style={[
                          styles.surahPickerNumberText,
                          { color: isCurrent ? '#FFF' : colors.primary },
                        ]}
                      >
                        {item.id}
                      </Text>
                    </View>

                    {/* 2. Surah Name & Metadata (Middle) */}
                    <View style={{ flex: 1, marginHorizontal: 12, alignItems: rtlAlign }}>
                      <View style={{ flexDirection: rtlRow, alignItems: 'center', gap: 6 }}>
                        <Text style={[styles.surahPickerNameText, { color: isCurrent ? '#1B7F5A' : colors.text }]}>
                          {item.name}
                        </Text>
                        {isCurrent && (
                          <View style={styles.currentBadge}>
                            <Text style={styles.currentBadgeText}>الحالية</Text>
                          </View>
                        )}
                      </View>
                      <Text style={[styles.surahPickerMetaText, { color: colors.textSecondary }]}>
                        {item.nameEn} • {item.revelationType === 'meccan' ? 'مكية' : 'مدنية'} • {item.versesCount} آية • الجزء {item.juz[0]}
                      </Text>
                    </View>

                    {/* 3. Page Badge (Left side in RTL) */}
                    <View style={styles.surahPickerPageBadge}>
                      <Text style={[styles.surahPickerPageText, { color: isCurrent ? '#1B7F5A' : colors.textSecondary }]}>
                        ص {item.page}
                      </Text>
                    </View>
                  </TouchableOpacity>
                );
              }}
            />
          </View>
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  mainContent: {
    flex: 1,
    position: 'relative',
  },
  viewContainer: {
    ...StyleSheet.absoluteFillObject,
  },
  visibleView: {
    opacity: 1,
    zIndex: 1,
  },
  invisibleView: {
    opacity: 0,
    zIndex: 0,
    pointerEvents: 'none',
  },
  center: { flex: 1, justifyContent: 'center', alignItems: 'center' },
  bismillah: {
    paddingVertical: Spacing.lg,
    marginHorizontal: Spacing.lg,
    marginTop: Spacing.sm,
    borderRadius: BorderRadius.lg,
    alignItems: 'center',
  },
  bismillahText: { fontSize: Fonts.sizes.quran, fontFamily: Fonts.arabic.quran },
  listHeaderWrap: {
    paddingBottom: Spacing.sm,
  },
  hintText: {
    fontSize: 12,
    fontWeight: '700',
    textAlign: 'center',
    writingDirection: 'rtl',
  },
  listHintFixed: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    zIndex: 6,
    alignItems: 'center',
    paddingVertical: 8,
    paddingHorizontal: Spacing.md,
    borderBottomWidth: 1,
  },
  pageHintOverlay: {
    position: 'absolute',
    bottom: Spacing.md,
    left: 0,
    right: 0,
    alignItems: 'center',
  },
  pageHintText: {
    fontSize: 10,
    paddingHorizontal: Spacing.md,
    paddingVertical: 3,
    borderRadius: BorderRadius.full,
    backgroundColor: 'rgba(255,255,255,0.88)',
    opacity: 0.9,
  },
  toolbarContainer: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: COMPACT ? Spacing.sm : Spacing.md,
    paddingVertical: 7,
    borderBottomWidth: 1,
  },
  toolbarPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: COMPACT ? 3 : 4,
    paddingVertical: COMPACT ? 5 : 6,
    paddingHorizontal: COMPACT ? 7 : 12,
    borderRadius: BorderRadius.full,
    borderWidth: 1,
  },
  toolbarPillActive: {
    backgroundColor: '#D1E7DD',
    borderColor: '#1B7F5A',
  },
  toolbarPillInactive: {
    backgroundColor: '#FFFFFF',
    borderColor: '#C6E7D0',
  },
  toolbarPillText: {
    fontSize: COMPACT ? 11 : Fonts.sizes.xs,
    fontWeight: '700',
  },
  fontControlsInline: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  fontInlineBtn: {
    paddingHorizontal: COMPACT ? 6 : 10,
    paddingVertical: 5,
    borderRadius: BorderRadius.sm,
    justifyContent: 'center',
    alignItems: 'center',
  },
  fontInlineText: {
    fontSize: COMPACT ? 12 : Fonts.sizes.sm,
    fontWeight: '700',
  },
  mushafContent: {
    paddingVertical: 0,
    paddingBottom: 80,
  },
  mushafScrollWrap: {
    flex: 1,
    width: '100%',
  },
  mushafHintBar: {
    height: 30,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: Spacing.md,
  },
  mushafHintText: {
    fontSize: 11,
    fontWeight: '700',
    textAlign: 'center',
    writingDirection: 'rtl',
    opacity: 0.8,
  },
  mushafPageTouch: {
    width: '100%',
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  mushafStopFixedBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    alignSelf: 'center',
    gap: Spacing.xs,
    paddingHorizontal: Spacing.sm,
    paddingVertical: 2,
    borderRadius: BorderRadius.md,
  },
  mushafStopBadge: {
    position: 'absolute',
    top: Spacing.sm,
    left: Spacing.md,
    right: Spacing.md,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    alignSelf: 'center',
    gap: Spacing.xs,
    paddingHorizontal: Spacing.md,
    paddingVertical: 4,
    borderRadius: BorderRadius.md,
    zIndex: 5,
  },
  mushafStopBadgeText: {
    color: '#FFF',
    fontFamily: Fonts.arabic.regular,
    fontSize: Fonts.sizes.xs,
  },
  surahBanner: {
    marginHorizontal: Spacing.lg,
    marginTop: Spacing.sm,
    paddingVertical: Spacing.sm,
    paddingHorizontal: Spacing.md,
    borderRadius: BorderRadius.md,
    borderWidth: 1,
    alignItems: 'center',
  },
  bannerText: { fontSize: Fonts.sizes.sm },
  listContent: { paddingVertical: Spacing.md, paddingTop: 42, paddingBottom: 120 },
  modalOverlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.5)', justifyContent: 'center', alignItems: 'center' },
  settingsPanel: { width: '85%', borderRadius: BorderRadius.xl, padding: Spacing.xl, gap: Spacing.md },
  settingsTitle: { fontSize: Fonts.sizes.xl, fontWeight: '700', textAlign: 'center', marginBottom: Spacing.sm },
  settingRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingVertical: Spacing.md },
  settingLabel: { fontSize: Fonts.sizes.md, fontWeight: '500' },
  settingColumn: { flex: 1, gap: 2 },
  tafsirSummary: { fontSize: Fonts.sizes.sm, fontWeight: '600' },
  fontControls: { flexDirection: 'row', alignItems: 'center', gap: Spacing.md },
  fontBtn: { width: 36, height: 36, borderRadius: 18, justifyContent: 'center', alignItems: 'center' },
  fontBtnText: { fontSize: Fonts.sizes.xl, fontWeight: '700' },
  fontValue: { fontSize: Fonts.sizes.lg, fontWeight: '600', minWidth: 30, textAlign: 'center' },
  mushafToolbarRow: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 6,
    rowGap: 6,
    width: '100%',
  },
  listToolbarRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'flex-start',
    flexWrap: 'wrap',
    gap: 6,
    rowGap: 6,
    width: '100%',
  },
  toolbarPillDisabled: {
    backgroundColor: '#F3F4F6',
    borderColor: '#E5E7EB',
    borderWidth: 1,
    opacity: 0.5,
  },
  surahModalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.5)',
    justifyContent: 'flex-end',
  },
  surahModalContainer: {
    height: '82%',
    borderTopLeftRadius: BorderRadius.xl,
    borderTopRightRadius: BorderRadius.xl,
    paddingTop: Spacing.md,
    overflow: 'hidden',
  },
  surahModalHeader: {
    flexDirection: rtlRow,
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: Spacing.lg,
    paddingBottom: Spacing.sm,
    borderBottomWidth: 1,
  },
  surahModalCloseBtn: {
    padding: 6,
    borderRadius: BorderRadius.full,
  },
  surahModalTitle: {
    fontSize: Fonts.sizes.lg,
    fontWeight: '800',
    fontFamily: Fonts.arabic.bold,
    textAlign: rtlText,
    writingDirection: 'rtl',
  },
  surahModalSubtitle: {
    fontSize: Fonts.sizes.xs,
    fontWeight: '700',
    marginTop: 2,
    textAlign: rtlText,
    writingDirection: 'rtl',
  },
  surahSearchBox: {
    flexDirection: rtlRow,
    alignItems: 'center',
    marginHorizontal: Spacing.lg,
    marginVertical: Spacing.md,
    paddingHorizontal: Spacing.md,
    height: 44,
    borderRadius: BorderRadius.lg,
    borderWidth: 1,
    gap: 8,
  },
  surahSearchInput: {
    flex: 1,
    fontSize: Fonts.sizes.sm,
    fontFamily: Fonts.arabic.regular,
    writingDirection: 'rtl',
    textAlign: rtlText,
  },
  surahPickerCard: {
    flexDirection: rtlRow,
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 10,
    paddingHorizontal: 12,
    marginVertical: 4,
    borderRadius: BorderRadius.lg,
    borderWidth: 1,
  },
  surahPickerNumberCircle: {
    width: 36,
    height: 36,
    borderRadius: 18,
    justifyContent: 'center',
    alignItems: 'center',
  },
  surahPickerNumberText: {
    fontSize: Fonts.sizes.sm,
    fontWeight: '800',
  },
  surahPickerNameText: {
    fontSize: Fonts.sizes.md,
    fontFamily: Fonts.arabic.bold,
    fontWeight: '800',
    textAlign: rtlText,
    writingDirection: 'rtl',
  },
  surahPickerMetaText: {
    fontSize: Fonts.sizes.xs,
    fontWeight: '700',
    marginTop: 2,
    textAlign: rtlText,
    writingDirection: 'rtl',
  },
  surahPickerPageBadge: {
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: BorderRadius.sm,
    backgroundColor: '#F3F4F6',
  },
  surahPickerPageText: {
    fontSize: Fonts.sizes.xs,
    fontWeight: '600',
  },
  currentBadge: {
    backgroundColor: '#1B7F5A',
    paddingHorizontal: 6,
    paddingVertical: 1,
    borderRadius: BorderRadius.sm,
  },
  currentBadgeText: {
    color: '#FFF',
    fontSize: 10,
    fontWeight: '700',
  },
});
