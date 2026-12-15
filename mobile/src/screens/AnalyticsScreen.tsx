import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import Svg, { Circle, Line, Polyline, Rect, Text as SvgText } from 'react-native-svg';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { DF_COLORS, DF_FONTS } from '../theme';
import {
  canViewAnalytics,
  LOSS_REASON_LABELS,
  LOSS_REASONS,
  type AnalyticsDashboard,
  type AuthSession,
  type LossReason,
  type ProductItem,
  type ScannerConfig,
  type StockLossRecord,
} from '../types';
import {
  createStockLossApi,
  fetchAnalyticsDashboard,
  fetchStockLosses,
  MobileApiError,
} from '../lib/api';
import { formatPen, formatQty } from '../lib/uuid';
import { findProductByScan, normalizeBarcodeInput } from '../lib/barcode';
import { useBarcodeAutoScan } from '../hooks/useBarcodeAutoScan';

interface AnalyticsScreenProps {
  session: AuthSession;
  products: ProductItem[];
  scannerConfig: ScannerConfig;
  onInventoryMutated: () => void;
  onSessionExpired: () => void;
}

export function AnalyticsScreen({
  session,
  products,
  scannerConfig,
  onInventoryMutated,
  onSessionExpired,
}: AnalyticsScreenProps) {
  const isAdmin = canViewAnalytics(session.user.role);

  const [days, setDays] = useState<number>(14);
  const [dash, setDash] = useState<AnalyticsDashboard | null>(null);
  const [losses, setLosses] = useState<StockLossRecord[]>([]);

  const [lossProductId, setLossProductId] = useState<number | null>(null);
  const [productSearch, setProductSearch] = useState('');
  const [historySearch, setHistorySearch] = useState('');
  const [lossQty, setLossQty] = useState('1');
  const [lossReason, setLossReason] = useState<LossReason>('SIN_JUSTIFICACION');
  const [lossDetail, setLossDetail] = useState('');
  const [lossError, setLossError] = useState<string | null>(null);
  const [lossSuccess, setLossSuccess] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const loadData = useCallback(async () => {
    try {
      const [dashData, lossList] = await Promise.all([
        isAdmin ? fetchAnalyticsDashboard(session, days) : Promise.resolve(null),
        fetchStockLosses(session),
      ]);
      setDash(dashData);
      setLosses(lossList);
    } catch (err) {
      if (err instanceof MobileApiError && err.status === 401) {
        onSessionExpired();
      }
    }
  }, [session, isAdmin, days, onSessionExpired]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const { handleTextChange: handleLossScanChange, resetBurst: resetLossScanBurst } =
    useBarcodeAutoScan({
      mode: scannerConfig.triggerMode,
      onAutoScan: (code) => {
        const match = findProductByScan(products, code, { includeInactive: true });
        if (match) {
          setLossProductId(match.id);
          setProductSearch(match.nombre);
        }
      },
    });

  const selectedLossProduct = useMemo(
    () => products.find((p) => p.id === lossProductId) ?? null,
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

  const handleRegisterLoss = async () => {
    setLossError(null);
    setLossSuccess(null);
    if (!lossProductId) {
      setLossError('Selecciona un producto.');
      return;
    }
    const qty = Number(lossQty.replace(',', '.'));
    if (!Number.isFinite(qty) || qty <= 0) {
      setLossError('Ingresa una cantidad valida mayor a 0.');
      return;
    }

    setSubmitting(true);
    try {
      const loss = await createStockLossApi(session, {
        productId: lossProductId,
        cantidad: qty,
        motivoTipo: lossReason,
        detalle: lossDetail.trim() || null,
      });
      setLossQty('1');
      setLossDetail('');
      setLossSuccess(
        `Perdida registrada: -${loss.cantidad} ${loss.unidadSimbolo} de ${loss.productoNombre} (${formatPen(loss.valorPerdida)}).`,
      );
      await loadData();
      onInventoryMutated();
    } catch (err) {
      if (err instanceof MobileApiError && err.status === 401) {
        onSessionExpired();
        return;
      }
      setLossError(
        err instanceof MobileApiError ? err.message : 'No se pudo registrar la perdida.',
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <ScrollView style={styles.root} contentContainerStyle={styles.content}>
      {/* Encabezado y selector de periodo */}
      <View style={styles.headerCard}>
        <View style={{ flex: 1 }}>
          <Text style={styles.title}>
            {isAdmin ? 'Analitica, KPIs y Control de Perdidas' : 'Registro de Perdidas de Stock'}
          </Text>
          <Text style={styles.subtitle}>
            {isAdmin
              ? 'Seguimiento de ventas, compras aprobadas, mermas/perdidas sin caja y ganancia neta.'
              : 'Registra mermas, consumos internos o faltantes detectados fuera de caja.'}
          </Text>
        </View>

        {isAdmin ? (
          <View style={styles.periodBar}>
            {[7, 14, 30, 90].map((d) => (
              <Pressable
                key={d}
                onPress={() => setDays(d)}
                style={[styles.periodBtn, days === d && styles.periodBtnActive]}
              >
                <Text style={[styles.periodText, days === d && styles.periodTextActive]}>
                  {d} dias
                </Text>
              </Pressable>
            ))}
          </View>
        ) : null}
      </View>

      {/* KPIs y Graficas (solo Administradora) */}
      {isAdmin && dash ? (
        <>
          <View style={styles.kpiRow}>
            <View
              style={[
                styles.kpiCard,
                { backgroundColor: DF_COLORS.accentTintSoft, borderColor: DF_COLORS.accentBorder },
              ]}
            >
              <Text style={[styles.kpiLabel, { color: DF_COLORS.accentInk }]}>Ventas ({days}d)</Text>
              <Text style={styles.kpiValue}>{formatPen(dash.kpis.totalVentas)}</Text>
              <Text style={styles.kpiSub}>
                {dash.kpis.cantidadVentas} boleta(s) · Prom. {formatPen(dash.kpis.ticketPromedio)}
              </Text>
            </View>

            <View
              style={[
                styles.kpiCard,
                { backgroundColor: DF_COLORS.sageTint, borderColor: DF_COLORS.sageBorder },
              ]}
            >
              <Text style={[styles.kpiLabel, { color: DF_COLORS.sageText }]}>Ganancia Neta</Text>
              <Text style={[styles.kpiValue, { color: '#234C37' }]}>
                {formatPen(dash.kpis.gananciaNeta)}
              </Text>
              <Text style={styles.kpiSub}>
                Margen: {dash.kpis.margenPorcentaje}% · Bruta {formatPen(dash.kpis.gananciaBruta)}
              </Text>
            </View>

            <View
              style={[
                styles.kpiCard,
                { backgroundColor: DF_COLORS.ochreTint, borderColor: DF_COLORS.ochreBorder },
              ]}
            >
              <Text style={[styles.kpiLabel, { color: DF_COLORS.ochreText }]}>
                Compras Aprobadas
              </Text>
              <Text style={styles.kpiValue}>{formatPen(dash.kpis.totalCompras)}</Text>
              <Text style={styles.kpiSub}>{dash.kpis.comprasPendientes} pendiente(s)</Text>
            </View>

            <View
              style={[
                styles.kpiCard,
                { backgroundColor: DF_COLORS.dangerTint, borderColor: DF_COLORS.dangerBorder },
              ]}
            >
              <Text style={[styles.kpiLabel, { color: DF_COLORS.dangerInk }]}>
                Perdidas / Mermas
              </Text>
              <Text style={[styles.kpiValue, { color: DF_COLORS.dangerInk }]}>
                {formatPen(dash.kpis.totalPerdidas)}
              </Text>
              <Text style={styles.kpiSub}>{dash.kpis.cantidadPerdidas} registro(s)</Text>
            </View>

            <View style={styles.kpiCard}>
              <Text style={styles.kpiLabel}>Cantidad Ventas</Text>
              <Text style={styles.kpiValue}>{dash.kpis.cantidadVentas}</Text>
              <Text style={styles.kpiSub}>Alertas activas: {dash.kpis.alertasActivas}</Text>
            </View>
          </View>

          {/* Graficas planas mate SVG */}
          <View style={styles.chartsRow}>
            <View style={[styles.chartCard, { flex: 7 }]}>
              <Text style={styles.chartTitle}>Ventas, Compras y Perdidas por Dia (S/)</Text>
              <Text style={styles.chartSub}>
                Comparativa diaria en soles durante los ultimos {days} dias.
              </Text>
              <FlatDailyBarChart data={dash.seriesDiaria} />
              <View style={styles.legendRow}>
                <LegendDot color={DF_COLORS.accent} label="Ventas (S/)" />
                <LegendDot color="#C78A3B" label="Compras (S/)" />
                <LegendDot color={DF_COLORS.danger} label="Perdidas (S/)" />
              </View>
            </View>

            <View style={[styles.chartCard, { flex: 5 }]}>
              <Text style={styles.chartTitle}>Ganancia Neta y Cantidad de Ventas</Text>
              <Text style={styles.chartSub}>Evolucion de utilidad neta diaria y tickets.</Text>
              <FlatProfitLineChart data={dash.seriesDiaria} />
              <View style={styles.legendRow}>
                <LegendDot color={DF_COLORS.sage} label="Ganancia (S/)" />
                <LegendDot color={DF_COLORS.accent} label="Nro. Ventas" />
              </View>
            </View>
          </View>

          {/* Metodos de Pago y Top Productos */}
          <View style={styles.chartsRow}>
            <View style={[styles.chartCard, { flex: 1 }]}>
              <Text style={styles.chartTitle}>Cobros por Metodo de Pago</Text>
              <View style={{ marginTop: 8, gap: 6 }}>
                {dash.ventasPorMetodo.length === 0 ? (
                  <Text style={styles.chartSub}>Sin ventas en el periodo.</Text>
                ) : (
                  dash.ventasPorMetodo.map((m) => (
                    <View key={m.metodo} style={styles.summaryRow}>
                      <View>
                        <Text style={styles.summaryName}>{m.label}</Text>
                        <Text style={styles.summaryMeta}>{m.cantidad} ticket(s)</Text>
                      </View>
                      <Text style={styles.summaryAmount}>{formatPen(m.monto)}</Text>
                    </View>
                  ))
                )}
              </View>
            </View>

            <View style={[styles.chartCard, { flex: 1 }]}>
              <Text style={styles.chartTitle}>Productos Mas Vendidos ({days}d)</Text>
              <View style={{ marginTop: 8, gap: 6 }}>
                {filteredTopProducts.length === 0 ? (
                  <Text style={styles.chartSub}>Sin productos que coincidan en el periodo.</Text>
                ) : (
                  filteredTopProducts.map((p, idx) => (
                    <View key={p.nombre} style={styles.summaryRow}>
                      <View style={styles.rankLeft}>
                        <View
                          style={[
                            styles.rankBadge,
                            { backgroundColor: idx === 0 ? DF_COLORS.accent : '#9C8F7E' },
                          ]}
                        >
                          <Text style={styles.rankBadgeText}>{idx + 1}</Text>
                        </View>
                        <View style={{ flex: 1 }}>
                          <Text style={styles.summaryName} numberOfLines={1}>
                            {p.nombre}
                          </Text>
                          <Text style={styles.summaryMeta}>Cantidad: {p.cantidad}</Text>
                        </View>
                      </View>
                      <Text style={styles.summaryAmount}>{formatPen(p.monto)}</Text>
                    </View>
                  ))
                )}
              </View>
            </View>
          </View>
        </>
      ) : null}

      {/* Registro e Historial de Perdidas (visible para TODOS los usuarios con buscador lupa) */}
      <View style={styles.chartsRow}>
        <View style={[styles.chartCard, { flex: 5, gap: 10 }]}>
          <View style={styles.lossTitleRow}>
            <MaterialCommunityIcons name="alert-octagon-outline" size={20} color={DF_COLORS.danger} />
            <Text style={styles.chartTitle}>Registrar Perdida de Stock</Text>
          </View>
          <Text style={styles.chartSub}>
            Descuenta del stock los productos que faltaron sin pasar por caja (consumo interno,
            robo, producto vencido o perdida sin justificacion).
          </Text>

          {lossError ? (
            <View style={styles.errBox}>
              <Text style={styles.errText}>{lossError}</Text>
            </View>
          ) : null}

          {lossSuccess ? (
            <View style={styles.okBox}>
              <Text style={styles.okText}>{lossSuccess}</Text>
            </View>
          ) : null}

          {/* Buscador con lupa de producto afectado */}
          <View>
            <Text style={styles.label}>BUSCAR PRODUCTO AFECTADO (ESCANEAR O ESCRIBIR)</Text>
            <View style={styles.searchWrap}>
              <MaterialCommunityIcons name="barcode-scan" size={18} color={DF_COLORS.accent} />
              <TextInput
                value={productSearch}
                onChangeText={(txt) => {
                  const clean = normalizeBarcodeInput(txt);
                  setProductSearch(clean);
                  handleLossScanChange(clean);
                }}
                onSubmitEditing={() => {
                  resetLossScanBurst();
                  const clean = normalizeBarcodeInput(productSearch);
                  const match = findProductByScan(products, clean, { includeInactive: true });
                  if (match) {
                    setLossProductId(match.id);
                    setProductSearch(match.nombre);
                  }
                }}
                blurOnSubmit={false}
                returnKeyType="search"
                placeholder="Escanea codigo de barras o busca nombre / p00001..."
                placeholderTextColor={DF_COLORS.inkMuted}
                style={styles.searchInput}
              />
              {productSearch ? (
                <Pressable
                  onPress={() => {
                    resetLossScanBurst();
                    setProductSearch('');
                  }}
                >
                  <MaterialCommunityIcons name="close" size={16} color={DF_COLORS.inkMuted} />
                </Pressable>
              ) : null}
            </View>

            {selectedLossProduct ? (
              <View style={styles.selectedPill}>
                <Text style={styles.selectedPillText} numberOfLines={1}>
                  Seleccionado: {selectedLossProduct.codigoInterno} · {selectedLossProduct.nombre}{' '}
                  (Stock:{' '}
                  {formatQty(selectedLossProduct.stockActual, selectedLossProduct.permiteDecimal)}{' '}
                  {selectedLossProduct.unidadStockSimbolo})
                </Text>
                <Pressable onPress={() => setLossProductId(null)}>
                  <Text style={styles.changeLink}>Cambiar</Text>
                </Pressable>
              </View>
            ) : null}

            <View style={styles.pickerBox}>
              {matchingProducts.length === 0 ? (
                <Text style={styles.emptySmall}>
                  No hay productos que coincidan con "{productSearch}".
                </Text>
              ) : (
                matchingProducts.map((p) => {
                  const selected = p.id === lossProductId;
                  return (
                    <Pressable
                      key={p.id}
                      onPress={() => {
                        setLossProductId(p.id);
                        setProductSearch(p.nombre);
                      }}
                      style={[styles.pickerRow, selected && styles.pickerRowActive]}
                    >
                      <Text
                        style={[styles.pickerRowText, selected && { color: DF_COLORS.white }]}
                        numberOfLines={1}
                      >
                        {p.codigoInterno} · {p.nombre} ({p.detalleComercial})
                      </Text>
                      <Text
                        style={[styles.pickerRowQty, selected && { color: DF_COLORS.white }]}
                      >
                        {formatQty(p.stockActual, p.permiteDecimal)} {p.unidadStockSimbolo}
                      </Text>
                    </Pressable>
                  );
                })
              )}
            </View>
          </View>

          <View style={styles.row2}>
            <View style={{ flex: 1 }}>
              <Text style={styles.label}>CANTIDAD PERDIDA</Text>
              <TextInput
                value={lossQty}
                onChangeText={setLossQty}
                keyboardType="decimal-pad"
                style={styles.input}
              />
            </View>
            <View style={{ flex: 1.4 }}>
              <Text style={styles.label}>OBSERVACION / DETALLE</Text>
              <TextInput
                value={lossDetail}
                onChangeText={setLossDetail}
                placeholder="Ej. Envase roto o conteo nocturno"
                placeholderTextColor={DF_COLORS.inkMuted}
                style={styles.input}
              />
            </View>
          </View>

          <View>
            <Text style={styles.label}>MOTIVO DE PERDIDA</Text>
            <View style={styles.reasonWrap}>
              {LOSS_REASONS.map((reason) => {
                const active = lossReason === reason;
                return (
                  <Pressable
                    key={reason}
                    onPress={() => setLossReason(reason)}
                    style={[styles.reasonChip, active && styles.reasonChipActive]}
                  >
                    <Text style={[styles.reasonText, active && styles.reasonTextActive]}>
                      {LOSS_REASON_LABELS[reason]}
                    </Text>
                  </Pressable>
                );
              })}
            </View>
          </View>

          <Pressable
            disabled={submitting}
            onPress={() => void handleRegisterLoss()}
            style={[styles.dangerBtn, submitting && { opacity: 0.5 }]}
          >
            <MaterialCommunityIcons name="plus-circle-outline" size={18} color={DF_COLORS.white} />
            <Text style={styles.dangerBtnText}>
              {submitting ? 'Registrando...' : 'Descontar y Registrar Perdida'}
            </Text>
          </Pressable>
        </View>

        {/* Historial de Perdidas con buscador lupa */}
        <View style={[styles.chartCard, { flex: 7 }]}>
          <View style={styles.historyTop}>
            <Text style={styles.chartTitle}>
              Historial de Perdidas Registradas ({filteredLosses.length})
            </Text>
            <View style={styles.historySearchWrap}>
              <MaterialCommunityIcons name="magnify" size={16} color={DF_COLORS.accent} />
              <TextInput
                value={historySearch}
                onChangeText={(txt) => setHistorySearch(normalizeBarcodeInput(txt))}
                returnKeyType="search"
                placeholder="Buscar producto, motivo o usuario..."
                placeholderTextColor={DF_COLORS.inkMuted}
                style={styles.historySearchInput}
              />
              {historySearch ? (
                <Pressable onPress={() => setHistorySearch('')}>
                  <MaterialCommunityIcons name="close" size={15} color={DF_COLORS.inkMuted} />
                </Pressable>
              ) : null}
            </View>
          </View>

          <View style={styles.tableHead}>
            <Text style={[styles.th, { width: 105 }]}>Fecha</Text>
            <Text style={[styles.th, { flex: 1.6 }]}>Producto</Text>
            <Text style={[styles.th, { flex: 1.3 }]}>Motivo</Text>
            <Text style={[styles.th, { width: 88 }]}>Cantidad</Text>
            <Text style={[styles.th, { width: 88, textAlign: 'right' }]}>Perdida</Text>
          </View>

          {filteredLosses.length === 0 ? (
            <View style={styles.emptyBox}>
              <Text style={styles.emptySmall}>
                {historySearch
                  ? 'No se encontraron perdidas con esa busqueda.'
                  : 'No hay perdidas registradas.'}
              </Text>
            </View>
          ) : (
            filteredLosses.map((l) => (
              <View key={l.id} style={styles.tr}>
                <Text style={[styles.tdMuted, { width: 105 }]}>
                  {new Date(l.createdAt).toLocaleString('es-PE', {
                    dateStyle: 'short',
                    timeStyle: 'short',
                  })}
                </Text>
                <View style={{ flex: 1.6, paddingRight: 6 }}>
                  <Text style={styles.tdBold}>{l.productoNombre}</Text>
                  <Text style={styles.tdTiny}>
                    {l.productoCodigo} · por {l.registradoPor.nombreCompleto}
                  </Text>
                </View>
                <View style={{ flex: 1.3, paddingRight: 6 }}>
                  <View style={styles.lossBadge}>
                    <Text style={styles.lossBadgeText}>{l.motivoLabel}</Text>
                  </View>
                  {l.detalle ? <Text style={styles.tdTiny}>{l.detalle}</Text> : null}
                </View>
                <Text style={[styles.tdBold, { width: 88 }]}>
                  -{formatQty(l.cantidad, true)} {l.unidadSimbolo}
                </Text>
                <Text
                  style={[
                    styles.tdBold,
                    { width: 88, textAlign: 'right', color: DF_COLORS.danger },
                  ]}
                >
                  -{formatPen(l.valorPerdida)}
                </Text>
              </View>
            ))
          )}
        </View>
      </View>
    </ScrollView>
  );
}

function LegendDot({ color, label }: { color: string; label: string }) {
  return (
    <View style={styles.legendItem}>
      <View style={[styles.legendSwatch, { backgroundColor: color }]} />
      <Text style={styles.legendText}>{label}</Text>
    </View>
  );
}

function FlatDailyBarChart({
  data,
}: {
  data: AnalyticsDashboard['seriesDiaria'];
}) {
  const slice = data.slice(-10);
  const w = 520;
  const h = 190;
  const padL = 40;
  const padB = 26;
  const padT = 12;
  const plotW = w - padL - 10;
  const plotH = h - padT - padB;
  const maxVal = Math.max(
    10,
    ...slice.flatMap((d) => [d.ventas, d.compras, d.perdidas]),
  );
  const groupW = slice.length > 0 ? plotW / slice.length : plotW;
  const barW = Math.max(5, Math.min(12, groupW / 4));

  return (
    <View style={{ marginTop: 10 }}>
      <Svg width="100%" height={h} viewBox={`0 0 ${w} ${h}`}>
        {[0, 0.5, 1].map((ratio, idx) => {
          const y = padT + plotH * (1 - ratio);
          return (
            <React.Fragment key={idx}>
              <Line
                x1={padL}
                y1={y}
                x2={w - 10}
                y2={y}
                stroke="#E9E0D2"
                strokeDasharray="3 3"
                strokeWidth={1}
              />
              <SvgText x={padL - 6} y={y + 4} fontSize={9} fill="#6B625B" textAnchor="end">
                {Math.round(maxVal * ratio)}
              </SvgText>
            </React.Fragment>
          );
        })}

        {slice.map((d, i) => {
          const cx = padL + i * groupW + groupW / 2;
          const hV = (d.ventas / maxVal) * plotH;
          const hC = (d.compras / maxVal) * plotH;
          const hP = (d.perdidas / maxVal) * plotH;
          return (
            <React.Fragment key={d.fecha}>
              <Rect
                x={cx - barW * 1.5 - 1}
                y={padT + plotH - hV}
                width={barW}
                height={Math.max(1, hV)}
                rx={3}
                fill={DF_COLORS.accent}
              />
              <Rect
                x={cx - barW * 0.5}
                y={padT + plotH - hC}
                width={barW}
                height={Math.max(1, hC)}
                rx={3}
                fill="#C78A3B"
              />
              <Rect
                x={cx + barW * 0.5 + 1}
                y={padT + plotH - hP}
                width={barW}
                height={Math.max(1, hP)}
                rx={3}
                fill={DF_COLORS.danger}
              />
              <SvgText x={cx} y={h - 6} fontSize={9} fill="#6B625B" textAnchor="middle">
                {d.label}
              </SvgText>
            </React.Fragment>
          );
        })}
      </Svg>
    </View>
  );
}

function FlatProfitLineChart({
  data,
}: {
  data: AnalyticsDashboard['seriesDiaria'];
}) {
  const slice = data.slice(-10);
  const w = 380;
  const h = 190;
  const padL = 38;
  const padR = 26;
  const padB = 26;
  const padT = 12;
  const plotW = w - padL - padR;
  const plotH = h - padT - padB;
  const maxProfit = Math.max(10, ...slice.map((d) => Math.max(0, d.ganancia)));
  const maxCount = Math.max(5, ...slice.map((d) => d.cantidadVentas));
  const stepX = slice.length > 1 ? plotW / (slice.length - 1) : plotW;

  const profitPts = slice
    .map((d, i) => {
      const x = padL + i * stepX;
      const y = padT + plotH - (Math.max(0, d.ganancia) / maxProfit) * plotH;
      return `${x},${y}`;
    })
    .join(' ');

  const countPts = slice
    .map((d, i) => {
      const x = padL + i * stepX;
      const y = padT + plotH - (d.cantidadVentas / maxCount) * plotH;
      return `${x},${y}`;
    })
    .join(' ');

  return (
    <View style={{ marginTop: 10 }}>
      <Svg width="100%" height={h} viewBox={`0 0 ${w} ${h}`}>
        {[0, 0.5, 1].map((ratio, idx) => {
          const y = padT + plotH * (1 - ratio);
          return (
            <React.Fragment key={idx}>
              <Line
                x1={padL}
                y1={y}
                x2={w - padR}
                y2={y}
                stroke="#E9E0D2"
                strokeDasharray="3 3"
                strokeWidth={1}
              />
              <SvgText x={padL - 6} y={y + 4} fontSize={9} fill={DF_COLORS.sage} textAnchor="end">
                {Math.round(maxProfit * ratio)}
              </SvgText>
              <SvgText
                x={w - padR + 5}
                y={y + 4}
                fontSize={9}
                fill={DF_COLORS.inkMuted}
                textAnchor="start"
              >
                {Math.round(maxCount * ratio)}
              </SvgText>
            </React.Fragment>
          );
        })}

        {slice.length > 1 ? (
          <>
            <Polyline
              points={profitPts}
              fill="none"
              stroke={DF_COLORS.sage}
              strokeWidth={2.5}
            />
            <Polyline
              points={countPts}
              fill="none"
              stroke={DF_COLORS.accent}
              strokeWidth={2}
            />
          </>
        ) : null}

        {slice.map((d, i) => {
          const x = padL + i * stepX;
          const yP = padT + plotH - (Math.max(0, d.ganancia) / maxProfit) * plotH;
          const yC = padT + plotH - (d.cantidadVentas / maxCount) * plotH;
          return (
            <React.Fragment key={d.fecha}>
              <Circle cx={x} cy={yP} r={3} fill={DF_COLORS.sage} />
              <Circle cx={x} cy={yC} r={2.5} fill={DF_COLORS.accent} />
              {i % 2 === 0 || slice.length <= 7 ? (
                <SvgText x={x} y={h - 6} fontSize={9} fill="#6B625B" textAnchor="middle">
                  {d.label}
                </SvgText>
              ) : null}
            </React.Fragment>
          );
        })}
      </Svg>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  content: {
    padding: 12,
    gap: 12,
    paddingBottom: 28,
  },
  headerCard: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: DF_COLORS.paper,
    borderRadius: 22,
    borderWidth: 1,
    borderColor: DF_COLORS.border,
    paddingHorizontal: 18,
    paddingVertical: 14,
    gap: 12,
  },
  title: {
    fontSize: 22,
    fontFamily: DF_FONTS.extraBold,
    color: DF_COLORS.ink,
  },
  subtitle: {
    fontSize: 12,
    fontFamily: DF_FONTS.regular,
    color: DF_COLORS.inkMuted,
  },
  periodBar: {
    flexDirection: 'row',
    gap: 4,
    backgroundColor: DF_COLORS.header,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: DF_COLORS.border,
    padding: 4,
  },
  periodBtn: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 10,
  },
  periodBtnActive: {
    backgroundColor: DF_COLORS.accent,
  },
  periodText: {
    fontSize: 12,
    fontFamily: DF_FONTS.extraBold,
    color: DF_COLORS.ink,
  },
  periodTextActive: {
    color: DF_COLORS.white,
  },
  kpiRow: {
    flexDirection: 'row',
    gap: 10,
  },
  kpiCard: {
    flex: 1,
    backgroundColor: DF_COLORS.surface,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: DF_COLORS.border,
    padding: 12,
  },
  kpiLabel: {
    fontSize: 11,
    fontFamily: DF_FONTS.extraBold,
    color: DF_COLORS.inkMuted,
  },
  kpiValue: {
    marginTop: 4,
    fontSize: 20,
    fontFamily: DF_FONTS.extraBold,
    color: DF_COLORS.ink,
  },
  kpiSub: {
    marginTop: 2,
    fontSize: 10,
    fontFamily: DF_FONTS.bold,
    color: DF_COLORS.inkSoft,
  },
  chartsRow: {
    flexDirection: 'row',
    gap: 12,
  },
  chartCard: {
    backgroundColor: DF_COLORS.paper,
    borderRadius: 22,
    borderWidth: 1,
    borderColor: DF_COLORS.border,
    padding: 16,
  },
  chartTitle: {
    fontSize: 16,
    fontFamily: DF_FONTS.extraBold,
    color: DF_COLORS.ink,
  },
  chartSub: {
    fontSize: 11,
    fontFamily: DF_FONTS.regular,
    color: DF_COLORS.inkMuted,
  },
  legendRow: {
    marginTop: 6,
    flexDirection: 'row',
    justifyContent: 'center',
    gap: 16,
  },
  legendItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  legendSwatch: {
    width: 10,
    height: 10,
    borderRadius: 3,
  },
  legendText: {
    fontSize: 11,
    fontFamily: DF_FONTS.bold,
    color: DF_COLORS.inkMuted,
  },
  summaryRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    backgroundColor: DF_COLORS.surface,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: DF_COLORS.border,
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  summaryName: {
    fontSize: 13,
    fontFamily: DF_FONTS.extraBold,
    color: DF_COLORS.ink,
  },
  summaryMeta: {
    fontSize: 11,
    fontFamily: DF_FONTS.regular,
    color: DF_COLORS.inkMuted,
  },
  summaryAmount: {
    fontSize: 14,
    fontFamily: DF_FONTS.extraBold,
    color: DF_COLORS.ink,
  },
  rankLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    flex: 1,
    paddingRight: 8,
  },
  rankBadge: {
    width: 24,
    height: 24,
    borderRadius: 7,
    alignItems: 'center',
    justifyContent: 'center',
  },
  rankBadgeText: {
    fontSize: 11,
    fontFamily: DF_FONTS.extraBold,
    color: DF_COLORS.white,
  },
  lossTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  errBox: {
    backgroundColor: DF_COLORS.dangerTint,
    borderRadius: 10,
    padding: 9,
  },
  errText: {
    fontSize: 12,
    fontFamily: DF_FONTS.bold,
    color: DF_COLORS.danger,
  },
  okBox: {
    backgroundColor: DF_COLORS.sageTint,
    borderRadius: 10,
    padding: 9,
  },
  okText: {
    fontSize: 12,
    fontFamily: DF_FONTS.bold,
    color: DF_COLORS.sageText,
  },
  label: {
    fontSize: 10,
    fontFamily: DF_FONTS.extraBold,
    color: DF_COLORS.inkMuted,
    marginBottom: 4,
  },
  searchWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: DF_COLORS.surface,
    borderRadius: 12,
    borderWidth: 2,
    borderColor: DF_COLORS.borderStrong,
    paddingHorizontal: 10,
    height: 40,
  },
  searchInput: {
    flex: 1,
    fontSize: 13,
    fontFamily: DF_FONTS.bold,
    color: DF_COLORS.ink,
  },
  selectedPill: {
    marginTop: 6,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 8,
    backgroundColor: DF_COLORS.accentTintSoft,
    borderWidth: 1,
    borderColor: DF_COLORS.accentBorder,
    borderRadius: 10,
    paddingHorizontal: 10,
    paddingVertical: 7,
  },
  selectedPillText: {
    flex: 1,
    fontSize: 11,
    fontFamily: DF_FONTS.extraBold,
    color: DF_COLORS.ink,
  },
  changeLink: {
    fontSize: 11,
    fontFamily: DF_FONTS.extraBold,
    color: DF_COLORS.danger,
  },
  pickerBox: {
    marginTop: 6,
    backgroundColor: DF_COLORS.surfaceSoft,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: DF_COLORS.border,
    padding: 6,
    gap: 4,
  },
  pickerRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 8,
    borderRadius: 8,
    paddingHorizontal: 9,
    paddingVertical: 7,
  },
  pickerRowActive: {
    backgroundColor: DF_COLORS.accent,
  },
  pickerRowText: {
    flex: 1,
    fontSize: 11,
    fontFamily: DF_FONTS.bold,
    color: DF_COLORS.ink,
  },
  pickerRowQty: {
    fontSize: 11,
    fontFamily: DF_FONTS.extraBold,
    color: DF_COLORS.inkMuted,
  },
  row2: {
    flexDirection: 'row',
    gap: 8,
  },
  input: {
    backgroundColor: DF_COLORS.paper,
    borderWidth: 1,
    borderColor: DF_COLORS.borderStrong,
    borderRadius: 11,
    paddingHorizontal: 10,
    paddingVertical: 8,
    fontSize: 13,
    fontFamily: DF_FONTS.bold,
    color: DF_COLORS.ink,
  },
  reasonWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
  },
  reasonChip: {
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 9,
    backgroundColor: DF_COLORS.surface,
    borderWidth: 1,
    borderColor: DF_COLORS.border,
  },
  reasonChipActive: {
    backgroundColor: DF_COLORS.danger,
    borderColor: DF_COLORS.danger,
  },
  reasonText: {
    fontSize: 11,
    fontFamily: DF_FONTS.bold,
    color: DF_COLORS.ink,
  },
  reasonTextActive: {
    color: DF_COLORS.white,
  },
  dangerBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: DF_COLORS.danger,
    borderRadius: 14,
    paddingVertical: 12,
  },
  dangerBtnText: {
    fontSize: 13,
    fontFamily: DF_FONTS.extraBold,
    color: DF_COLORS.white,
  },
  historyTop: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
    marginBottom: 8,
  },
  historySearchWrap: {
    width: 260,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: DF_COLORS.surface,
    borderRadius: 11,
    borderWidth: 2,
    borderColor: DF_COLORS.borderStrong,
    paddingHorizontal: 10,
    height: 36,
  },
  historySearchInput: {
    flex: 1,
    fontSize: 12,
    fontFamily: DF_FONTS.bold,
    color: DF_COLORS.ink,
  },
  tableHead: {
    flexDirection: 'row',
    borderBottomWidth: 1,
    borderBottomColor: DF_COLORS.border,
    paddingBottom: 6,
  },
  th: {
    fontSize: 10,
    fontFamily: DF_FONTS.extraBold,
    color: DF_COLORS.inkMuted,
    textTransform: 'uppercase',
  },
  tr: {
    flexDirection: 'row',
    alignItems: 'center',
    borderBottomWidth: 1,
    borderBottomColor: DF_COLORS.borderSoft,
    paddingVertical: 8,
  },
  tdBold: {
    fontSize: 12,
    fontFamily: DF_FONTS.extraBold,
    color: DF_COLORS.ink,
  },
  tdMuted: {
    fontSize: 11,
    fontFamily: DF_FONTS.regular,
    color: DF_COLORS.inkMuted,
  },
  tdTiny: {
    fontSize: 10,
    fontFamily: DF_FONTS.regular,
    color: DF_COLORS.inkSoft,
  },
  lossBadge: {
    alignSelf: 'flex-start',
    backgroundColor: DF_COLORS.dangerTint,
    borderRadius: 7,
    paddingHorizontal: 7,
    paddingVertical: 2,
  },
  lossBadgeText: {
    fontSize: 10,
    fontFamily: DF_FONTS.extraBold,
    color: DF_COLORS.danger,
  },
  emptyBox: {
    padding: 24,
    alignItems: 'center',
  },
  emptySmall: {
    fontSize: 12,
    fontFamily: DF_FONTS.bold,
    color: DF_COLORS.inkSoft,
    textAlign: 'center',
    paddingVertical: 8,
  },
});
