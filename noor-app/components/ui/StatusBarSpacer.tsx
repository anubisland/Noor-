import React from 'react';
import { View, StatusBar, Platform } from 'react-native';

/** A plain white strip behind the Android status bar, so a coloured header starts below it
 *  instead of running under the clock and icons (same look as the home screen). */
export default function StatusBarSpacer() {
  return (
    <>
      <StatusBar barStyle="dark-content" backgroundColor="#FFFFFF" />
      {Platform.OS === 'android' && <View style={{ height: StatusBar.currentHeight || 0, backgroundColor: '#FFFFFF' }} />}
    </>
  );
}
