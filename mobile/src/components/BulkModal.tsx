import React, { useEffect, useState } from 'react';
import { Modal, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import Decimal from 'decimal.js';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { DF_COLORS } from '../theme';
import type { ProductItem } from '../types';
import { formatPen, formatQty } from '../lib/uuid';

interface BulkModalProps {
  product: ProductItem | null;
  visible: boolean;
  onClose: () => void;
  onConfirm: (product: ProductItem, qty: number) => void;
}

export function BulkModal({ product, visible, onClose, onConfirm }: BulkModalProps) {
  const [mode, setMode] = useState<'qty' | 'amount'>('qty');
  const [rawValue, setRawValue] = useState('0.5');

  useEffect(() => {
    if (visible && product) {
      setMode('qty');
      setRawValue(product.permiteDecimal ? '0.5' : '1');
    }
  }, [visible, product]);

  if (!product) return null;

  const num = Number(rawValue.replace(',', '.'));
  const valid = Number.isFinite(num) && num > 0;

  let calcQty = 0;
  let calcTotal = 0;
  if (valid) {
    if (mode === 'qty') {
      calcQty = new Decimal(num).toDecimalPlaces(product.permiteDecimal ? 3 : 0).toNumber();
      calcTotal = new Decimal(calcQty)
        .times(product.precioVenta)
        .toDecimalPlaces(2, Decimal.ROUND_HALF_UP)
        .toNumber();
    } else {
      calcQty = new Decimal(num)
        .div(product.precioVenta)
        .toDecimalPlaces(3, Decimal.ROUND_HALF_UP)
        .toNumber();
      calcTotal = new Decimal(calcQty)
        .times(product.precioVenta)
        .toDecimalPlaces(2, Decimal.ROUND_HALF_UP)
        .toNumber();
    }
  }

  const presets = mode === 'qty' ? ['0.25', '0.5', '1', '2'] : ['1', '2', '5', '10'];

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <View style={styles.overlay}>
        <View style={styles.card}>
          <View style={styles.header}>
            <View style={{ flex: 1 }}>
              <Text style={styles.title}>{product.nombre}</Text>
              <Text style={styles.subtitle}>
                {formatPen(product.precioVenta)} / {product.unidadStockSimbolo}
              </Text>
            </View>
            <Pressable onPress={onClose} style={styles.closeBtn}>
              <MaterialCommunityIcons name="close" size={22} color={DF_COLORS.inkMuted} />
            </Pressable>
          </View>

          <View style={styles.modeRow}>
            <Pressable
              onPress={() => {
                setMode('qty');
                setRawValue('0.5');
              }}
              style={[styles.modeBtn, mode === 'qty' && styles.modeBtnActive]}
            >
              <Text style={[styles.modeText, mode === 'qty' && styles.modeTextActive]}>
                Por peso / medida ({product.unidadStockSimbolo})
              </Text>
            </Pressable>
            {product.permiteVentaPorMonto && (
              <Pressable
                onPress={() => {
                  setMode('amount');
                  setRawValue('2');
                }}
                style={[styles.modeBtn, mode === 'amount' && styles.modeBtnActive]}
              >
                <Text style={[styles.modeText, mode === 'amount' && styles.modeTextActive]}>
                  Por monto (S/)
                </Text>
              </Pressable>
            )}
          </View>

          <TextInput
            value={rawValue}
            onChangeText={setRawValue}
            keyboardType="decimal-pad"
            placeholder={mode === 'qty' ? '0.500' : '2.00'}
            placeholderTextColor={DF_COLORS.inkMuted}
            style={styles.input}
          />

          <View style={styles.presetRow}>
            {presets.map((val) => (
              <Pressable key={val} onPress={() => setRawValue(val)} style={styles.presetBtn}>
                <Text style={styles.presetText}>
                  {mode === 'qty' ? `${val} ${product.unidadStockSimbolo}` : `S/ ${val}`}
                </Text>
              </Pressable>
            ))}
          </View>

          <View style={styles.previewBox}>
            <Text style={styles.previewLabel}>
              Cantidad: {formatQty(calcQty, true)} {product.unidadStockSimbolo}
            </Text>
            <Text style={styles.previewTotal}>{formatPen(calcTotal)}</Text>
          </View>

          <View style={styles.actions}>
            <Pressable onPress={onClose} style={styles.cancelBtn}>
              <Text style={styles.cancelText}>Cancelar</Text>
            </Pressable>
            <Pressable
              disabled={!valid || calcQty <= 0}
              onPress={() => onConfirm(product, calcQty)}
              style={[styles.confirmBtn, (!valid || calcQty <= 0) && { opacity: 0.45 }]}
            >
              <Text style={styles.confirmText}>Agregar al ticket</Text>
            </Pressable>
          </View>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  overlay: {
    flex: 1,
    backgroundColor: 'rgba(54, 45, 41, 0.35)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 20,
  },
  card: {
    width: '100%',
    maxWidth: 460,
    backgroundColor: DF_COLORS.paper,
    borderRadius: 24,
    borderWidth: 1,
    borderColor: DF_COLORS.border,
    padding: 22,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 14,
  },
  title: {
    fontSize: 20,
    fontWeight: '800',
    color: DF_COLORS.ink,
  },
  subtitle: {
    fontSize: 13,
    fontWeight: '600',
    color: DF_COLORS.inkMuted,
    marginTop: 2,
  },
  closeBtn: {
    padding: 8,
    borderRadius: 12,
    backgroundColor: DF_COLORS.surface,
  },
  modeRow: {
    flexDirection: 'row',
    gap: 8,
    marginBottom: 14,
  },
  modeBtn: {
    flex: 1,
    paddingVertical: 11,
    paddingHorizontal: 10,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: DF_COLORS.border,
    backgroundColor: DF_COLORS.surface,
    alignItems: 'center',
  },
  modeBtnActive: {
    backgroundColor: DF_COLORS.accent,
    borderColor: DF_COLORS.accent,
  },
  modeText: {
    fontSize: 13,
    fontWeight: '700',
    color: DF_COLORS.ink,
  },
  modeTextActive: {
    color: DF_COLORS.white,
  },
  input: {
    borderWidth: 2,
    borderColor: DF_COLORS.borderStrong,
    backgroundColor: DF_COLORS.base,
    borderRadius: 14,
    paddingHorizontal: 16,
    paddingVertical: 12,
    fontSize: 22,
    fontWeight: '800',
    color: DF_COLORS.ink,
    textAlign: 'center',
  },
  presetRow: {
    flexDirection: 'row',
    gap: 8,
    marginTop: 12,
  },
  presetBtn: {
    flex: 1,
    paddingVertical: 10,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: DF_COLORS.border,
    backgroundColor: DF_COLORS.surface,
    alignItems: 'center',
  },
  presetText: {
    fontSize: 13,
    fontWeight: '700',
    color: DF_COLORS.ink,
  },
  previewBox: {
    marginTop: 14,
    padding: 14,
    borderRadius: 14,
    backgroundColor: DF_COLORS.sageTint,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  previewLabel: {
    fontSize: 14,
    fontWeight: '700',
    color: DF_COLORS.sageText,
  },
  previewTotal: {
    fontSize: 20,
    fontWeight: '800',
    color: DF_COLORS.sageText,
  },
  actions: {
    flexDirection: 'row',
    gap: 10,
    marginTop: 16,
  },
  cancelBtn: {
    flex: 1,
    paddingVertical: 14,
    borderRadius: 14,
    backgroundColor: DF_COLORS.surfaceAlt,
    alignItems: 'center',
  },
  cancelText: {
    fontSize: 14,
    fontWeight: '700',
    color: DF_COLORS.ink,
  },
  confirmBtn: {
    flex: 2,
    paddingVertical: 14,
    borderRadius: 14,
    backgroundColor: DF_COLORS.accent,
    alignItems: 'center',
  },
  confirmText: {
    fontSize: 15,
    fontWeight: '800',
    color: DF_COLORS.white,
  },
});
