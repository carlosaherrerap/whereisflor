import React from 'react';
import { motion } from 'motion/react';
import {
  Apple,
  Carrot,
  Coffee,
  Croissant,
  Leaf,
  Milk,
  Package,
  Scale,
  ShoppingBasket,
  Tag,
} from 'lucide-react';

interface FloatingIconItem {
  id: string;
  Icon: React.ComponentType<{ className?: string; strokeWidth?: number }>;
  x: string;
  y: string;
  sizeClass: string;
  colorClass: string;
  driftX: number;
  driftY: number;
  rotateFrom: number;
  rotateTo: number;
  duration: number;
  delay: number;
}

const MARKET_ICONS: FloatingIconItem[] = [
  {
    id: 'basket-1',
    Icon: ShoppingBasket,
    x: '7%',
    y: '14%',
    sizeClass: 'w-11 h-11',
    colorClass: 'text-[#E3A08D]/55',
    driftX: 16,
    driftY: -20,
    rotateFrom: -8,
    rotateTo: 6,
    duration: 13,
    delay: 0,
  },
  {
    id: 'apple-1',
    Icon: Apple,
    x: '19%',
    y: '72%',
    sizeClass: 'w-10 h-10',
    colorClass: 'text-[#DF9682]/50',
    driftX: -14,
    driftY: -18,
    rotateFrom: 5,
    rotateTo: -9,
    duration: 15,
    delay: 0.6,
  },
  {
    id: 'leaf-1',
    Icon: Leaf,
    x: '27%',
    y: '16%',
    sizeClass: 'w-9 h-9',
    colorClass: 'text-[#84AB94]/50',
    driftX: 14,
    driftY: 16,
    rotateFrom: -12,
    rotateTo: 8,
    duration: 12,
    delay: 1.1,
  },
  {
    id: 'carrot-1',
    Icon: Carrot,
    x: '84%',
    y: '15%',
    sizeClass: 'w-11 h-11',
    colorClass: 'text-[#E59E88]/55',
    driftX: -18,
    driftY: 18,
    rotateFrom: 8,
    rotateTo: -6,
    duration: 14,
    delay: 0.3,
  },
  {
    id: 'milk-1',
    Icon: Milk,
    x: '91%',
    y: '46%',
    sizeClass: 'w-10 h-10',
    colorClass: 'text-[#C8BCA9]/60',
    driftX: -14,
    driftY: -22,
    rotateFrom: -6,
    rotateTo: 7,
    duration: 16,
    delay: 0.9,
  },
  {
    id: 'croissant-1',
    Icon: Croissant,
    x: '78%',
    y: '79%',
    sizeClass: 'w-11 h-11',
    colorClass: 'text-[#D4A76A]/50',
    driftX: 16,
    driftY: -16,
    rotateFrom: 4,
    rotateTo: -10,
    duration: 13.5,
    delay: 0.4,
  },
  {
    id: 'coffee-1',
    Icon: Coffee,
    x: '10%',
    y: '48%',
    sizeClass: 'w-9 h-9',
    colorClass: 'text-[#C5B9A7]/60',
    driftX: 14,
    driftY: 14,
    rotateFrom: -5,
    rotateTo: 9,
    duration: 14.5,
    delay: 1.5,
  },
  {
    id: 'scale-1',
    Icon: Scale,
    x: '46%',
    y: '8%',
    sizeClass: 'w-9 h-9',
    colorClass: 'text-[#8CA998]/45',
    driftX: 18,
    driftY: 10,
    rotateFrom: -4,
    rotateTo: 4,
    duration: 17,
    delay: 0.8,
  },
  {
    id: 'tag-1',
    Icon: Tag,
    x: '56%',
    y: '86%',
    sizeClass: 'w-9 h-9',
    colorClass: 'text-[#E39D89]/50',
    driftX: -15,
    driftY: -12,
    rotateFrom: 6,
    rotateTo: -8,
    duration: 12.5,
    delay: 0.2,
  },
  {
    id: 'package-1',
    Icon: Package,
    x: '68%',
    y: '12%',
    sizeClass: 'w-9 h-9',
    colorClass: 'text-[#C5B9A7]/55',
    driftX: -12,
    driftY: 16,
    rotateFrom: -8,
    rotateTo: 6,
    duration: 15.5,
    delay: 1.2,
  },
  {
    id: 'basket-2',
    Icon: ShoppingBasket,
    x: '36%',
    y: '84%',
    sizeClass: 'w-10 h-10',
    colorClass: 'text-[#89A896]/45',
    driftX: 12,
    driftY: -14,
    rotateFrom: -6,
    rotateTo: 5,
    duration: 14,
    delay: 1.8,
  },
  {
    id: 'leaf-2',
    Icon: Leaf,
    x: '90%',
    y: '74%',
    sizeClass: 'w-8 h-8',
    colorClass: 'text-[#84AB94]/50',
    driftX: -12,
    driftY: -16,
    rotateFrom: 10,
    rotateTo: -7,
    duration: 11.5,
    delay: 0.5,
  },
];

/**
 * Fondo animado vivo y armonioso para el login:
 * degradado pastel suave sin sombras ni brillos, con patron continuo de iconos lineales de minimarket.
 */
export function MatteAnimatedBackdrop() {
  return (
    <div
      aria-hidden="true"
      className="fixed inset-0 overflow-hidden pointer-events-none select-none"
      style={{
        background: 'linear-gradient(135deg, #FAF8F4 0%, #F4ECE1 50%, #FFF0EA 100%)',
      }}
    >
      {/* Formas suaves de fondo con degradado armonioso (sin blur ni sombra) */}
      <motion.div
        className="absolute -top-28 -left-24 w-[32rem] h-[32rem] rounded-full opacity-70"
        style={{
          background: 'linear-gradient(145deg, #FFE4DA 0%, #FAF2E9 100%)',
        }}
        animate={{
          x: [0, 26, 0],
          y: [0, 18, 0],
        }}
        transition={{
          duration: 18,
          repeat: Infinity,
          ease: 'linear',
        }}
      />

      <motion.div
        className="absolute -bottom-32 -right-24 w-[36rem] h-[36rem] rounded-full opacity-75"
        style={{
          background: 'linear-gradient(155deg, #E8EFEA 0%, #F9EFE6 100%)',
        }}
        animate={{
          x: [0, -28, 0],
          y: [0, -20, 0],
        }}
        transition={{
          duration: 21,
          repeat: Infinity,
          ease: 'linear',
        }}
      />

      {/* Patron sutil de iconos lineales de minimarket desplazandose suavemente */}
      {MARKET_ICONS.map((item) => {
        const { Icon } = item;
        return (
          <motion.div
            key={item.id}
            className={`absolute ${item.colorClass}`}
            style={{ left: item.x, top: item.y }}
            initial={{ x: 0, y: 0, rotate: item.rotateFrom }}
            animate={{
              x: [0, item.driftX, 0, -item.driftX * 0.5, 0],
              y: [0, item.driftY, 0, -item.driftY * 0.4, 0],
              rotate: [item.rotateFrom, item.rotateTo, item.rotateFrom],
            }}
            transition={{
              duration: item.duration,
              delay: item.delay,
              repeat: Infinity,
              ease: 'linear',
            }}
          >
            <Icon className={item.sizeClass} strokeWidth={1.65} />
          </motion.div>
        );
      })}
    </div>
  );
}
