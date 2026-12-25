"use client";

import { MotionConfig } from "framer-motion";

/** Nothing slides or tilts for people who asked their phone or computer for less motion. For everyone else nothing changes. */
export function MotionProvider({ children }: { children: React.ReactNode }) {
  return <MotionConfig reducedMotion="user">{children}</MotionConfig>;
}
