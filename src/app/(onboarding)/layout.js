'use client';
import { MotionConfig } from 'motion/react';

// The phone-only first-visit screens (/welcome, /onboarding). Animations follow the device's reduced-motion setting.
export default function OnboardingLayout({ children }) {
  return <MotionConfig reducedMotion="user">{children}</MotionConfig>;
}
