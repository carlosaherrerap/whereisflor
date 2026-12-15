import React, { useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  LineChart,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
} from 'recharts';
import {
  Barcode,
  TrendingUp,
  ShoppingBag,
  Truck,
  AlertOctagon,
  ReceiptText,
  PlusCircle,
  Search,
  X,
} from 'lucide-react';
import {
  canViewAnalytics,
  formatPen,
  formatQty,
  LOSS_REASON_LABELS,
  LOSS_REASONS,
  type LossReason,
} from '@donde-flor/shared';
import { apiRequest, ApiError } from '../lib/api';
import { useAuth } from '../lib/auth-context';
import {
  findProductByScan,
  normalizeBarcodeInput,
  useBarcodeAutoScan,
  useScannerConfig,
} from '../lib/scanner-config';
import type { AnalyticsDashboardDto, ProductDto, StockLossDto } from '../types';

export function AnalyticsPage() {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const [scannerConfig] = useScannerConfig();
  const isAdmin = canViewAnalytics(user?.role ?? '');

  const [days, setDays] = useState<number>(14);
  const [lossProductId, setLossProductId] = useState<string>('');
  const [productSearch, setProductSearch] = useState('');
  const [historySearch, setHistorySearch] = useState('');
  const [lossQty, setLossQty] = useState('1');
  const [lossReason, setLossReason] = useState<LossReason>('SIN_JUSTIFICACION');
  const [lossDetail, setLossDetail] = useState('');
  const [lossError, setLossError] = useState<string | null>(null);
  const [lossSuccess, setLossSuccess] = useState<string | null>(null);

  const dashboardQuery = useQuery({
    queryKey: ['analytics-dashboard', days],
    queryFn: () => apiRequest<AnalyticsDashboardDto>(`/api/analytics/dashboard?days=${days}`),
    enabled: isAdmin,
    refetchInterval: 30000,
  });

  const lossesQuery = useQuery({
    queryKey: ['stock-losses'],
    queryFn: () => apiRequest<{ losses: StockLossDto[] }>('/api/losses'),
    refetchInterval: 20000,
  });

  const productsQuery = useQuery({
    queryKey: ['products', 'losses'],
    queryFn: () => apiRequest<{ products: ProductDto[] }>('/api/products'),
  });

  const { handleTextChange: handleLossScanChange, resetBurst: resetLossScanBurst } =
    useBarcodeAutoScan({
      mode: scannerConfig.triggerMode,
      onAutoScan: (code) => {
        const list = productsQuery.data?.products ?? [];
        const match = findProductByScan(list, code, { includeInactive: true });
        if (match) {
          setLossProductId(String(match.id));
          setProductSearch(match.nombre);
        }
      },
    });

  const createLossMutation = useMutation({
    mutationFn: () =>
      apiRequest<{ loss: StockLossDto }>('/api/losses', {
        method: 'POST',
        body: JSON.stringify({
          productId: Number(lossProductId),
          cantidad: Number(lossQty),
          motivoTipo: lossReason,
          detalle: lossDetail.trim() || null,
        }),
      }),
    onSuccess: (res) => {
      setLossQty('1');
      setLossDetail('');
      setLossError(null);
      setLossSuccess(
        `Perdida registrada: -${res.loss.cantidad} ${res.loss.unidadSimbolo} de ${res.loss.productoNombre} (${formatPen(res.loss.valorPerdida)}).`,
      );
      window.setTimeout(() => setLossSuccess(null), 5000);
      void queryClient.invalidateQueries({ queryKey: ['stock-losses'] });
      void queryClient.invalidateQueries({ queryKey: ['analytics-dashboard'] });
      void queryClient.invalidateQueries({ queryKey: ['products'] });
      void queryClient.invalidateQueries({ queryKey: ['catalog-products'] });
      void queryClient.invalidateQueries({ queryKey: ['notifications-live'] });
    },
    onError: (err) => {
      setLossError(err instanceof ApiError ? err.message : 'No se pudo registrar la perdida.');
    },
  });

  const handleRegisterLoss = (e: React.FormEvent) => {
    e.preventDefault();
    setLossError(null);
    if (!lossProductId) {
      setLossError('Selecciona un producto.');
      return;
    }
    const qty = Number(lossQty);
    if (!Number.isFinite(qty) || qty <= 0) {
      setLossError('Ingresa una cantidad valida mayor a 0.');
      return;
    }
    createLossMutation.mutate();
  };

  const dash = dashboardQuery.data;
  const losses = lossesQuery.data?.losses ?? [];
  const products = productsQuery.data?.products ?? [];

  const selectedLossProduct = useMemo(
    () => products.find((p) => String(p.id) === lossProductId) ?? null,
    [products, lossProductId],
  );

  const matchingProducts = useMemo(() => {
    const term = productSearch.trim().toLowerCase();
    if (!term) return products.slice(0, 8);
    return products
      .filter(
        (p) =>
          p.nombre.toLowerCase().includes(term) ||
          p.codigoInterno.toLowerCase().includes(term) ||
          (p.codigoBarras?.toLowerCase().includes(term) ?? false) ||
          p.detalleComercial.toLowerCase().includes(term),
      )
      .slice(0, 10);
  }, [products, productSearch]);

  const filteredLosses = useMemo(() => {
    const term = historySearch.trim().toLowerCase();
    if (!term) return losses;
    return losses.filter(
      (l) =>
        l.productoNombre.toLowerCase().includes(term) ||
        l.productoCodigo.toLowerCase().includes(term) ||
        l.motivoLabel.toLowerCase().includes(term) ||
        (l.detalle?.toLowerCase().includes(term) ?? false) ||
        l.registradoPor.nombreCompleto.toLowerCase().includes(term),
    );
  }, [losses, historySearch]);

  const filteredTopProducts = useMemo(() => {
    const list = dash?.topProductos ?? [];
    const term = historySearch.trim().toLowerCase();
    if (!term) return list;
    return list.filter((p) => p.nombre.toLowerCase().includes(term));
  }, [dash?.topProductos, historySearch]);

  return (
    <div className="space-y-4">
      {/* Encabezado y selector de periodo */}
      <div
        className="flex flex-wrap items-center justify-between gap-3 rounded-3xl border px-5 py-4"
        style={{ backgroundColor: '#FFFDF9', borderColor: '#E5DAC8' }}
      >
        <div>
          <h1 className="font-display text-2xl md:text-3xl font-extrabold text-[#362D29]">
            {isAdmin ? 'Analitica, KPIs y Control de Perdidas' : 'Registro de Perdidas de Stock'}
          </h1>
          <p className="text-xs font-semibold text-[#6B625B]">
            {isAdmin
              ? 'Seguimiento de ventas, compras aprobadas, mermas/perdidas sin caja y ganancia neta.'
              : 'Registra mermas, consumos internos o faltantes detectados fuera de caja.'}
          </p>
        </div>

        {isAdmin && (
          <div className="flex items-center gap-1.5 rounded-2xl border p-1" style={{ backgroundColor: '#F5EFE6', borderColor: '#E2D7C5' }}>
            {[7, 14, 30, 90].map((d) => (
              <button
                key={d}
                type="button"
                onClick={() => setDays(d)}
                className="rounded-xl px-3 py-1.5 text-xs font-extrabold cursor-pointer"
                style={{
                  backgroundColor: days === d ? 'var(--df-accent)' : 'transparent',
                  color: days === d ? '#FFFFFF' : 'var(--df-ink)',
                }}
              >
                {d} dias
              </button>
            ))}
          </div>
        )}
      </div>

      {/* KPIs y Graficas (solo Administradora) */}
      {isAdmin && dash && (
        <>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-5 font-tabular">
            <div
              className="rounded-2xl border p-4"
              style={{ backgroundColor: '#FFF3EE', borderColor: '#F5C4B5' }}
            >
              <div className="flex items-center justify-between text-xs font-bold text-[#8E4C3B]">
                <span>Ventas ({days}d)</span>
                <ShoppingBag className="h-4 w-4 text-[#FF714E]" />
              </div>
              <div className="font-display mt-1 text-2xl font-extrabold text-[#362D29]">
                {formatPen(dash.kpis.totalVentas)}
              </div>
              <div className="mt-0.5 text-[11px] font-semibold text-[#7A6B63]">
                {dash.kpis.cantidadVentas} boleta(s) · Prom. {formatPen(dash.kpis.ticketPromedio)}
              </div>
            </div>

            <div
              className="rounded-2xl border p-4"
              style={{ backgroundColor: '#E5EFEA', borderColor: '#C5DBC9' }}
            >
              <div className="flex items-center justify-between text-xs font-bold text-[#2F684C]">
                <span>Ganancia Neta</span>
                <TrendingUp className="h-4 w-4 text-[#4B7A62]" />
              </div>
              <div className="font-display mt-1 text-2xl font-extrabold text-[#234C37]">
                {formatPen(dash.kpis.gananciaNeta)}
              </div>
              <div className="mt-0.5 text-[11px] font-semibold text-[#3B6B52]">
                Margen neto: {dash.kpis.margenPorcentaje}% · Bruta {formatPen(dash.kpis.gananciaBruta)}
              </div>
            </div>

            <div
              className="rounded-2xl border p-4"
              style={{ backgroundColor: '#F7EEDB', borderColor: '#E3D1AE' }}
            >
              <div className="flex items-center justify-between text-xs font-bold text-[#8A5F20]">
                <span>Compras Aprobadas</span>
                <Truck className="h-4 w-4 text-[#B88439]" />
              </div>
              <div className="font-display mt-1 text-2xl font-extrabold text-[#362D29]">
                {formatPen(dash.kpis.totalCompras)}
              </div>
              <div className="mt-0.5 text-[11px] font-semibold text-[#7A6B63]">
                {dash.kpis.comprasPendientes} compra(s) pendiente(s)
              </div>
            </div>

            <div
              className="rounded-2xl border p-4"
              style={{ backgroundColor: '#F7E3DF', borderColor: '#E7C1BA' }}
            >
              <div className="flex items-center justify-between text-xs font-bold text-[#8D382E]">
                <span>Perdidas / Mermas</span>
                <AlertOctagon className="h-4 w-4 text-[#B3483B]" />
              </div>
              <div className="font-display mt-1 text-2xl font-extrabold text-[#8D382E]">
                {formatPen(dash.kpis.totalPerdidas)}
              </div>
              <div className="mt-0.5 text-[11px] font-semibold text-[#7A544F]">
                {dash.kpis.cantidadPerdidas} registro(s) fuera de caja
              </div>
            </div>

            <div
              className="rounded-2xl border p-4"
              style={{ backgroundColor: '#FAF4EB', borderColor: '#E5DAC8' }}
            >
              <div className="flex items-center justify-between text-xs font-bold text-[#6B625B]">
                <span>Cantidad Ventas</span>
                <ReceiptText className="h-4 w-4 text-[#6B625B]" />
              </div>
              <div className="font-display mt-1 text-2xl font-extrabold text-[#362D29]">
                {dash.kpis.cantidadVentas}
              </div>
              <div className="mt-0.5 text-[11px] font-semibold text-[#7A7066]">
                Alertas activas: {dash.kpis.alertasActivas}
              </div>
            </div>
          </div>

          {/* Graficas principales */}
          <div className="grid grid-cols-1 gap-4 xl:grid-cols-12">
            <section
              className="rounded-3xl border p-5 xl:col-span-7"
              style={{ backgroundColor: '#FFFDF9', borderColor: '#E5DAC8' }}
            >
              <h2 className="font-display text-lg font-extrabold text-[#362D29]">
                Ventas, Compras y Perdidas por Dia (S/)
              </h2>
              <p className="text-xs font-semibold text-[#6B625B]">
                Comparativa diaria en soles durante los ultimos {days} dias.
              </p>
              <div className="mt-4 h-72 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={dash.seriesDiaria}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#E9E0D2" />
                    <XAxis dataKey="label" tick={{ fill: '#6B625B', fontSize: 11 }} />
                    <YAxis tick={{ fill: '#6B625B', fontSize: 11 }} />
                    <Tooltip
                      contentStyle={{
                        backgroundColor: '#FFFDF9',
                        borderColor: '#DFD4C2',
                        borderRadius: '12px',
                        fontSize: '12px',
                      }}
                    />
                    <Legend wrapperStyle={{ fontSize: '12px' }} />
                    <Bar dataKey="ventas" name="Ventas (S/)" fill="#FF714E" radius={[6, 6, 0, 0]} />
                    <Bar dataKey="compras" name="Compras (S/)" fill="#C78A3B" radius={[6, 6, 0, 0]} />
                    <Bar dataKey="perdidas" name="Perdidas (S/)" fill="#B3483B" radius={[6, 6, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </section>

            <section
              className="rounded-3xl border p-5 xl:col-span-5"
              style={{ backgroundColor: '#FFFDF9', borderColor: '#E5DAC8' }}
            >
              <h2 className="font-display text-lg font-extrabold text-[#362D29]">
                Ganancia Neta y Cantidad de Ventas
              </h2>
              <p className="text-xs font-semibold text-[#6B625B]">
                Evolucion de utilidad neta diaria y volumen de tickets.
              </p>
              <div className="mt-4 h-72 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <LineChart data={dash.seriesDiaria}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#E9E0D2" />
                    <XAxis dataKey="label" tick={{ fill: '#6B625B', fontSize: 11 }} />
                    <YAxis yAxisId="left" tick={{ fill: '#4B7A62', fontSize: 11 }} />
                    <YAxis yAxisId="right" orientation="right" tick={{ fill: '#6B625B', fontSize: 11 }} />
                    <Tooltip
                      contentStyle={{
                        backgroundColor: '#FFFDF9',
                        borderColor: '#DFD4C2',
                        borderRadius: '12px',
                        fontSize: '12px',
                      }}
                    />
                    <Legend wrapperStyle={{ fontSize: '12px' }} />
                    <Line
                      yAxisId="left"
                      type="monotone"
                      dataKey="ganancia"
                      name="Ganancia (S/)"
                      stroke="#4B7A62"
                      strokeWidth={2.5}
                      dot={{ r: 3 }}
                    />
                    <Line
                      yAxisId="right"
                      type="monotone"
                      dataKey="cantidadVentas"
                      name="Nro. Ventas"
                      stroke="#FF714E"
                      strokeWidth={2}
                      dot={{ r: 3 }}
                    />
                  </LineChart>
                </ResponsiveContainer>
              </div>
            </section>
          </div>

          {/* Desglose por Metodo de Pago y Top Productos */}
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            <section
              className="rounded-3xl border p-5"
              style={{ backgroundColor: '#FFFDF9', borderColor: '#E5DAC8' }}
            >
              <h3 className="font-display text-lg font-extrabold text-[#362D29]">
                Cobros por Metodo de Pago
              </h3>
              <div className="mt-3 space-y-2 font-tabular text-sm">
                {dash.ventasPorMetodo.length === 0 ? (
                  <p className="text-xs text-[#7A7066]">Sin ventas en el periodo.</p>
                ) : (
                  dash.ventasPorMetodo.map((m) => (
                    <div
                      key={m.metodo}
                      className="flex items-center justify-between rounded-xl border px-3.5 py-2.5"
                      style={{ backgroundColor: '#FAF4EB', borderColor: '#E5DAC8' }}
                    >
                      <div>
                        <div className="font-bold text-[#362D29]">{m.label}</div>
                        <div className="text-xs text-[#6B625B]">{m.cantidad} ticket(s)</div>
                      </div>
                      <div className="font-display text-base font-extrabold text-[#362D29]">
                        {formatPen(m.monto)}
                      </div>
                    </div>
                  ))
                )}
              </div>
            </section>

            <section
              className="rounded-3xl border p-5"
              style={{ backgroundColor: '#FFFDF9', borderColor: '#E5DAC8' }}
            >
              <h3 className="font-display text-lg font-extrabold text-[#362D29]">
                Productos Mas Vendidos ({days}d)
              </h3>
              <div className="mt-3 space-y-2 font-tabular text-sm">
                {filteredTopProducts.length === 0 ? (
                  <p className="text-xs text-[#7A7066]">Sin productos que coincidan en el periodo.</p>
                ) : (
                  filteredTopProducts.map((p, idx) => (
                    <div
                      key={p.nombre}
                      className="flex items-center justify-between rounded-xl border px-3.5 py-2.5"
                      style={{ backgroundColor: '#FAF4EB', borderColor: '#E5DAC8' }}
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <span
                          className="flex h-6 w-6 shrink-0 items-center justify-center rounded-lg text-xs font-extrabold text-white"
                          style={{ backgroundColor: idx === 0 ? 'var(--df-accent)' : '#9C8F7E' }}
                        >
                          {idx + 1}
                        </span>
                        <div className="truncate">
                          <div className="font-bold text-[#362D29] truncate">{p.nombre}</div>
                          <div className="text-xs text-[#6B625B]">Cantidad: {p.cantidad}</div>
                        </div>
                      </div>
                      <div className="font-display text-base font-extrabold text-[#362D29]">
                        {formatPen(p.monto)}
                      </div>
                    </div>
                  ))
                )}
              </div>
            </section>
          </div>
        </>
      )}

      {/* Modulo de Registro e Historial de Perdidas de Stock */}
      <div className="grid grid-cols-1 gap-4 xl:grid-cols-12">
        <section
          className="rounded-3xl border p-5 xl:col-span-5"
          style={{ backgroundColor: '#FFFDF9', borderColor: '#E5DAC8' }}
        >
          <div className="flex items-center gap-2">
            <AlertOctagon className="h-5 w-5 text-[#B3483B]" />
            <h2 className="font-display text-xl font-extrabold text-[#362D29]">
              Registrar Perdida de Stock
            </h2>
          </div>
          <p className="mt-1 text-xs font-semibold text-[#6B625B]">
            Descuenta del stock los productos que faltaron sin pasar por caja (consumo interno,
            robo, producto vencido o perdida sin justificacion).
          </p>

          {lossError && (
            <div
              className="mt-3 rounded-xl px-3.5 py-2 text-xs font-bold"
              style={{ backgroundColor: 'var(--df-danger-tint)', color: 'var(--df-danger)' }}
            >
              {lossError}
            </div>
          )}

          {lossSuccess && (
            <div
              className="mt-3 rounded-xl px-3.5 py-2 text-xs font-bold"
              style={{ backgroundColor: 'var(--df-sage-tint)', color: '#285C43' }}
            >
              {lossSuccess}
            </div>
          )}

          <form onSubmit={handleRegisterLoss} className="mt-4 space-y-3">
            <div>
              <label className="mb-1 block text-[11px] font-extrabold uppercase text-[#6B625B]">
                Buscar producto afectado
              </label>
              <div
                className="flex items-center gap-2 rounded-xl border-2 px-3 py-2 focus-within:border-[#FF714E]"
                style={{ backgroundColor: '#FAF4EB', borderColor: '#DFD4C2' }}
              >
                <Barcode className="h-4 w-4 shrink-0 text-[#FF714E]" />
                <input
                  type="text"
                  value={productSearch}
                  onChange={(e) => {
                    const clean = normalizeBarcodeInput(e.target.value);
                    setProductSearch(clean);
                    handleLossScanChange(clean);
                  }}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      resetLossScanBurst();
                      const clean = normalizeBarcodeInput(productSearch);
                      const match = findProductByScan(
                        productsQuery.data?.products ?? [],
                        clean,
                        { includeInactive: true },
                      );
                      if (match) {
                        setLossProductId(String(match.id));
                        setProductSearch(match.nombre);
                      }
                    }
                  }}
                  placeholder="Escanea codigo de barras o busca nombre / p00001..."
                  className="w-full bg-transparent text-sm font-semibold text-[#362D29] placeholder:text-[#8E8479] focus:outline-none"
                />
                {productSearch && (
                  <button
                    type="button"
                    onClick={() => {
                      resetLossScanBurst();
                      setProductSearch('');
                    }}
                    className="rounded-md p-0.5 text-[#7A7066] hover:bg-[#EAE1D3] cursor-pointer"
                    aria-label="Limpiar busqueda de producto"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>

              {selectedLossProduct && (
                <div
                  className="mt-2 flex items-center justify-between gap-2 rounded-xl border px-3 py-2 text-xs font-bold"
                  style={{ backgroundColor: '#FFF3EE', borderColor: '#F5C4B5', color: '#362D29' }}
                >
                  <span className="truncate">
                    Seleccionado: {selectedLossProduct.codigoInterno} · {selectedLossProduct.nombre}{' '}
                    (Stock: {formatQty(selectedLossProduct.stockActual, selectedLossProduct.permiteDecimal)}{' '}
                    {selectedLossProduct.unidadStockSimbolo})
                  </span>
                  <button
                    type="button"
                    onClick={() => setLossProductId('')}
                    className="shrink-0 rounded-md px-1.5 py-0.5 text-[11px] text-[#B3483B] hover:bg-[#F7E3DF] cursor-pointer"
                  >
                    Cambiar
                  </button>
                </div>
              )}

              <div
                className="mt-2 max-h-40 space-y-1 overflow-y-auto rounded-xl border p-1.5"
                style={{ backgroundColor: '#FAF6EF', borderColor: '#E5DAC8' }}
              >
                {matchingProducts.length === 0 ? (
                  <div className="py-3 text-center text-xs font-semibold text-[#7A7066]">
                    No hay productos que coincidan con "{productSearch}".
                  </div>
                ) : (
                  matchingProducts.map((p) => {
                    const selected = String(p.id) === lossProductId;
                    return (
                      <button
                        key={p.id}
                        type="button"
                        onClick={() => {
                          setLossProductId(String(p.id));
                          setProductSearch(p.nombre);
                        }}
                        className="flex w-full items-center justify-between gap-2 rounded-lg px-2.5 py-1.5 text-left text-xs font-semibold transition-colors duration-150 ease-linear cursor-pointer"
                        style={{
                          backgroundColor: selected ? 'var(--df-accent)' : 'transparent',
                          color: selected ? '#FFFFFF' : 'var(--df-ink)',
                        }}
                      >
                        <span className="truncate">
                          <span className="font-extrabold">{p.codigoInterno}</span> · {p.nombre}{' '}
                          <span className={selected ? 'text-white/85' : 'text-[#7A7066]'}>
                            ({p.detalleComercial})
                          </span>
                        </span>
                        <span className="font-tabular shrink-0 font-bold">
                          {formatQty(p.stockActual, p.permiteDecimal)} {p.unidadStockSimbolo}
                        </span>
                      </button>
                    );
                  })
                )}
              </div>
            </div>

            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-[11px] font-extrabold uppercase text-[#6B625B]">
                  Cantidad perdida
                </label>
                <input
                  type="number"
                  step="0.001"
                  min="0.001"
                  value={lossQty}
                  onChange={(e) => setLossQty(e.target.value)}
                  required
                  className="font-tabular w-full rounded-xl border px-3 py-2 text-sm font-bold text-[#362D29] outline-none"
                  style={{ backgroundColor: '#FFFDF9', borderColor: '#DFD4C2' }}
                />
              </div>

              <div>
                <label className="mb-1 block text-[11px] font-extrabold uppercase text-[#6B625B]">
                  Motivo de perdida
                </label>
                <select
                  value={lossReason}
                  onChange={(e) => setLossReason(e.target.value as LossReason)}
                  className="w-full rounded-xl border px-3 py-2 text-sm font-semibold text-[#362D29] outline-none"
                  style={{ backgroundColor: '#FFFDF9', borderColor: '#DFD4C2' }}
                >
                  {LOSS_REASONS.map((reason) => (
                    <option key={reason} value={reason}>
                      {LOSS_REASON_LABELS[reason]}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div>
              <label className="mb-1 block text-[11px] font-extrabold uppercase text-[#6B625B]">
                Observacion / Detalle (opcional)
              </label>
              <input
                type="text"
                value={lossDetail}
                onChange={(e) => setLossDetail(e.target.value)}
                placeholder="Ej. Faltante al conteo nocturno o envase roto"
                className="w-full rounded-xl border px-3 py-2 text-sm font-semibold text-[#362D29] outline-none"
                style={{ backgroundColor: '#FFFDF9', borderColor: '#DFD4C2' }}
              />
            </div>

            <button
              type="submit"
              disabled={createLossMutation.isPending}
              className="font-display flex w-full items-center justify-center gap-2 rounded-2xl px-4 py-3 text-sm font-extrabold text-white cursor-pointer disabled:opacity-50"
              style={{ backgroundColor: 'var(--df-danger)' }}
            >
              <PlusCircle className="h-4 w-4" />
              {createLossMutation.isPending ? 'Registrando...' : 'Descontar y Registrar Perdida'}
            </button>
          </form>
        </section>

        <section
          className="rounded-3xl border p-5 xl:col-span-7"
          style={{ backgroundColor: '#FFFDF9', borderColor: '#E5DAC8' }}
        >
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 className="font-display text-xl font-extrabold text-[#362D29]">
              Historial de Perdidas Registradas ({filteredLosses.length})
            </h2>

            <div
              className="flex w-full sm:w-72 items-center gap-2 rounded-xl border-2 px-3 py-1.5 focus-within:border-[#FF714E]"
              style={{ backgroundColor: '#FAF4EB', borderColor: '#DFD4C2' }}
            >
              <Search className="h-4 w-4 shrink-0 text-[#FF714E]" />
              <input
                type="text"
                value={historySearch}
                onChange={(e) => setHistorySearch(normalizeBarcodeInput(e.target.value))}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    setHistorySearch((prev) => normalizeBarcodeInput(prev));
                  }
                }}
                placeholder="Buscar producto, motivo o usuario..."
                className="w-full bg-transparent text-xs font-semibold text-[#362D29] placeholder:text-[#8E8479] focus:outline-none"
              />
              {historySearch && (
                <button
                  type="button"
                  onClick={() => setHistorySearch('')}
                  className="rounded-md p-0.5 text-[#7A7066] hover:bg-[#EAE1D3] cursor-pointer"
                  aria-label="Limpiar filtro de perdidas"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              )}
            </div>
          </div>
          <div className="mt-3 overflow-x-auto">
            <table className="w-full min-w-[580px] text-left text-xs font-tabular">
              <thead>
                <tr className="border-b border-[#E7E1D3] text-[11px] font-bold uppercase text-[#6B625B]">
                  <th className="px-2.5 py-2">Fecha</th>
                  <th className="px-2.5 py-2">Producto</th>
                  <th className="px-2.5 py-2">Motivo</th>
                  <th className="px-2.5 py-2">Cantidad</th>
                  <th className="px-2.5 py-2 text-right">Perdida (S/)</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#F1EDE4]">
                {filteredLosses.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="py-8 text-center text-sm text-[#7A7066]">
                      {historySearch
                        ? 'No se encontraron perdidas con esa busqueda.'
                        : 'No hay perdidas registradas.'}
                    </td>
                  </tr>
                ) : (
                  filteredLosses.map((l) => (
                    <tr key={l.id}>
                      <td className="px-2.5 py-2.5 text-[#6B625B]">
                        {new Date(l.createdAt).toLocaleString('es-PE', {
                          dateStyle: 'short',
                          timeStyle: 'short',
                        })}
                      </td>
                      <td className="px-2.5 py-2.5">
                        <div className="font-bold text-[#362D29]">{l.productoNombre}</div>
                        <div className="text-[11px] text-[#7A7066]">
                          {l.productoCodigo} · por {l.registradoPor.nombreCompleto}
                        </div>
                      </td>
                      <td className="px-2.5 py-2.5">
                        <span
                          className="rounded-lg px-2 py-0.5 font-bold"
                          style={{ backgroundColor: 'var(--df-danger-tint)', color: 'var(--df-danger)' }}
                        >
                          {l.motivoLabel}
                        </span>
                        {l.detalle && (
                          <div className="mt-0.5 text-[11px] text-[#6B625B]">{l.detalle}</div>
                        )}
                      </td>
                      <td className="px-2.5 py-2.5 font-bold text-[#362D29]">
                        -{formatQty(l.cantidad, true)} {l.unidadSimbolo}
                      </td>
                      <td className="px-2.5 py-2.5 text-right font-extrabold text-[#B3483B]">
                        -{formatPen(l.valorPerdida)}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </section>
      </div>
    </div>
  );
}
