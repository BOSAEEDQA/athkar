import React from 'react';
import { ActivityIndicator, View } from 'react-native';
import { useFonts } from 'expo-font';

// Native rendering keeps its font-loading behavior; Metro selects .web.js for
// the installed website, so the web startup does not import expo-font.
export default function Typography({ children }) {
  const [loaded, error] = useFonts({
    Cairo: require('../assets/Cairo-Regular.ttf'),
    CairoBold: require('../assets/Cairo-Bold.ttf'),
  });
  return !loaded && !error ? <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }}><ActivityIndicator color="#801C3B" /></View> : children(error);
}
