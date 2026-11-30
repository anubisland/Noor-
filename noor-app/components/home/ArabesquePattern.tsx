import React from 'react';
import { StyleSheet } from 'react-native';
import Svg, { Polygon, Line, Circle, G } from 'react-native-svg';

// Authentic Islamic 8-pointed star arabesque lattice used behind the home header.
// Pure presentational component with no external state.
export default function ArabesquePattern() {
  const R = 17;
  const r = 8.5;
  const stars: { cx: number; cy: number }[] = [];
  for (let row = 0; row < 3; row++) {
    for (let col = 0; col < 8; col++) {
      stars.push({ cx: col * 55 + 20, cy: row * 55 + 25 });
    }
  }

  return (
    <Svg width="100%" height="100%" viewBox="0 0 420 160" preserveAspectRatio="none" style={StyleSheet.absoluteFill}>
      <G stroke="#E5C158" strokeWidth="0.8" strokeOpacity="0.18">
        {stars.map((s, idx) => (
          <React.Fragment key={`line-${idx}`}>
            <Line x1={s.cx - 27} y1={s.cy} x2={s.cx + 27} y2={s.cy} />
            <Line x1={s.cx} y1={s.cy - 27} x2={s.cx} y2={s.cy + 27} />
            <Line x1={s.cx - 20} y1={s.cy - 20} x2={s.cx + 20} y2={s.cy + 20} />
            <Line x1={s.cx - 20} y1={s.cy + 20} x2={s.cx + 20} y2={s.cy - 20} />
          </React.Fragment>
        ))}
      </G>

      {stars.map((s, idx) => {
        const pts: string[] = [];
        for (let i = 0; i < 16; i++) {
          const rad = (i * Math.PI) / 8;
          const radius = i % 2 === 0 ? R : r;
          const x = (s.cx + radius * Math.cos(rad)).toFixed(1);
          const y = (s.cy + radius * Math.sin(rad)).toFixed(1);
          pts.push(`${x},${y}`);
        }
        return (
          <G key={`star-${idx}`}>
            <Polygon points={pts.join(' ')} fill="#E5C158" fillOpacity="0.08" stroke="#E5C158" strokeWidth="0.9" strokeOpacity="0.28" />
            <Circle cx={s.cx} cy={s.cy} r={2.2} fill="#E5C158" fillOpacity="0.35" />
          </G>
        );
      })}
    </Svg>
  );
}
