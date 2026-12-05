import React from 'react';
import Svg, { G, Rect } from 'react-native-svg';

// Two palms raised together in supplication, like the 🤲 emoji. Ionicons only has a single raised hand,
// which reads as "stop", so the duas tiles and headers draw this instead.
// Fingers held together and the thumb held against them, on the outer side, as hands are held in dua.
function Hand() {
  return (
    <G transform="translate(-1.1 0.2) rotate(5 13 21)">
      <Rect x="13" y="11" width="7.4" height="9.4" rx="3.2" />
      <Rect x="13" y="6.4" width="1.8" height="6.6" rx="0.9" />
      <Rect x="14.85" y="5" width="1.8" height="8" rx="0.9" />
      <Rect x="16.7" y="4.6" width="1.8" height="8.4" rx="0.9" />
      <Rect x="18.55" y="5.4" width="1.8" height="7.6" rx="0.9" />
      <Rect x="19.9" y="9" width="1.8" height="8" rx="0.9" transform="rotate(-5 20.8 17)" />
    </G>
  );
}

export default function DuaIcon({ size = 24, color = '#000' }: { size?: number; color?: string }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill={color}>
      <Hand />
      <G transform="translate(24 0) scale(-1 1)">
        <Hand />
      </G>
    </Svg>
  );
}
