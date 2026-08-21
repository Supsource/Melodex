import type { Transition, Variants } from "framer-motion";

import { tokens } from "./design-tokens";

/** Shared transition presets for consistent UI motion. */
export const transitions = {
  default: {
    duration: 0.3,
    ease: [0.22, 1, 0.36, 1],
  } satisfies Transition,
  slow: {
    duration: 0.6,
    ease: [0.65, 0, 0.35, 1],
  } satisfies Transition,
} as const;

/** Base fade-in variant for scroll-driven and entrance animations. */
export const fadeIn: Variants = {
  hidden: { opacity: 0, y: 12 },
  visible: {
    opacity: 1,
    y: 0,
    transition: transitions.default,
  },
};

/** Re-export token colors for motion-driven style values. */
export { tokens };
