import React from 'react';
import { motion, useScroll, useTransform } from 'motion/react';

interface ParallaxHeaderProps {
  titleLeading: string;
  titleAccent: string;
  subtitle: string;
  rightSlot?: React.ReactNode;
}

/**
 * Cabecera editorial con desplazamiento `scrolldown` parallax lineal y plano,
 * sin desenfoques, degradados ni sombras.
 */
export function ParallaxHeader({
  titleLeading,
  titleAccent,
  subtitle,
  rightSlot,
}: ParallaxHeaderProps) {
  const { scrollY } = useScroll();
  const y = useTransform(scrollY, [0, 220], [0, -18]);
  const opacity = useTransform(scrollY, [0, 240], [1, 0.9]);

  return (
    <motion.section
      style={{ y, opacity, backgroundColor: 'var(--df-surface)' }}
      className="rounded-2xl px-6 py-5 mb-5"
    >
      <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
        <div>
          <h1 className="font-display text-3xl font-bold tracking-tight text-[#362D29]">
            {titleLeading}{' '}
            <span style={{ color: 'var(--df-accent)' }}>{titleAccent}</span>
          </h1>
          <p className="mt-1 text-sm text-[#6B625B]">{subtitle}</p>
        </div>
        {rightSlot ? <div className="flex flex-wrap items-center gap-2.5">{rightSlot}</div> : null}
      </div>
    </motion.section>
  );
}
