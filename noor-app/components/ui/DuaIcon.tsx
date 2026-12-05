import React from 'react';
import Svg, { G, Rect } from 'react-native-svg';

// Two open palms raised in supplication. Ionicons only has a single raised hand,
// which reads as "stop", so the duas tiles and headers draw this instead.
function Hand() {
  return (
    <G transform="rotate(10 16.5 21)">
      <Rect x="13" y="11" width="7.4" height="9.4" rx="3.2" />
      <Rect x="13.1" y="5.4" width="1.65" height="7.5" rx="0.82" />
      <Rect x="15" y="4.4" width="1.65" height="8.5" rx="0.82" />
      <Rect x="16.9" y="4.9" width="1.65" height="8" rx="0.82" />
      <Rect x="18.75" y="6.4" width="1.6" height="6.5" rx="0.8" />
      <Rect x="11.4" y="10.6" width="1.7" height="5.6" rx="0.85" transform="rotate(-24 12.2 16)" />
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
