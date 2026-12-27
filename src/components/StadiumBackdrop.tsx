import { motion, useScroll, useTransform } from 'framer-motion';

/**
 * Fixed non-scrolling stadium backdrop photo with a subtle -5% scale transition
 * (1.05 -> 1.00) as the user scrolls, replacing the flat black canvas.
 */
export function StadiumBackdrop() {
  const { scrollYProgress } = useScroll();
  const scale = useTransform(scrollYProgress, [0, 1], [1.09, 1.04]);

  return (
    <div
      aria-hidden="true"
      className="fixed inset-0 z-0 pointer-events-none overflow-hidden bg-[#100D1C]"
    >
      <motion.img
        src="/hero/stadium-bg.jpg"
        alt=""
        style={{ scale }}
        className="w-full h-full object-cover object-center will-change-transform blur-[4px] opacity-95 brightness-[0.82] saturate-105 dark:opacity-72 dark:brightness-[0.58] dark:contrast-105 dark:saturate-110"
      />
      {/* Subtle tint only in dark mode; zero white veil in light mode */}
      <div className="hidden dark:block absolute inset-0 bg-[#100D1C]/36" />
      <div className="hidden dark:block absolute inset-0 bg-gradient-to-b from-[#100D1C]/42 via-transparent to-[#100D1C]/62" />
    </div>
  );
}
