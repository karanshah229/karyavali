import * as React from 'react';
import { View } from 'react-native';

/** Lets screen-reader users jump past the navigation straight to the page. */
export function MainLandmark({ children }: { children: React.ReactNode }) {
  return (
    <View role="main" style={{ flex: 1, minWidth: 0 }}>
      {children}
    </View>
  );
}
