import * as React from 'react';

/** The page's main landmark on web (main-landmark.web.tsx); nothing on phones. */
export function MainLandmark({ children }: { children: React.ReactNode }) {
  return <>{children}</>;
}
