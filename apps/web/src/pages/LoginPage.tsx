import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { motion } from 'motion/react';
import { Store, Lock, Clock, Monitor } from 'lucide-react';
import { useAuth } from '../lib/auth-context';
import { ApiError } from '../lib/api';
import { MatteFloatingInput } from '../components/MatteFloatingInput';
import { MatteAnimatedBackdrop } from '../components/MatteAnimatedBackdrop';

export function LoginPage() {
  const { login, terminalPrefijo, setTerminalPrefijo, expiryNotice } = useAuth();
  const navigate = useNavigate();

  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const activeTerminal = terminalPrefijo === 'PC2' ? 'PC2' : 'PC1';
  const isPc2 = activeTerminal === 'PC2';

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      await login(username.trim(), password, activeTerminal);
      navigate('/', { replace: true });
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'No se pudo iniciar sesion.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="relative min-h-screen flex items-center justify-center px-6 py-10 overflow-hidden">
      <MatteAnimatedBackdrop />

      <motion.div
        initial={{ opacity: 0, y: 12 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.35, ease: 'linear' }}
        className="relative z-10 grid w-full max-w-5xl grid-cols-1 gap-6 md:grid-cols-12"
      >
        {/* Bloque Editorial Izquierdo (30% superficie) */}
        <section
          className="flex flex-col justify-between rounded-3xl p-8 md:p-10 md:col-span-5 border"
          style={{
            background: 'linear-gradient(160deg, #F5EFE6 0%, #ECE4D7 100%)',
            borderColor: '#E0D7C8',
          }}
        >
          <div>
            <div
              className="inline-flex h-14 w-14 items-center justify-center rounded-2xl"
              style={{
                background: 'linear-gradient(135deg, #FF714E 0%, #FF8A6B 100%)',
                color: '#FFFFFF',
              }}
            >
              <Store className="h-7 w-7" />
            </div>

            <h1 className="font-display mt-6 text-4xl md:text-[2.65rem] font-extrabold tracking-tight leading-[1.1]">
              Minimarket
              <span className="block mt-1" style={{ color: 'var(--df-accent)' }}>
                Donde Flor
              </span>
            </h1>

            <p className="mt-4 text-base leading-relaxed" style={{ color: 'var(--df-ink-muted)' }}>
              Punto de venta al contado y control de inventario en red local para caja 1 y caja 2.
            </p>
          </div>

          <div
            className="mt-8 rounded-2xl p-5 border"
            style={{
              backgroundColor: 'var(--df-surface-paper)',
              borderColor: '#E6DFD3',
            }}
          >
            <div className="flex items-center gap-2.5 text-sm font-semibold" style={{ color: 'var(--df-accent)' }}>
              <Clock className="h-4 w-4" />
              <span>Control diario de turno</span>
            </div>
            <p className="mt-2 text-sm leading-relaxed" style={{ color: 'var(--df-ink-muted)' }}>
              Por seguridad operativa, toda sesion abierta expira automaticamente al llegar las{' '}
              <strong style={{ color: 'var(--df-ink)' }}>00:00 horas</strong>.
            </p>
          </div>
        </section>

        {/* Formulario de Acceso (60% superficie limpia) */}
        <section
          className="rounded-3xl p-8 md:p-10 md:col-span-7 border"
          style={{
            backgroundColor: 'var(--df-surface-paper)',
            borderColor: '#E5DDD0',
          }}
        >
          <h2 className="font-display text-3xl md:text-4xl font-extrabold tracking-tight">
            Iniciar Turno
          </h2>
          <p className="mt-2 text-base" style={{ color: 'var(--df-ink-muted)' }}>
            Selecciona la caja desde la que atiendes e ingresa tus credenciales.
          </p>

          {expiryNotice && (
            <div
              className="mt-5 rounded-xl px-4 py-3 text-sm font-medium"
              style={{ backgroundColor: 'var(--df-ochre-tint)', color: 'var(--df-ochre)' }}
            >
              {expiryNotice}
            </div>
          )}

          {error && (
            <div
              className="mt-5 rounded-xl px-4 py-3 text-sm font-medium"
              style={{ backgroundColor: 'var(--df-danger-tint)', color: 'var(--df-danger)' }}
            >
              {error}
            </div>
          )}

          <form onSubmit={handleSubmit} className="mt-7 space-y-6">
            <div>
              <span
                className="mb-2.5 flex items-center gap-2 text-sm font-semibold"
                style={{ color: 'var(--df-ink-muted)' }}
              >
                <Monitor className="h-4 w-4" />
                Equipo de Atencion
              </span>

              <div
                className="flex items-center justify-between gap-4 rounded-2xl px-5 py-3.5 border"
                style={{
                  backgroundColor: 'var(--df-surface)',
                  borderColor: 'var(--df-line)',
                }}
              >
                <button
                  type="button"
                  onClick={() => setTerminalPrefijo('PC1')}
                  className="font-display text-lg font-extrabold transition-colors duration-150 ease-linear px-3 py-1 rounded-xl"
                  style={{
                    backgroundColor: !isPc2 ? 'var(--df-accent-tint)' : 'transparent',
                    color: !isPc2 ? 'var(--df-accent)' : 'var(--df-ink-muted)',
                  }}
                >
                  PC1
                </button>

                <button
                  type="button"
                  role="switch"
                  aria-checked={isPc2}
                  aria-label="Alternar entre PC1 y PC2"
                  onClick={() => setTerminalPrefijo(isPc2 ? 'PC1' : 'PC2')}
                  className="relative inline-flex h-9 w-20 shrink-0 cursor-pointer items-center rounded-full p-1 transition-colors duration-200 ease-linear"
                  style={{
                    backgroundColor: isPc2 ? 'var(--df-accent)' : '#CFC6B6',
                  }}
                >
                  <motion.span
                    layout
                    transition={{ duration: 0.18, ease: 'linear' }}
                    className="h-7 w-7 rounded-full"
                    style={{
                      backgroundColor: '#FFFFFF',
                      marginLeft: isPc2 ? 'auto' : '0',
                    }}
                  />
                </button>

                <button
                  type="button"
                  onClick={() => setTerminalPrefijo('PC2')}
                  className="font-display text-lg font-extrabold transition-colors duration-150 ease-linear px-3 py-1 rounded-xl"
                  style={{
                    backgroundColor: isPc2 ? 'var(--df-accent-tint)' : 'transparent',
                    color: isPc2 ? 'var(--df-accent)' : 'var(--df-ink-muted)',
                  }}
                >
                  PC2
                </button>
              </div>
            </div>

            <MatteFloatingInput
              label="Usuario"
              name="username"
              autoComplete="username"
              value={username}
              onChange={setUsername}
              required
            />

            <MatteFloatingInput
              label="Contrasena"
              name="password"
              type="password"
              autoComplete="current-password"
              value={password}
              onChange={setPassword}
              required
            />

            <button
              type="submit"
              disabled={submitting}
              className="flex w-full items-center justify-center gap-2.5 rounded-2xl px-6 py-4 text-base font-bold transition-opacity duration-150 ease-linear disabled:opacity-60 cursor-pointer"
              style={{
                background: 'linear-gradient(135deg, #FF714E 0%, #FF8363 100%)',
                color: '#FFFFFF',
              }}
            >
              <Lock className="h-5 w-5" />
              {submitting ? 'Ingresando al turno...' : 'Entrar a Caja POS'}
            </button>
          </form>
        </section>
      </motion.div>
    </div>
  );
}
