import React, { useEffect, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { AlertTriangle, CheckCircle2, Eye, FileDown, Settings2 } from 'lucide-react';
import {
  canManageAlerts,
  formatPen,
  PAYMENT_METHOD_LABELS,
  type PaymentMethod,
} from '@donde-flor/shared';
import { apiRequest } from '../lib/api';
import { downloadTicketPdf } from '../lib/ticket-pdf';
import { useAuth } from '../lib/auth-context';
import type { InventoryAlertDto, SaleDto, StoreConfigDto } from '../types';
import { ParallaxHeader } from '../components/ParallaxHeader';
import { ReceiptDialog } from '../components/ReceiptDialog';
import { MatteFloatingInput } from '../components/MatteFloatingInput';

export function SalesAndAlertsPage() {
  const { user, storeConfig, updateStoreConfigState } = useAuth();
  const queryClient = useQueryClient();

  const canSeeAlerts = user ? canManageAlerts(user.role) : false;
  const isAdmin = user?.role === 'admin';

  const [selectedSale, setSelectedSale] = useState<SaleDto | null>(null);
  const [resolutionNotes, setResolutionNotes] = useState<Record<number, string>>({});

  // Formulario de configuracion tienda (solo Admin)
  const [nombreComercial, setNombreComercial] = useState(storeConfig?.nombreComercial || 'Donde Flor');
  const [ruc, setRuc] = useState(storeConfig?.ruc || '');
  const [direccion, setDireccion] = useState(storeConfig?.direccion || '');
  const [telefono, setTelefono] = useState(storeConfig?.telefono || '');
  const [regimen, setRegimen] = useState(storeConfig?.regimenTributario || '');
  const [configSavedMsg, setConfigSavedMsg] = useState<string | null>(null);

  useEffect(() => {
    if (storeConfig) {
      setNombreComercial(storeConfig.nombreComercial);
      setRuc(storeConfig.ruc || '');
      setDireccion(storeConfig.direccion || '');
      setTelefono(storeConfig.telefono || '');
      setRegimen(storeConfig.regimenTributario || '');
    }
  }, [storeConfig]);

  const salesQuery = useQuery({
    queryKey: ['sales-history'],
    queryFn: () => apiRequest<{ sales: SaleDto[] }>('/api/sales'),
    refetchInterval: 10000,
  });

  const alertsQuery = useQuery({
    queryKey: ['inventory-alerts'],
    queryFn: () => apiRequest<{ alerts: InventoryAlertDto[] }>('/api/alerts?onlyOpen=true'),
    enabled: canSeeAlerts,
    refetchInterval: 10000,
  });

  const resolveAlertMutation = useMutation({
    mutationFn: ({ id, notaResolucion }: { id: number; notaResolucion: string }) =>
      apiRequest(`/api/alerts/${id}/resolve`, {
        method: 'POST',
        body: JSON.stringify({ notaResolucion }),
      }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['inventory-alerts'] });
    },
  });

  const saveStoreConfigMutation = useMutation({
    mutationFn: (payload: {
      nombreComercial: string;
      ruc: string | null;
      direccion: string | null;
      telefono: string | null;
      regimenTributario: string | null;
    }) =>
      apiRequest<{ storeConfig: StoreConfigDto }>('/api/store-config', {
        method: 'PUT',
        body: JSON.stringify(payload),
      }),
    onSuccess: (data) => {
      updateStoreConfigState(data.storeConfig);
      setConfigSavedMsg('Datos de tienda guardados.');
      window.setTimeout(() => setConfigSavedMsg(null), 3000);
    },
  });

  const handleSaveConfig = (e: React.FormEvent) => {
    e.preventDefault();
    saveStoreConfigMutation.mutate({
      nombreComercial,
      ruc: ruc || null,
      direccion: direccion || null,
      telefono: telefono || null,
      regimenTributario: regimen || null,
    });
  };

  const sales = salesQuery.data?.sales ?? [];
  const alerts = alertsQuery.data?.alerts ?? [];

  return (
    <div className="space-y-5">
      <ParallaxHeader
        titleLeading="Boletas y"
        titleAccent="Alertas"
        subtitle={
          canSeeAlerts
            ? 'Historial unificado de ventas PC 1 / PC 2, conciliacion de alertas y datos institucionales.'
            : 'Historial de boletas emitidas en tu turno actual.'
        }
      />

      {/* Bandeja de Alertas (Admin / Jefe de Tienda) */}
      {canSeeAlerts ? (
        <section className="rounded-2xl p-5 space-y-3" style={{ backgroundColor: 'var(--df-surface)' }}>
          <div className="flex items-center justify-between">
            <h2 className="font-display text-xl font-bold text-[#362D29]">
              Alertas Activas de Stock ({alerts.length})
            </h2>
          </div>

          {alerts.length === 0 ? (
            <div
              className="flex items-center gap-2 rounded-xl px-4 py-3 text-sm font-medium"
              style={{ backgroundColor: 'var(--df-sage-tint)', color: 'var(--df-ink)' }}
            >
              <CheckCircle2 className="h-4 w-4" style={{ color: 'var(--df-sage)' }} />
              <span>Sin alertas pendientes de conciliacion.</span>
            </div>
          ) : (
            <div className="space-y-2.5">
              {alerts.map((alert) => (
                <div
                  key={alert.id}
                  className="flex flex-col gap-3 rounded-xl p-4 md:flex-row md:items-center md:justify-between"
                  style={{ backgroundColor: 'var(--df-ochre-tint)' }}
                >
                  <div className="space-y-1">
                    <div className="flex items-center gap-2 text-xs font-bold uppercase text-[#362D29]">
                      <AlertTriangle className="h-4 w-4" style={{ color: 'var(--df-ochre)' }} />
                      <span>{alert.tipo.replace(/_/g, ' ')}</span>
                      <span>· {alert.product.codigoInterno}</span>
                    </div>
                    <p className="text-sm font-medium text-[#362D29]">{alert.mensaje}</p>
                  </div>

                  <div className="flex flex-col gap-2 sm:flex-row sm:items-center md:min-w-[320px]">
                    <input
                      type="text"
                      placeholder="Nota de regularizacion..."
                      value={resolutionNotes[alert.id] ?? ''}
                      onChange={(e) =>
                        setResolutionNotes((prev) => ({ ...prev, [alert.id]: e.target.value }))
                      }
                      className="flex-1 rounded-lg px-3 py-2 text-xs text-[#362D29] outline-none"
                      style={{ backgroundColor: 'var(--df-surface-paper)' }}
                    />
                    <button
                      type="button"
                      onClick={() =>
                        resolveAlertMutation.mutate({
                          id: alert.id,
                          notaResolucion:
                            resolutionNotes[alert.id]?.trim() || 'Revisado en tienda',
                        })
                      }
                      className="rounded-lg px-3.5 py-2 text-xs font-bold text-[#362D29]"
                      style={{ backgroundColor: 'var(--df-accent)' }}
                    >
                      Resolver
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      ) : null}

      {/* Tabla de Boletas Emitidas */}
      <section
        className="overflow-x-auto rounded-2xl p-5"
        style={{ backgroundColor: 'var(--df-surface-paper)' }}
      >
        <h2 className="font-display mb-3 text-xl font-bold text-[#362D29]">
          Ultimas Boletas Internas
        </h2>
        <table className="w-full min-w-[700px] text-left text-sm font-tabular">
          <thead>
            <tr className="border-b border-[#E7E1D3] text-xs font-bold uppercase tracking-wide text-[#6B625B]">
              <th className="px-3 py-2.5">Comprobante</th>
              <th className="px-3 py-2.5">Fecha y Hora</th>
              <th className="px-3 py-2.5">Cajero / Cliente</th>
              <th className="px-3 py-2.5">Pago / Items</th>
              <th className="px-3 py-2.5">Total</th>
              <th className="px-3 py-2.5">Estado</th>
              <th className="px-3 py-2.5 text-right">Boleta</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#F1EDE4]">
            {sales.map((sale) => (
              <tr key={sale.id}>
                <td className="px-3 py-3 font-bold text-[#362D29]">{sale.numeroComprobante}</td>
                <td className="px-3 py-3 text-xs text-[#6B625B]">
                  {new Date(sale.serverCreatedAt).toLocaleString('es-PE', {
                    dateStyle: 'short',
                    timeStyle: 'short',
                  })}
                </td>
                <td className="px-3 py-3">
                  <div className="font-medium text-[#362D29]">{sale.cajero.nombreCompleto}</div>
                  <div className="text-xs text-[#6B625B]">
                    {sale.terminalPrefijo}
                    {sale.clienteNombre ? ` · Cliente: ${sale.clienteNombre}` : ''}
                  </div>
                </td>
                <td className="px-3 py-3 text-xs text-[#6B625B]">
                  <div className="font-bold text-[#362D29]">
                    {PAYMENT_METHOD_LABELS[sale.metodoPago as PaymentMethod] ?? sale.metodoPago}
                  </div>
                  <div>{sale.items.length} linea(s)</div>
                </td>
                <td className="px-3 py-3 font-bold text-[#362D29]">{formatPen(sale.total)}</td>
                <td className="px-3 py-3">
                  <span
                    className="rounded-lg px-2 py-0.5 text-xs font-bold"
                    style={{
                      backgroundColor: sale.tieneAlertaStock
                        ? 'var(--df-ochre-tint)'
                        : 'var(--df-sage-tint)',
                      color: 'var(--df-ink)',
                    }}
                  >
                    {sale.tieneAlertaStock ? 'Con alerta stock' : 'Completada'}
                  </span>
                </td>
                <td className="px-3 py-3 text-right">
                  <div className="inline-flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => downloadTicketPdf(sale, storeConfig)}
                      className="inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs font-bold text-[#362D29] cursor-pointer"
                      style={{ backgroundColor: 'var(--df-accent-tint)' }}
                      title="Descargar ticket PDF 80mm"
                    >
                      <FileDown className="h-3.5 w-3.5 text-[#FF714E]" />
                      PDF
                    </button>
                    <button
                      type="button"
                      onClick={() => setSelectedSale(sale)}
                      className="inline-flex items-center gap-1 rounded-lg px-3 py-1.5 text-xs font-bold text-[#362D29] cursor-pointer"
                      style={{ backgroundColor: 'var(--df-surface)' }}
                    >
                      <Eye className="h-3.5 w-3.5" />
                      Ver
                    </button>
                  </div>
                </td>
              </tr>
            ))}
            {!salesQuery.isLoading && sales.length === 0 ? (
              <tr>
                <td colSpan={7} className="py-8 text-center text-sm text-[#6B625B]">
                  Aun no se han registrado boletas.
                </td>
              </tr>
            ) : null}
          </tbody>
        </table>
      </section>

      {/* Parametros Institucionales (solo Admin, listos para cuando llegue RUC / Regimen / Direccion) */}
      {isAdmin ? (
        <section className="rounded-2xl p-5" style={{ backgroundColor: 'var(--df-surface)' }}>
          <div className="mb-4 flex items-center gap-2">
            <Settings2 className="h-5 w-5" style={{ color: 'var(--df-accent)' }} />
            <h2 className="font-display text-xl font-bold text-[#362D29]">
              Datos de Tienda (Boletas y Futura SUNAT)
            </h2>
          </div>

          <form onSubmit={handleSaveConfig} className="grid grid-cols-1 gap-3 md:grid-cols-3">
            <MatteFloatingInput
              label="Nombre Comercial"
              value={nombreComercial}
              onChange={setNombreComercial}
              required
            />
            <MatteFloatingInput
              label="RUC (cuando este disponible)"
              value={ruc}
              onChange={setRuc}
            />
            <MatteFloatingInput
              label="Regimen Tributario (NRUS, RER, RMT)"
              value={regimen}
              onChange={setRegimen}
            />
            <MatteFloatingInput
              label="Direccion"
              value={direccion}
              onChange={setDireccion}
              containerClassName="md:col-span-2"
            />
            <MatteFloatingInput
              label="Telefono"
              value={telefono}
              onChange={setTelefono}
            />

            <div className="md:col-span-3 flex items-center justify-between pt-1">
              <span className="text-xs font-semibold" style={{ color: 'var(--df-sage)' }}>
                {configSavedMsg || ''}
              </span>
              <button
                type="submit"
                disabled={saveStoreConfigMutation.isPending}
                className="rounded-xl px-5 py-2.5 text-sm font-bold text-[#362D29]"
                style={{ backgroundColor: 'var(--df-accent)' }}
              >
                {saveStoreConfigMutation.isPending ? 'Guardando...' : 'Guardar Datos de Tienda'}
              </button>
            </div>
          </form>
        </section>
      ) : null}

      <ReceiptDialog
        sale={selectedSale}
        storeConfig={storeConfig}
        open={Boolean(selectedSale)}
        onClose={() => setSelectedSale(null)}
      />
    </div>
  );
}
