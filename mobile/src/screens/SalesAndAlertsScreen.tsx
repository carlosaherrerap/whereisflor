import React, { useCallback, useEffect, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { DF_COLORS, DF_FONTS } from '../theme';
import {
  canManageAlerts,
  PAYMENT_LABELS,
  type AuthSession,
  type InventoryAlertItem,
  type PaymentMethod,
  type SaleRecord,
  type StoreConfigItem,
} from '../types';
import {
  fetchInventoryAlerts,
  fetchSalesHistory,
  MobileApiError,
  resolveInventoryAlert,
  updateStoreConfigApi,
} from '../lib/api';
import { formatPen } from '../lib/uuid';
import { shareThermalTicketPdf } from '../lib/ticketPdf';
import { ReceiptModal } from '../components/ReceiptModal';

interface SalesAndAlertsScreenProps {
  session: AuthSession;
  storeConfig: StoreConfigItem | null;
  onStoreConfigUpdated: (config: StoreConfigItem) => void;
  onAlertsMutated: () => void;
  onSessionExpired: () => void;
}

export function SalesAndAlertsScreen({
  session,
  storeConfig,
  onStoreConfigUpdated,
  onAlertsMutated,
  onSessionExpired,
}: SalesAndAlertsScreenProps) {
  const canSeeAlerts = canManageAlerts(session.user.role);
  const isAdmin = session.user.role === 'admin';

  const [sales, setSales] = useState<SaleRecord[]>([]);
  const [alerts, setAlerts] = useState<InventoryAlertItem[]>([]);
  const [selectedSale, setSelectedSale] = useState<SaleRecord | null>(null);
  const [resolutionNotes, setResolutionNotes] = useState<Record<number, string>>({});
  const [pdfNotice, setPdfNotice] = useState<string | null>(null);

  // Configuracion tienda (solo Admin)
  const [nombreComercial, setNombreComercial] = useState(
    storeConfig?.nombreComercial || 'Donde Flor',
  );
  const [ruc, setRuc] = useState(storeConfig?.ruc || '');
  const [direccion, setDireccion] = useState(storeConfig?.direccion || '');
  const [telefono, setTelefono] = useState(storeConfig?.telefono || '');
  const [regimen, setRegimen] = useState(storeConfig?.regimenTributario || '');
  const [savingConfig, setSavingConfig] = useState(false);
  const [configMsg, setConfigMsg] = useState<string | null>(null);

  useEffect(() => {
    if (storeConfig) {
      setNombreComercial(storeConfig.nombreComercial);
      setRuc(storeConfig.ruc || '');
      setDireccion(storeConfig.direccion || '');
      setTelefono(storeConfig.telefono || '');
      setRegimen(storeConfig.regimenTributario || '');
    }
  }, [storeConfig]);

  const loadData = useCallback(async () => {
    try {
      const [salesList, alertsList] = await Promise.all([
        fetchSalesHistory(session),
        canSeeAlerts ? fetchInventoryAlerts(session) : Promise.resolve([]),
      ]);
      setSales(salesList);
      setAlerts(alertsList);
    } catch (err) {
      if (err instanceof MobileApiError && err.status === 401) {
        onSessionExpired();
      }
    }
  }, [session, canSeeAlerts, onSessionExpired]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const handleResolveAlert = async (alertId: number) => {
    try {
      await resolveInventoryAlert(
        session,
        alertId,
        resolutionNotes[alertId]?.trim() || 'Revisado en tienda',
      );
      await loadData();
      onAlertsMutated();
    } catch (err) {
      if (err instanceof MobileApiError && err.status === 401) {
        onSessionExpired();
      }
    }
  };

  const handleSaveConfig = async () => {
    setSavingConfig(true);
    setConfigMsg(null);
    try {
      const updated = await updateStoreConfigApi(session, {
        nombreComercial: nombreComercial.trim() || 'Donde Flor',
        ruc: ruc.trim() || null,
        direccion: direccion.trim() || null,
        telefono: telefono.trim() || null,
        regimenTributario: regimen.trim() || null,
      });
      onStoreConfigUpdated(updated);
      setConfigMsg('Datos de tienda guardados.');
    } catch (err) {
      if (err instanceof MobileApiError && err.status === 401) {
        onSessionExpired();
      }
    } finally {
      setSavingConfig(false);
    }
  };

  return (
    <ScrollView style={styles.root} contentContainerStyle={styles.content}>
      {/* Cabecera */}
      <View style={styles.headerCard}>
        <Text style={styles.title}>
          Boletas y <Text style={{ color: DF_COLORS.accent }}>Alertas</Text>
        </Text>
        <Text style={styles.subtitle}>
          {canSeeAlerts
            ? 'Historial unificado de ventas PC 1 / PC 2, conciliacion de alertas y datos institucionales.'
            : 'Historial de boletas emitidas en tu turno actual.'}
        </Text>
      </View>

      {/* Bandeja de alertas (Admin / Jefe) */}
      {canSeeAlerts ? (
        <View style={styles.sectionSurface}>
          <Text style={styles.sectionTitle}>Alertas Activas de Stock ({alerts.length})</Text>
          {alerts.length === 0 ? (
            <View style={styles.okRow}>
              <MaterialCommunityIcons
                name="check-circle-outline"
                size={18}
                color={DF_COLORS.sage}
              />
              <Text style={styles.okRowText}>Sin alertas pendientes de conciliacion.</Text>
            </View>
          ) : (
            <View style={{ gap: 8 }}>
              {alerts.map((alert) => (
                <View key={alert.id} style={styles.alertRow}>
                  <View style={{ flex: 1 }}>
                    <View style={styles.alertTitleRow}>
                      <MaterialCommunityIcons
                        name="alert-outline"
                        size={16}
                        color={DF_COLORS.ochre}
                      />
                      <Text style={styles.alertType}>
                        {alert.tipo.replace(/_/g, ' ')} · {alert.product.codigoInterno}
                      </Text>
                    </View>
                    <Text style={styles.alertMsg}>{alert.mensaje}</Text>
                  </View>

                  <View style={styles.resolveGroup}>
                    <TextInput
                      value={resolutionNotes[alert.id] ?? ''}
                      onChangeText={(txt) =>
                        setResolutionNotes((prev) => ({ ...prev, [alert.id]: txt }))
                      }
                      placeholder="Nota de regularizacion..."
                      placeholderTextColor={DF_COLORS.inkMuted}
                      style={styles.resolveInput}
                    />
                    <Pressable
                      onPress={() => void handleResolveAlert(alert.id)}
                      style={styles.resolveBtn}
                    >
                      <Text style={styles.resolveBtnText}>Resolver</Text>
                    </Pressable>
                  </View>
                </View>
              ))}
            </View>
          )}
        </View>
      ) : null}

      {/* Tabla de Boletas Emitidas */}
      <View style={styles.tableCard}>
        <Text style={styles.sectionTitle}>Ultimas Boletas Internas</Text>
        {pdfNotice ? (
          <View style={styles.pdfErrBox}>
            <Text style={styles.pdfErrText}>{pdfNotice}</Text>
          </View>
        ) : null}
        <View style={styles.tableHead}>
          <Text style={[styles.th, { width: 130 }]}>Comprobante</Text>
          <Text style={[styles.th, { width: 120 }]}>Fecha y Hora</Text>
          <Text style={[styles.th, { flex: 1.5 }]}>Cajero / Cliente</Text>
          <Text style={[styles.th, { flex: 1 }]}>Pago / Items</Text>
          <Text style={[styles.th, { width: 92 }]}>Total</Text>
          <Text style={[styles.th, { width: 118 }]}>Estado</Text>
          <Text style={[styles.th, { width: 140, textAlign: 'right' }]}>Boleta</Text>
        </View>

        {sales.length === 0 ? (
          <View style={styles.emptyBox}>
            <Text style={styles.emptyText}>Aun no se han registrado boletas.</Text>
          </View>
        ) : (
          sales.map((sale) => (
            <View key={sale.id} style={styles.tr}>
              <Text style={[styles.tdBold, { width: 130 }]}>{sale.numeroComprobante}</Text>
              <Text style={[styles.tdMuted, { width: 120 }]}>
                {new Date(sale.serverCreatedAt).toLocaleString('es-PE', {
                  dateStyle: 'short',
                  timeStyle: 'short',
                })}
              </Text>
              <View style={{ flex: 1.5, paddingRight: 6 }}>
                <Text style={styles.tdBold}>{sale.cajero.nombreCompleto}</Text>
                <Text style={styles.tdMuted} numberOfLines={1}>
                  {sale.terminalPrefijo}
                  {sale.clienteNombre ? ` · Cliente: ${sale.clienteNombre}` : ''}
                </Text>
              </View>
              <View style={{ flex: 1 }}>
                <Text style={styles.tdBold}>
                  {PAYMENT_LABELS[sale.metodoPago as PaymentMethod] ?? sale.metodoPago}
                </Text>
                <Text style={styles.tdMuted}>{sale.items.length} linea(s)</Text>
              </View>
              <Text style={[styles.tdBold, { width: 92 }]}>{formatPen(sale.total)}</Text>
              <View style={{ width: 118 }}>
                <View
                  style={[
                    styles.statusPill,
                    {
                      backgroundColor: sale.tieneAlertaStock
                        ? DF_COLORS.ochreTint
                        : DF_COLORS.sageTint,
                    },
                  ]}
                >
                  <Text style={styles.statusPillText}>
                    {sale.tieneAlertaStock ? 'Con alerta stock' : 'Completada'}
                  </Text>
                </View>
              </View>
              <View style={styles.saleActions}>
                <Pressable
                  onPress={() => {
                    setPdfNotice(null);
                    void shareThermalTicketPdf(sale, storeConfig).catch((err) => {
                      setPdfNotice(
                        err instanceof Error
                          ? `Error al exportar PDF: ${err.message}`
                          : 'No se pudo exportar el PDF de esta boleta.',
                      );
                    });
                  }}
                  style={styles.pdfBtn}
                >
                  <MaterialCommunityIcons
                    name="file-pdf-box"
                    size={15}
                    color={DF_COLORS.accent}
                  />
                  <Text style={styles.pdfBtnText}>PDF</Text>
                </Pressable>
                <Pressable onPress={() => setSelectedSale(sale)} style={styles.verBtn}>
                  <MaterialCommunityIcons name="eye-outline" size={15} color={DF_COLORS.ink} />
                  <Text style={styles.verBtnText}>Ver</Text>
                </Pressable>
              </View>
            </View>
          ))
        )}
      </View>

      {/* Parametros Institucionales (solo Admin) */}
      {isAdmin ? (
        <View style={styles.sectionSurface}>
          <View style={styles.configHeader}>
            <MaterialCommunityIcons name="cog-outline" size={20} color={DF_COLORS.accent} />
            <Text style={styles.sectionTitle}>Datos de Tienda (Boletas y Futura SUNAT)</Text>
          </View>

          <View style={styles.configGrid}>
            <View style={{ flex: 1 }}>
              <Text style={styles.label}>Nombre Comercial</Text>
              <TextInput
                value={nombreComercial}
                onChangeText={setNombreComercial}
                style={styles.input}
              />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={styles.label}>RUC (cuando este disponible)</Text>
              <TextInput value={ruc} onChangeText={setRuc} style={styles.input} />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={styles.label}>Regimen Tributario (NRUS, RER, RMT)</Text>
              <TextInput value={regimen} onChangeText={setRegimen} style={styles.input} />
            </View>
          </View>

          <View style={styles.configGrid}>
            <View style={{ flex: 2 }}>
              <Text style={styles.label}>Direccion</Text>
              <TextInput value={direccion} onChangeText={setDireccion} style={styles.input} />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={styles.label}>Telefono</Text>
              <TextInput value={telefono} onChangeText={setTelefono} style={styles.input} />
            </View>
          </View>

          <View style={styles.configFooter}>
            <Text style={styles.savedMsg}>{configMsg || ''}</Text>
            <Pressable
              disabled={savingConfig}
              onPress={() => void handleSaveConfig()}
              style={styles.saveBtn}
            >
              <Text style={styles.saveBtnText}>
                {savingConfig ? 'Guardando...' : 'Guardar Datos de Tienda'}
              </Text>
            </Pressable>
          </View>
        </View>
      ) : null}

      <ReceiptModal
        sale={selectedSale}
        storeConfig={storeConfig}
        visible={Boolean(selectedSale)}
        onClose={() => setSelectedSale(null)}
      />
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
  },
  content: {
    padding: 12,
    gap: 12,
    paddingBottom: 28,
  },
  headerCard: {
    backgroundColor: DF_COLORS.paper,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: DF_COLORS.border,
    paddingHorizontal: 18,
    paddingVertical: 14,
  },
  title: {
    fontSize: 24,
    fontFamily: DF_FONTS.extraBold,
    color: DF_COLORS.ink,
  },
  subtitle: {
    fontSize: 12,
    fontFamily: DF_FONTS.regular,
    color: DF_COLORS.inkMuted,
  },
  sectionSurface: {
    backgroundColor: DF_COLORS.surface,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: DF_COLORS.border,
    padding: 16,
    gap: 10,
  },
  sectionTitle: {
    fontSize: 18,
    fontFamily: DF_FONTS.extraBold,
    color: DF_COLORS.ink,
  },
  okRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: DF_COLORS.sageTint,
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  okRowText: {
    fontSize: 13,
    fontFamily: DF_FONTS.bold,
    color: DF_COLORS.ink,
  },
  alertRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    backgroundColor: DF_COLORS.ochreTint,
    borderRadius: 14,
    padding: 12,
  },
  alertTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  alertType: {
    fontSize: 11,
    fontFamily: DF_FONTS.extraBold,
    color: DF_COLORS.ink,
    textTransform: 'uppercase',
  },
  alertMsg: {
    marginTop: 2,
    fontSize: 13,
    fontFamily: DF_FONTS.bold,
    color: DF_COLORS.ink,
  },
  resolveGroup: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    width: 320,
  },
  resolveInput: {
    flex: 1,
    backgroundColor: DF_COLORS.paper,
    borderRadius: 10,
    paddingHorizontal: 10,
    paddingVertical: 8,
    fontSize: 12,
    fontFamily: DF_FONTS.bold,
    color: DF_COLORS.ink,
  },
  resolveBtn: {
    backgroundColor: DF_COLORS.accent,
    borderRadius: 10,
    paddingHorizontal: 14,
    paddingVertical: 9,
  },
  resolveBtnText: {
    fontSize: 12,
    fontFamily: DF_FONTS.extraBold,
    color: DF_COLORS.white,
  },
  tableCard: {
    backgroundColor: DF_COLORS.paper,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: DF_COLORS.border,
    padding: 16,
  },
  pdfErrBox: {
    marginTop: 8,
    backgroundColor: DF_COLORS.dangerTint,
    borderRadius: 10,
    paddingHorizontal: 10,
    paddingVertical: 8,
  },
  pdfErrText: {
    fontSize: 12,
    fontFamily: DF_FONTS.bold,
    color: DF_COLORS.danger,
  },
  tableHead: {
    marginTop: 10,
    flexDirection: 'row',
    alignItems: 'center',
    borderBottomWidth: 1,
    borderBottomColor: DF_COLORS.border,
    paddingBottom: 8,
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
    paddingVertical: 10,
  },
  tdBold: {
    fontSize: 13,
    fontFamily: DF_FONTS.extraBold,
    color: DF_COLORS.ink,
  },
  tdMuted: {
    fontSize: 11,
    fontFamily: DF_FONTS.regular,
    color: DF_COLORS.inkMuted,
  },
  statusPill: {
    alignSelf: 'flex-start',
    borderRadius: 8,
    paddingHorizontal: 8,
    paddingVertical: 3,
  },
  statusPillText: {
    fontSize: 11,
    fontFamily: DF_FONTS.extraBold,
    color: DF_COLORS.ink,
  },
  saleActions: {
    width: 140,
    flexDirection: 'row',
    justifyContent: 'flex-end',
    gap: 6,
  },
  pdfBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: DF_COLORS.accentTint,
    borderRadius: 9,
    paddingHorizontal: 9,
    paddingVertical: 6,
  },
  pdfBtnText: {
    fontSize: 11,
    fontFamily: DF_FONTS.extraBold,
    color: DF_COLORS.ink,
  },
  verBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: DF_COLORS.surface,
    borderRadius: 9,
    paddingHorizontal: 10,
    paddingVertical: 6,
  },
  verBtnText: {
    fontSize: 11,
    fontFamily: DF_FONTS.extraBold,
    color: DF_COLORS.ink,
  },
  emptyBox: {
    padding: 28,
    alignItems: 'center',
  },
  emptyText: {
    fontSize: 13,
    fontFamily: DF_FONTS.bold,
    color: DF_COLORS.inkMuted,
  },
  configHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  configGrid: {
    flexDirection: 'row',
    gap: 10,
  },
  label: {
    fontSize: 11,
    fontFamily: DF_FONTS.bold,
    color: DF_COLORS.inkMuted,
    marginBottom: 4,
  },
  input: {
    backgroundColor: DF_COLORS.paper,
    borderWidth: 1,
    borderColor: DF_COLORS.borderStrong,
    borderRadius: 11,
    paddingHorizontal: 12,
    paddingVertical: 9,
    fontSize: 13,
    fontFamily: DF_FONTS.bold,
    color: DF_COLORS.ink,
  },
  configFooter: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginTop: 4,
  },
  savedMsg: {
    fontSize: 12,
    fontFamily: DF_FONTS.extraBold,
    color: DF_COLORS.sage,
  },
  saveBtn: {
    backgroundColor: DF_COLORS.accent,
    borderRadius: 12,
    paddingHorizontal: 18,
    paddingVertical: 10,
  },
  saveBtnText: {
    fontSize: 13,
    fontFamily: DF_FONTS.extraBold,
    color: DF_COLORS.white,
  },
});
