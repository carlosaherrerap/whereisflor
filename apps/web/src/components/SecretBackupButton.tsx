import React, { useState } from 'react';
import * as Dialog from '@radix-ui/react-dialog';
import { HardDriveDownload, KeyRound, X, CheckCircle2 } from 'lucide-react';
import { useAuth } from '../lib/auth-context';

/**
 * Boton discreto de respaldo SQL completo para desarrollador.
 * Solo se renderiza para el rol admin en la esquina inferior derecha
 * y exige validacion en servidor contra BACKUP_PIN definido en .env.
 */
export function SecretBackupButton() {
  const { user } = useAuth();
  const [open, setOpen] = useState(false);
  const [pin, setPin] = useState('');
  const [downloading, setDownloading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [doneMsg, setDoneMsg] = useState<string | null>(null);

  if (user?.role !== 'admin') {
    return null;
  }

  const handleDownload = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setDoneMsg(null);
    if (!pin.trim()) {
      setError('Ingresa el PIN de desarrollador.');
      return;
    }

    setDownloading(true);
    try {
      const response = await fetch('/api/admin/backup/sql', {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ pin: pin.trim() }),
      });

      if (!response.ok) {
        const body = (await response.json().catch(() => ({}))) as { message?: string };
        setError(body.message || 'No se pudo generar el respaldo SQL.');
        return;
      }

      const disposition = response.headers.get('Content-Disposition') || '';
      const match = disposition.match(/filename="([^"]+)"/);
      const filename = match?.[1] || `backup_donde_flor_${new Date().toISOString().slice(0, 10)}.sql`;

      const blob = await response.blob();
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement('a');
      anchor.href = url;
      anchor.download = filename;
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
      URL.revokeObjectURL(url);

      setPin('');
      setDoneMsg(`Respaldo descargado: ${filename}`);
    } catch {
      setError('Error de conexion con el servidor local.');
    } finally {
      setDownloading(false);
    }
  };

  return (
    <>
      <button
        type="button"
        onClick={() => {
          setError(null);
          setDoneMsg(null);
          setPin('');
          setOpen(true);
        }}
        className="fixed bottom-3 right-3 z-30 flex h-8 w-8 items-center justify-center rounded-lg border opacity-35 transition-opacity duration-200 ease-linear hover:opacity-100 cursor-pointer no-print"
        style={{
          backgroundColor: '#F5EFE6',
          borderColor: '#E2D7C5',
          color: '#7A7066',
        }}
        aria-label="Herramienta de respaldo SQL"
      >
        <HardDriveDownload className="h-4 w-4" />
      </button>

      <Dialog.Root open={open} onOpenChange={setOpen}>
        <Dialog.Portal>
          <Dialog.Overlay className="fixed inset-0 z-40 bg-[#362D29]/40" />
          <Dialog.Content
            className="fixed left-1/2 top-1/2 z-50 w-[92vw] max-w-sm -translate-x-1/2 -translate-y-1/2 rounded-3xl border p-5 outline-none"
            style={{ backgroundColor: '#FFFDF9', borderColor: '#E2D7C5' }}
          >
            <div className="flex items-center justify-between border-b pb-3" style={{ borderColor: '#EDE5D8' }}>
              <div className="flex items-center gap-2">
                <KeyRound className="h-4 w-4 text-[#FF714E]" />
                <Dialog.Title className="font-display text-lg font-extrabold text-[#362D29]">
                  Respaldo SQL Completo
                </Dialog.Title>
              </div>
              <Dialog.Close asChild>
                <button
                  type="button"
                  className="rounded-lg p-1 text-[#6B625B] hover:bg-[#F1EDE4] cursor-pointer"
                  aria-label="Cerrar"
                >
                  <X className="h-4 w-4" />
                </button>
              </Dialog.Close>
            </div>

            <p className="mt-3 text-xs font-semibold leading-relaxed text-[#6B625B]">
              Descarga toda la base de datos en formato estandar <code>.sql</code> listo para
              restaurar en PostgreSQL local o nube.
            </p>

            {error && (
              <div
                className="mt-3 rounded-xl px-3 py-2 text-xs font-bold"
                style={{ backgroundColor: 'var(--df-danger-tint)', color: 'var(--df-danger)' }}
              >
                {error}
              </div>
            )}

            {doneMsg && (
              <div
                className="mt-3 flex items-center gap-2 rounded-xl px-3 py-2 text-xs font-bold"
                style={{ backgroundColor: 'var(--df-sage-tint)', color: '#285C43' }}
              >
                <CheckCircle2 className="h-4 w-4 shrink-0" />
                <span className="truncate">{doneMsg}</span>
              </div>
            )}

            <form onSubmit={handleDownload} className="mt-4 space-y-3">
              <div>
                <label className="mb-1 block text-[11px] font-extrabold uppercase text-[#6B625B]">
                  PIN de desarrollador
                </label>
                <input
                  type="password"
                  value={pin}
                  onChange={(e) => setPin(e.target.value)}
                  placeholder="Ingresa el BACKUP_PIN"
                  autoFocus
                  required
                  className="w-full rounded-xl border px-3.5 py-2.5 text-sm font-bold text-[#362D29] outline-none focus:border-[#FF714E]"
                  style={{ backgroundColor: '#FAF4EB', borderColor: '#DFD4C2' }}
                />
              </div>

              <button
                type="submit"
                disabled={downloading}
                className="font-display flex w-full items-center justify-center gap-2 rounded-xl px-4 py-3 text-sm font-extrabold text-white disabled:opacity-50 cursor-pointer"
                style={{ backgroundColor: 'var(--df-accent)' }}
              >
                <HardDriveDownload className="h-4 w-4" />
                {downloading ? 'Generando respaldo .sql...' : 'Descargar Backup .sql'}
              </button>
            </form>
          </Dialog.Content>
        </Dialog.Portal>
      </Dialog.Root>
    </>
  );
}
