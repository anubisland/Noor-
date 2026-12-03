import { useState, useEffect, useCallback, useRef } from 'react';
import { audioService } from '../services/audioService';

// Shared audio control for screens that play single ayahs.
// Provides a play/STOP toggle and stops playback when the screen unmounts,
// fixing the "audio keeps playing and cannot be stopped" issue.
export function useAyahAudio() {
  const [playingId, setPlayingId] = useState<number | null>(null);
  const mounted = useRef(true);

  useEffect(() => {
    mounted.current = true;
    if (audioService.isLoaded()) setPlayingId(audioService.getCurrentId());
    audioService.setStatusCallback((status) => {
      if (!mounted.current) return;
      if (!status.isPlaying || status.didJustFinish) setPlayingId(null);
    });
    return () => {
      mounted.current = false;
      audioService.stop();
      audioService.setStatusCallback(undefined as unknown as (s: { isPlaying: boolean; didJustFinish: boolean }) => void);
    };
  }, []);

  const toggle = useCallback(async (globalAyahId: number) => {
    if (!globalAyahId) return;
    if (playingId === globalAyahId) {
      await audioService.stop();
      if (mounted.current) setPlayingId(null);
    } else {
      await audioService.playAyah(globalAyahId);
      if (mounted.current) {
        setPlayingId(globalAyahId);
      } else {
        // screen unmounted mid-load: stop the orphaned audio
        await audioService.stop();
      }
    }
  }, [playingId]);

  return { playingId, toggle };
}
