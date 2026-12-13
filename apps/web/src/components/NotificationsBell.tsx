import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { Bell, AlertTriangle, Truck, CheckCircle2, X } from 'lucide-react';
import type { NotificationItemDto } from '../types';

interface NotificationsBellProps {
  notifications: NotificationItemDto[];
  totalCount: number;
}

export function NotificationsBell({ notifications, totalCount }: NotificationsBellProps) {
  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (event: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
        setOpen(false);
      }
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', onPointerDown);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('mousedown', onPointerDown);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [open]);

  return (
    <div ref={containerRef} className="relative">
      <button
        type="button"
        onClick={() => setOpen((prev) => !prev)}
        className="relative flex h-9 w-9 items-center justify-center rounded-xl border transition-colors duration-150 ease-linear hover:bg-[#EFE7DA] cursor-pointer"
        style={{
          backgroundColor: open ? 'var(--df-accent-tint)' : '#FFFDF9',
          borderColor: totalCount > 0 ? '#F3BFB0' : '#E5DAC8',
          color: totalCount > 0 ? 'var(--df-accent)' : '#6B625B',
        }}
        aria-label={`Notificaciones y avisos (${totalCount})`}
        title="Avisos y alertas de stock"
      >
        <Bell className="h-4 w-4" />
        {totalCount > 0 && (
          <span
            className="font-tabular absolute -right-1.5 -top-1.5 flex h-5 min-w-[20px] items-center justify-center rounded-full px-1 text-[10px] font-extrabold text-white"
            style={{ backgroundColor: 'var(--df-accent)' }}
          >
            {totalCount > 99 ? '99+' : totalCount}
          </span>
        )}
      </button>

      {open && (
        <div
          className="absolute right-0 mt-2 z-50 w-[340px] max-w-[92vw] rounded-2xl border p-3"
          style={{ backgroundColor: '#FFFDF9', borderColor: '#DDD2C0' }}
        >
          <div
            className="flex items-center justify-between border-b pb-2"
            style={{ borderColor: '#EDE5D8' }}
          >
            <div>
              <h3 className="font-display text-base font-extrabold text-[#362D29]">
                Avisos del Sistema ({totalCount})
              </h3>
              <p className="text-[11px] font-semibold text-[#7A7066]">
                Stock critico, recepciones y alertas en vivo
              </p>
            </div>
            <button
              type="button"
              onClick={() => setOpen(false)}
              className="rounded-lg p-1 text-[#6B625B] hover:bg-[#F1EDE4] cursor-pointer"
              aria-label="Cerrar avisos"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          <div className="mt-2.5 max-h-80 space-y-2 overflow-y-auto pr-0.5">
            {notifications.length === 0 ? (
              <div
                className="flex items-center gap-2 rounded-xl px-3 py-4 text-xs font-semibold"
                style={{ backgroundColor: 'var(--df-sage-tint)', color: '#285C43' }}
              >
                <CheckCircle2 className="h-4 w-4 shrink-0" />
                <span>Todo en orden. No hay productos agotandose ni avisos pendientes.</span>
              </div>
            ) : (
              notifications.map((item) => {
                const isHigh = item.severidad === 'alta';
                const isPurchase = item.tipo === 'COMPRA_PENDIENTE';

                return (
                  <Link
                    key={item.id}
                    to={item.linkTo}
                    onClick={() => setOpen(false)}
                    className="block rounded-xl border p-2.5 transition-colors duration-150 ease-linear hover:border-[#FF714E]"
                    style={{
                      backgroundColor: isHigh
                        ? 'var(--df-danger-tint)'
                        : isPurchase
                          ? 'var(--df-ochre-tint)'
                          : '#FFF3EE',
                      borderColor: isHigh ? '#E8C2BC' : '#E9D6C4',
                    }}
                  >
                    <div className="flex items-start gap-2">
                      {isPurchase ? (
                        <Truck className="mt-0.5 h-4 w-4 shrink-0 text-[#8A5F20]" />
                      ) : (
                        <AlertTriangle
                          className="mt-0.5 h-4 w-4 shrink-0"
                          style={{ color: isHigh ? 'var(--df-danger)' : 'var(--df-accent)' }}
                        />
                      )}
                      <div className="min-w-0 flex-1">
                        <div className="text-[11px] font-extrabold uppercase tracking-wide text-[#362D29]">
                          {item.titulo}
                        </div>
                        <p className="mt-0.5 text-xs font-semibold leading-snug text-[#362D29]">
                          {item.mensaje}
                        </p>
                      </div>
                    </div>
                  </Link>
                );
              })
            )}
          </div>
        </div>
      )}
    </div>
  );
}
