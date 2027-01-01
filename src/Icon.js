import React from 'react';
import Svg, { Path } from 'react-native-svg';
import icons from './icon-paths.json';

// The same bundled Ionicons outlines, without fetching/decoding the full font.
// Attribution: assets/Icons-LICENSE.txt. Regenerate with scripts/generate-icons.py.
export default function Icon({ name, size = 24, color = '#000', style }) {
  const outline = icons.paths[name];
  if (!outline) return null;
  return <Svg width={size} height={size} viewBox={icons.viewBox} style={style} accessible={false} focusable={false}>
    <Path d={outline} transform="scale(1,-1)" fill={color} />
  </Svg>;
}
