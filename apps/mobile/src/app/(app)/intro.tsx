import * as React from 'react';

import { MainLandmark } from '@/components/main-landmark';
import { IntroScreen } from '@/features/onboarding';

export default function Intro() {
  return (
    <MainLandmark>
      <IntroScreen />
    </MainLandmark>
  );
}
