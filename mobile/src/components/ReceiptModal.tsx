import React, { useState } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { DF_COLORS, DF_FONTS } from '../theme';
import {
  PAYMENT_LABELS,
  type PaymentMethod,
  type SaleRecord,
  type StoreConfigItem,
} from '../types';
import { formatPen, formatQty } from '../lib/uuid';
import { printThermalTicket, shareThermalTicketPdf } from '../lib/ticketPdf';

interface ReceiptModalProps {
  sale: SaleRecord | null;
  storeConfig: StoreConfigItem | null;
  visible: boolean;
  onClose: () => void;
}

export function ReceiptModal({ sale, storeConfig, visible, onClose }: ReceiptModalProps) {
  const [busyPdf, setBusyPdf] = useState(false);
  const [pdfError, setPdfError] = useState<string | null>(null);

  if (!sale) return null;

  const formattedDate = new Date(sale.serverCreatedAt).toLocaleString('es-PE', {
    dateStyle: 'short',
    timeStyle: 'short',
  });
  const paymentLabel =
    PAYMENT_LABELS[sale.metodoPago as PaymentMethod] ?? sale.metodoPago;

  const handleSharePdf = async () => {
    setPdfError(null);
    setBusyPdf(true);
    try {
      await shareThermalTicketPdf(sale, storeConfig);
    } catch (err) {
      setPdfError(
        err instanceof Error
          ? `No se pudo generar el PDF: ${err.message}`
          : 'No se pudo generar el PDF en este dispositivo.',
      );
    } finally {
      setBusyPdf(false);
    }
  };

  const handlePrint = async () => {
    setPdfError(null);
    setBusyPdf(true);
    try {
      await printThermalTicket(sale, storeConfig);
    } catch (err) {
      setPdfError(
        err instanceof Error
          ? `No se pudo abrir impresion: ${err.message}`
          : 'No se pudo abrir el cuadro de impresion.',
      );
    } finally {
      setBusyPdf(false);
    }
  };

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <View style={styles.backdrop}>
        <View style={styles.card}>
          <View style={styles.topHeader}>
            <View style={styles.titleRow}>
              <MaterialCommunityIcons
                name="check-circle-outline"
                size={22}
                color={DF_COLORS.sage}
              />
              <Text style={styles.topTitle}>Ticket Emitido</Text>
            </View>
            <Pressable onPress={onClose} style={styles.closeBtn}>
              <MaterialCommunityIcons name="close" size={18} color={DF_COLORS.inkMuted} />
            </Pressable>
          </View>

          <ScrollView style={styles.ticketPaper}>
            <View style={styles.paperHeader}>
              <Text style={styles.storeTitle}>
                {storeConfig?.nombreComercial || 'Donde Flor'}
              </Text>
              <Text style={styles.paperSub}>
                {storeConfig?.ruc ? `RUC: ${storeConfig.ruc}` : 'Comprobante Interno de Compra'}
              </Text>
              {storeConfig?.direccion ? (
                <Text style={styles.paperSub}>{storeConfig.direccion}</Text>
              ) : null}
              <Text style={styles.ticketNum}>TICKET {sale.numeroComprobante}</Text>
              <Text style={styles.paperSub}>
                {formattedDate} | Caja {sale.terminalPrefijo} | {sale.cajero.nombreCompleto}
              </Text>
              {sale.clienteNombre ? (
                <Text style={styles.clientText}>Cliente: {sale.clienteNombre}</Text>
              ) : null}
              <View style={styles.payBadge}>
                <Text style={styles.payBadgeText}>Pago: {paymentLabel}</Text>
              </View>
            </View>

            {sale.tieneAlertaStock ? (
              <View style={styles.alertBox}>
                <MaterialCommunityIcons
                  name="alert-outline"
                  size={16}
                  color={DF_COLORS.ochre}
                />
                <Text style={styles.alertText}>
                  Venta registrada bajo alerta de stock:{' '}
                  {sale.notaAlerta || 'Conciliacion pendiente.'}
                </Text>
              </View>
            ) : null}

            <View style={styles.itemsBlock}>
              {sale.items.map((item) => (
                <View key={item.id} style={styles.itemRow}>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.itemName}>{item.nombreSnapshot}</Text>
                    <Text style={styles.itemDetail}>
                      {item.detalleSnapshot || item.codigoSnapshot} ({item.codigoSnapshot})
                    </Text>
                    <Text style={styles.itemQty}>
                      {formatQty(item.cantidad, true)} {item.unidadSnapshot} x{' '}
                      {formatPen(item.precioUnitario)}
                    </Text>
                  </View>
                  <Text style={styles.itemSub}>{formatPen(item.subtotal)}</Text>
                </View>
              ))}
            </View>

            <View style={styles.totalsBlock}>
              <View style={styles.totalRow}>
                <Text style={styles.mutedLabel}>Subtotal</Text>
                <Text style={styles.mutedVal}>{formatPen(sale.subtotal)}</Text>
              </View>
              <View style={styles.totalRow}>
                <Text style={styles.grandLabel}>TOTAL ({paymentLabel})</Text>
                <Text style={styles.grandVal}>{formatPen(sale.total)}</Text>
              </View>

              {sale.metodoPago === 'EFECTIVO' ? (
                <>
                  <View style={styles.totalRow}>
                    <Text style={styles.smallMuted}>Efectivo recibido</Text>
                    <Text style={styles.smallMuted}>{formatPen(sale.efectivoRecibido)}</Text>
                  </View>
                  <View style={styles.totalRow}>
                    <Text style={styles.sageBold}>Vuelto</Text>
                    <Text style={styles.sageBold}>{formatPen(sale.vuelto)}</Text>
                  </View>
                </>
              ) : (
                <View style={styles.totalRow}>
                  <Text style={styles.sageBold}>Cobro verificado ({paymentLabel})</Text>
                  <Text style={styles.sageBold}>{formatPen(sale.total)}</Text>
                </View>
              )}
            </View>

            <Text style={styles.footerThanks}>
              Gracias por comprar en {storeConfig?.nombreComercial || 'Donde Flor'}.
            </Text>
          </ScrollView>

          {pdfError ? (
            <View style={styles.pdfErrorBox}>
              <Text style={styles.pdfErrorText}>{pdfError}</Text>
            </View>
          ) : null}

          <View style={styles.actionsRow}>
            <Pressable
              disabled={busyPdf}
              onPress={() => void handleSharePdf()}
              style={styles.secondaryBtn}
            >
              <MaterialCommunityIcons
                name="file-pdf-box"
                size={18}
                color={DF_COLORS.accent}
              />
              <Text style={styles.secondaryBtnText}>Descargar PDF 80mm</Text>
            </Pressable>
            <Pressable
              disabled={busyPdf}
              onPress={() => void handlePrint()}
              style={[styles.secondaryBtn, { backgroundColor: DF_COLORS.surface }]}
            >
              <MaterialCommunityIcons name="printer-outline" size={18} color={DF_COLORS.ink} />
              <Text style={styles.secondaryBtnText}>Imprimir</Text>
            </Pressable>
          </View>

          <Pressable onPress={onClose} style={styles.primaryBtn}>
            <Text style={styles.primaryBtnText}>Nueva Venta</Text>
          </Pressable>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: DF_COLORS.overlay,
    justifyContent: 'center',
    alignItems: 'center',
    padding: 18,
  },
  card: {
    width: 460,
    maxWidth: '94%',
    maxHeight: '92%',
    backgroundColor: DF_COLORS.base,
    borderRadius: 24,
    borderWidth: 1,
    borderColor: DF_COLORS.border,
    padding: 18,
  },
  topHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 10,
  },
  titleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  topTitle: {
    fontSize: 20,
    fontFamily: DF_FONTS.extraBold,
    color: DF_COLORS.ink,
  },
  closeBtn: {
    padding: 6,
    borderRadius: 10,
    backgroundColor: DF_COLORS.surfaceAlt,
  },
  ticketPaper: {
    backgroundColor: DF_COLORS.paper,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: DF_COLORS.border,
    padding: 14,
  },
  paperHeader: {
    alignItems: 'center',
    borderBottomWidth: 1,
    borderStyle: 'dashed',
    borderBottomColor: DF_COLORS.borderStrong,
    paddingBottom: 10,
  },
  storeTitle: {
    fontSize: 20,
    fontFamily: DF_FONTS.extraBold,
    color: DF_COLORS.ink,
  },
  paperSub: {
    fontSize: 11,
    fontFamily: DF_FONTS.regular,
    color: DF_COLORS.inkMuted,
    textAlign: 'center',
  },
  ticketNum: {
    marginTop: 6,
    fontSize: 13,
    fontFamily: DF_FONTS.extraBold,
    color: DF_COLORS.ink,
  },
  clientText: {
    marginTop: 3,
    fontSize: 12,
    fontFamily: DF_FONTS.bold,
    color: DF_COLORS.ink,
  },
  payBadge: {
    marginTop: 5,
    backgroundColor: DF_COLORS.header,
    borderRadius: 8,
    paddingHorizontal: 10,
    paddingVertical: 3,
  },
  payBadgeText: {
    fontSize: 11,
    fontFamily: DF_FONTS.extraBold,
    color: DF_COLORS.ink,
  },
  alertBox: {
    marginTop: 10,
    flexDirection: 'row',
    gap: 8,
    backgroundColor: DF_COLORS.ochreTint,
    borderRadius: 10,
    padding: 10,
  },
  alertText: {
    flex: 1,
    fontSize: 11,
    fontFamily: DF_FONTS.bold,
    color: DF_COLORS.ink,
  },
  itemsBlock: {
    marginTop: 10,
    gap: 8,
    borderBottomWidth: 1,
    borderStyle: 'dashed',
    borderBottomColor: DF_COLORS.borderStrong,
    paddingBottom: 10,
  },
  itemRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    gap: 10,
  },
  itemName: {
    fontSize: 13,
    fontFamily: DF_FONTS.extraBold,
    color: DF_COLORS.ink,
  },
  itemDetail: {
    fontSize: 10,
    fontFamily: DF_FONTS.regular,
    color: DF_COLORS.inkMuted,
  },
  itemQty: {
    fontSize: 11,
    fontFamily: DF_FONTS.regular,
    color: DF_COLORS.inkMuted,
  },
  itemSub: {
    fontSize: 13,
    fontFamily: DF_FONTS.extraBold,
    color: DF_COLORS.ink,
  },
  totalsBlock: {
    marginTop: 10,
    gap: 4,
  },
  totalRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  mutedLabel: {
    fontSize: 13,
    fontFamily: DF_FONTS.regular,
    color: DF_COLORS.inkMuted,
  },
  mutedVal: {
    fontSize: 13,
    fontFamily: DF_FONTS.bold,
    color: DF_COLORS.inkMuted,
  },
  grandLabel: {
    fontSize: 14,
    fontFamily: DF_FONTS.extraBold,
    color: DF_COLORS.ink,
  },
  grandVal: {
    fontSize: 19,
    fontFamily: DF_FONTS.extraBold,
    color: DF_COLORS.ink,
  },
  smallMuted: {
    fontSize: 12,
    fontFamily: DF_FONTS.regular,
    color: DF_COLORS.inkMuted,
  },
  sageBold: {
    fontSize: 13,
    fontFamily: DF_FONTS.extraBold,
    color: DF_COLORS.sage,
  },
  footerThanks: {
    marginTop: 12,
    marginBottom: 4,
    textAlign: 'center',
    fontSize: 11,
    fontFamily: DF_FONTS.regular,
    color: DF_COLORS.inkMuted,
  },
  actionsRow: {
    marginTop: 12,
    flexDirection: 'row',
    gap: 8,
  },
  pdfErrorBox: {
    marginTop: 10,
    backgroundColor: DF_COLORS.dangerTint,
    borderRadius: 10,
    paddingHorizontal: 10,
    paddingVertical: 8,
  },
  pdfErrorText: {
    fontSize: 11,
    fontFamily: DF_FONTS.bold,
    color: DF_COLORS.danger,
  },
  secondaryBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    backgroundColor: DF_COLORS.paper,
    borderWidth: 1,
    borderColor: DF_COLORS.borderStrong,
    borderRadius: 12,
    paddingVertical: 10,
  },
  secondaryBtnText: {
    fontSize: 12,
    fontFamily: DF_FONTS.extraBold,
    color: DF_COLORS.ink,
  },
  primaryBtn: {
    marginTop: 8,
    backgroundColor: DF_COLORS.accent,
    borderRadius: 12,
    paddingVertical: 12,
    alignItems: 'center',
  },
  primaryBtnText: {
    fontSize: 14,
    fontFamily: DF_FONTS.extraBold,
    color: DF_COLORS.white,
  },
});
