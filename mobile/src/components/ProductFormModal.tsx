import React, { useEffect, useRef, useState } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import * as ImagePicker from 'expo-image-picker';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { DF_COLORS, DF_FONTS } from '../theme';
import type { AuthSession, CategoryItem, ProductItem, ScannerConfig, UnitItem } from '../types';
import {
  createProductApi,
  type LocalImageFile,
  MobileApiError,
  updateProductApi,
  uploadProductImagesApi,
} from '../lib/api';
import { normalizeBarcodeInput } from '../lib/barcode';
import { useBarcodeAutoScan } from '../hooks/useBarcodeAutoScan';

interface ProductFormModalProps {
  session: AuthSession;
  visible: boolean;
  product: ProductItem | null;
  categories: CategoryItem[];
  units: UnitItem[];
  canEditCost: boolean;
  initialBarcode?: string | null;
  scannerConfig?: ScannerConfig;
  onClose: () => void;
  onSaved: () => void;
}

const IGV_OPTIONS: Array<{ id: 'GRAVADO_18' | 'EXONERADO' | 'INAFECTO'; label: string }> = [
  { id: 'GRAVADO_18', label: 'Gravado 18%' },
  { id: 'EXONERADO', label: 'Exonerado' },
  { id: 'INAFECTO', label: 'Inafecto' },
];

export function ProductFormModal({
  session,
  visible,
  product,
  categories,
  units,
  canEditCost,
  initialBarcode,
  scannerConfig,
  onClose,
  onSaved,
}: ProductFormModalProps) {
  const barcodeRef = useRef<React.ComponentRef<typeof TextInput> | null>(null);
  const [barcodeReadFeedback, setBarcodeReadFeedback] = useState<string | null>(null);
  const [codigoInterno, setCodigoInterno] = useState('');
  const [codigoBarras, setCodigoBarras] = useState('');
  const [nombre, setNombre] = useState('');
  const [presentacion, setPresentacion] = useState('');
  const [contenidoNeto, setContenidoNeto] = useState('');
  const [unidadContenido, setUnidadContenido] = useState('');
  const [variante, setVariante] = useState('');
  const [categoriaId, setCategoriaId] = useState<number>(1);
  const [unidadStockId, setUnidadStockId] = useState<number>(1);
  const [permiteDecimal, setPermiteDecimal] = useState(false);
  const [permiteVentaPorMonto, setPermiteVentaPorMonto] = useState(false);
  const [precioVenta, setPrecioVenta] = useState('');
  const [costoReferencia, setCostoReferencia] = useState('');
  const [stockActual, setStockActual] = useState('0');
  const [stockMinimo, setStockMinimo] = useState('5');
  const [tipoAfectacionIgv, setTipoAfectacionIgv] = useState<
    'GRAVADO_18' | 'EXONERADO' | 'INAFECTO'
  >('GRAVADO_18');
  const [selectedFiles, setSelectedFiles] = useState<LocalImageFile[]>([]);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!visible) return;
    setErrorMsg(null);
    setSelectedFiles([]);
    if (product) {
      setCodigoInterno(product.codigoInterno);
      setCodigoBarras(product.codigoBarras || '');
      setNombre(product.nombre);
      setPresentacion(product.presentacion || '');
      setContenidoNeto(product.contenidoNeto !== null ? String(product.contenidoNeto) : '');
      setUnidadContenido(product.unidadContenido || '');
      setVariante(product.variante || '');
      setCategoriaId(product.categoriaId);
      setUnidadStockId(product.unidadStockId);
      setPermiteDecimal(product.permiteDecimal);
      setPermiteVentaPorMonto(product.permiteVentaPorMonto);
      setPrecioVenta(String(product.precioVenta));
      setCostoReferencia(
        product.costoReferencia !== null ? String(product.costoReferencia) : '',
      );
      setStockActual(String(product.stockActual));
      setStockMinimo(String(product.stockMinimo));
      setTipoAfectacionIgv(
        (product.tipoAfectacionIgv as 'GRAVADO_18' | 'EXONERADO' | 'INAFECTO') || 'GRAVADO_18',
      );
      setBarcodeReadFeedback(null);
    } else {
      setCodigoInterno('');
      const seededBarcode = initialBarcode ? normalizeBarcodeInput(initialBarcode) : '';
      setCodigoBarras(seededBarcode);
      setBarcodeReadFeedback(seededBarcode ? `Codigo listo: ${seededBarcode}` : null);
      setNombre('');
      setPresentacion('');
      setContenidoNeto('');
      setUnidadContenido('');
      setVariante('');
      setCategoriaId(categories[0]?.id ?? 1);
      const defaultUnit = units[0];
      setUnidadStockId(defaultUnit?.id ?? 1);
      setPermiteDecimal(Boolean(defaultUnit?.permiteDecimal));
      setPermiteVentaPorMonto(Boolean(defaultUnit?.permiteDecimal));
      setPrecioVenta('');
      setCostoReferencia('');
      setStockActual('0');
      setStockMinimo('5');
      setTipoAfectacionIgv('GRAVADO_18');
    }
  }, [visible, product, categories, units, initialBarcode]);

  const { handleTextChange: handleBarcodeAutoChange, resetBurst: resetBarcodeBurst } =
    useBarcodeAutoScan({
      mode: scannerConfig?.triggerMode ?? 'enter',
      allowSlowInput: true,
      onAutoScan: (code) => {
        setCodigoBarras(code);
        setBarcodeReadFeedback(`Lectura automatica detectada: ${code}`);
      },
    });

  const handleSelectUnit = (unit: UnitItem) => {
    setUnidadStockId(unit.id);
    setPermiteDecimal(unit.permiteDecimal);
    if (!unit.permiteDecimal) {
      setPermiteVentaPorMonto(false);
    }
  };

  const handlePickPhotos = async () => {
    const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!perm.granted) {
      setErrorMsg('Se requiere permiso de galeria para adjuntar fotos.');
      return;
    }
    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ['images'],
      allowsMultipleSelection: true,
      selectionLimit: 10,
      quality: 0.82,
    });
    if (!result.canceled && result.assets.length > 0) {
      setSelectedFiles(
        result.assets.map((a, idx) => ({
          uri: a.uri,
          name: a.fileName || `nuevo_${Date.now()}_${idx}.jpg`,
          type: a.mimeType || 'image/jpeg',
        })),
      );
    }
  };

  const handleSave = async () => {
    setErrorMsg(null);
    if (nombre.trim().length < 2) {
      setErrorMsg('Ingresa un nombre valido para el producto.');
      return;
    }
    const numPrecio = Number(precioVenta.replace(',', '.'));
    if (!Number.isFinite(numPrecio) || numPrecio <= 0) {
      setErrorMsg('Ingresa un precio de venta mayor a 0.');
      return;
    }
    const numStock = Number(stockActual.replace(',', '.'));
    const numMin = Number(stockMinimo.replace(',', '.'));
    if (!Number.isFinite(numStock) || !Number.isFinite(numMin)) {
      setErrorMsg('Revisa los valores de stock actual y stock minimo.');
      return;
    }

    const payload = {
      codigoInterno: codigoInterno.trim() || null,
      codigoBarras: codigoBarras.trim() || null,
      nombre: nombre.trim(),
      presentacion: presentacion.trim() || null,
      contenidoNeto: contenidoNeto.trim() ? Number(contenidoNeto.replace(',', '.')) : null,
      unidadContenido: unidadContenido.trim() || null,
      variante: variante.trim() || null,
      categoriaId,
      unidadStockId,
      permiteDecimal,
      permiteVentaPorMonto,
      precioVenta: numPrecio,
      costoReferencia:
        canEditCost && costoReferencia.trim()
          ? Number(costoReferencia.replace(',', '.'))
          : null,
      stockActual: numStock,
      stockMinimo: numMin,
      stockPendienteAprobacion: product?.stockPendienteAprobacion ?? 0,
      tipoAfectacionIgv,
      visibleEcommerce: true,
      activo: product ? product.activo : true,
    };

    setSaving(true);
    try {
      let savedId = product?.id ?? null;
      if (product) {
        await updateProductApi(session, product.id, payload);
      } else {
        const created = await createProductApi(session, payload);
        savedId = created.id;
      }

      if (savedId && selectedFiles.length > 0) {
        await uploadProductImagesApi(session, savedId, selectedFiles);
      }

      onSaved();
      onClose();
    } catch (err) {
      setErrorMsg(
        err instanceof MobileApiError ? err.message : 'No se pudo guardar el producto.',
      );
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <View style={styles.backdrop}>
        <View style={styles.card}>
          <View style={styles.header}>
            <Text style={styles.title}>
              {product ? 'Editar Producto' : 'Nuevo Producto en Catalogo'}
            </Text>
            <Pressable onPress={onClose} style={styles.closeBtn}>
              <MaterialCommunityIcons name="close" size={18} color={DF_COLORS.inkMuted} />
            </Pressable>
          </View>

          {errorMsg ? (
            <View style={styles.errBox}>
              <Text style={styles.errText}>{errorMsg}</Text>
            </View>
          ) : null}

          <ScrollView contentContainerStyle={styles.formBody}>
            <View style={styles.row3}>
              <View style={{ flex: 1 }}>
                <Text style={styles.fieldLabel}>Codigo Interno (opcional)</Text>
                <TextInput
                  value={codigoInterno}
                  onChangeText={setCodigoInterno}
                  placeholder="Automatico si vacio"
                  placeholderTextColor={DF_COLORS.inkMuted}
                  style={styles.input}
                />
              </View>
              <View style={{ flex: 2 }}>
                <Text style={styles.fieldLabel}>Nombre (ej. Leche / Papa) *</Text>
                <TextInput
                  value={nombre}
                  onChangeText={setNombre}
                  placeholder="Nombre del producto"
                  placeholderTextColor={DF_COLORS.inkMuted}
                  style={styles.input}
                />
              </View>
            </View>

            <View style={styles.row3}>
              <View style={{ flex: 1 }}>
                <Text style={styles.fieldLabel}>Detalle / Envase</Text>
                <TextInput
                  value={presentacion}
                  onChangeText={setPresentacion}
                  placeholder="Ej. Tarro azul chico"
                  placeholderTextColor={DF_COLORS.inkMuted}
                  style={styles.input}
                />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={styles.fieldLabel}>Contenido Neto</Text>
                <TextInput
                  value={contenidoNeto}
                  onChangeText={setContenidoNeto}
                  keyboardType="decimal-pad"
                  placeholder="Ej. 500"
                  placeholderTextColor={DF_COLORS.inkMuted}
                  style={styles.input}
                />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={styles.fieldLabel}>Unidad Contenido</Text>
                <TextInput
                  value={unidadContenido}
                  onChangeText={setUnidadContenido}
                  placeholder="ml, g, kg"
                  placeholderTextColor={DF_COLORS.inkMuted}
                  style={styles.input}
                />
              </View>
            </View>

            <View style={styles.row2}>
              <View style={{ flex: 1 }}>
                <Text style={styles.fieldLabel}>Variante / Marca</Text>
                <TextInput
                  value={variante}
                  onChangeText={setVariante}
                  placeholder="Ej. Deslactosada / Gloria"
                  placeholderTextColor={DF_COLORS.inkMuted}
                  style={styles.input}
                />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={styles.fieldLabel}>Codigo de Barras (opcional · escanear)</Text>
                <TextInput
                  ref={barcodeRef}
                  value={codigoBarras}
                  onChangeText={(txt) => {
                    const clean = normalizeBarcodeInput(txt);
                    setCodigoBarras(clean);
                    setBarcodeReadFeedback(null);
                    handleBarcodeAutoChange(clean);
                  }}
                  onSubmitEditing={() => {
                    resetBarcodeBurst();
                    const clean = normalizeBarcodeInput(codigoBarras);
                    setCodigoBarras(clean);
                    if (clean) {
                      setBarcodeReadFeedback(`Codigo escaneado (+Enter): ${clean}`);
                    }
                  }}
                  returnKeyType="next"
                  blurOnSubmit
                  placeholder="Escanea con lector o escribe"
                  placeholderTextColor={DF_COLORS.inkMuted}
                  style={styles.input}
                />
                {barcodeReadFeedback ? (
                  <Text style={{ fontSize: 10, fontFamily: DF_FONTS.bold, color: DF_COLORS.sage, marginTop: 3 }}>
                    {barcodeReadFeedback}
                  </Text>
                ) : null}
              </View>
            </View>

            <View style={styles.pickerBlock}>
              <Text style={styles.fieldLabel}>Categoria</Text>
              <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chipRow}>
                {categories.map((cat) => {
                  const active = categoriaId === cat.id;
                  return (
                    <Pressable
                      key={cat.id}
                      onPress={() => setCategoriaId(cat.id)}
                      style={[styles.chip, active && styles.chipActive]}
                    >
                      <Text style={[styles.chipText, active && styles.chipTextActive]}>
                        {cat.nombre}
                      </Text>
                    </Pressable>
                  );
                })}
              </ScrollView>
            </View>

            <View style={styles.pickerBlock}>
              <Text style={styles.fieldLabel}>Unidad de Inventario</Text>
              <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chipRow}>
                {units.map((u) => {
                  const active = unidadStockId === u.id;
                  return (
                    <Pressable
                      key={u.id}
                      onPress={() => handleSelectUnit(u)}
                      style={[styles.chip, active && styles.chipActive]}
                    >
                      <Text style={[styles.chipText, active && styles.chipTextActive]}>
                        {u.nombre} ({u.simbolo})
                      </Text>
                    </Pressable>
                  );
                })}
              </ScrollView>
            </View>

            <View style={styles.pickerBlock}>
              <Text style={styles.fieldLabel}>Afectacion IGV</Text>
              <View style={styles.chipRow}>
                {IGV_OPTIONS.map((opt) => {
                  const active = tipoAfectacionIgv === opt.id;
                  return (
                    <Pressable
                      key={opt.id}
                      onPress={() => setTipoAfectacionIgv(opt.id)}
                      style={[styles.chip, active && styles.chipActive]}
                    >
                      <Text style={[styles.chipText, active && styles.chipTextActive]}>
                        {opt.label}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>
            </View>

            <View style={styles.row4}>
              <View style={{ flex: 1 }}>
                <Text style={styles.fieldLabel}>Precio Venta (S/) *</Text>
                <TextInput
                  value={precioVenta}
                  onChangeText={setPrecioVenta}
                  keyboardType="decimal-pad"
                  placeholder="0.00"
                  placeholderTextColor={DF_COLORS.inkMuted}
                  style={styles.input}
                />
              </View>
              {canEditCost ? (
                <View style={{ flex: 1 }}>
                  <Text style={styles.fieldLabel}>Costo Ref (S/)</Text>
                  <TextInput
                    value={costoReferencia}
                    onChangeText={setCostoReferencia}
                    keyboardType="decimal-pad"
                    placeholder="0.00"
                    placeholderTextColor={DF_COLORS.inkMuted}
                    style={styles.input}
                  />
                </View>
              ) : null}
              <View style={{ flex: 1 }}>
                <Text style={styles.fieldLabel}>Stock Actual *</Text>
                <TextInput
                  value={stockActual}
                  onChangeText={setStockActual}
                  keyboardType="decimal-pad"
                  style={styles.input}
                />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={styles.fieldLabel}>Stock Minimo *</Text>
                <TextInput
                  value={stockMinimo}
                  onChangeText={setStockMinimo}
                  keyboardType="decimal-pad"
                  style={styles.input}
                />
              </View>
            </View>

            <View style={styles.togglesBox}>
              <Pressable
                onPress={() => setPermiteDecimal((v) => !v)}
                style={styles.checkRow}
              >
                <MaterialCommunityIcons
                  name={permiteDecimal ? 'checkbox-marked' : 'checkbox-blank-outline'}
                  size={20}
                  color={permiteDecimal ? DF_COLORS.accent : DF_COLORS.inkMuted}
                />
                <Text style={styles.checkText}>Admite peso o medida decimal (kg, L, m)</Text>
              </Pressable>

              <Pressable
                onPress={() => setPermiteVentaPorMonto((v) => !v)}
                style={styles.checkRow}
              >
                <MaterialCommunityIcons
                  name={permiteVentaPorMonto ? 'checkbox-marked' : 'checkbox-blank-outline'}
                  size={20}
                  color={permiteVentaPorMonto ? DF_COLORS.accent : DF_COLORS.inkMuted}
                />
                <Text style={styles.checkText}>Permitir venta por monto S/</Text>
              </Pressable>
            </View>

            <Pressable onPress={() => void handlePickPhotos()} style={styles.photoPickerBtn}>
              <MaterialCommunityIcons name="upload" size={18} color={DF_COLORS.accent} />
              <Text style={styles.photoPickerText}>
                {selectedFiles.length > 0
                  ? `${selectedFiles.length} foto(s) lista(s) para subir`
                  : 'Adjuntar fotos del producto (opcional, hasta 5+ fotos)'}
              </Text>
              <View style={styles.photoPill}>
                <Text style={styles.photoPillText}>Elegir fotos</Text>
              </View>
            </Pressable>
          </ScrollView>

          <View style={styles.footer}>
            <Pressable onPress={onClose} style={styles.cancelBtn}>
              <Text style={styles.cancelText}>Cancelar</Text>
            </Pressable>
            <Pressable
              disabled={saving}
              onPress={() => void handleSave()}
              style={[styles.saveBtn, saving && { opacity: 0.5 }]}
            >
              <Text style={styles.saveText}>
                {saving ? 'Guardando...' : product ? 'Guardar Cambios' : 'Crear Producto'}
              </Text>
            </Pressable>
          </View>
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
    padding: 16,
  },
  card: {
    width: 760,
    maxWidth: '96%',
    maxHeight: '92%',
    backgroundColor: DF_COLORS.base,
    borderRadius: 24,
    borderWidth: 1,
    borderColor: DF_COLORS.border,
    padding: 20,
  },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 10,
  },
  title: {
    fontSize: 22,
    fontFamily: DF_FONTS.extraBold,
    color: DF_COLORS.ink,
  },
  closeBtn: {
    padding: 6,
    borderRadius: 10,
    backgroundColor: DF_COLORS.surfaceAlt,
  },
  errBox: {
    marginBottom: 10,
    backgroundColor: DF_COLORS.dangerTint,
    borderRadius: 10,
    padding: 10,
  },
  errText: {
    fontSize: 12,
    fontFamily: DF_FONTS.bold,
    color: DF_COLORS.danger,
  },
  formBody: {
    gap: 10,
    paddingBottom: 10,
  },
  row2: { flexDirection: 'row', gap: 10 },
  row3: { flexDirection: 'row', gap: 10 },
  row4: { flexDirection: 'row', gap: 10 },
  fieldLabel: {
    fontSize: 11,
    fontFamily: DF_FONTS.bold,
    color: DF_COLORS.inkMuted,
    marginBottom: 4,
  },
  input: {
    backgroundColor: DF_COLORS.paper,
    borderWidth: 1,
    borderColor: DF_COLORS.borderStrong,
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 9,
    fontSize: 13,
    fontFamily: DF_FONTS.bold,
    color: DF_COLORS.ink,
  },
  pickerBlock: {
    backgroundColor: DF_COLORS.surface,
    borderRadius: 12,
    padding: 10,
  },
  chipRow: {
    flexDirection: 'row',
    gap: 6,
  },
  chip: {
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 10,
    backgroundColor: DF_COLORS.paper,
    borderWidth: 1,
    borderColor: DF_COLORS.border,
  },
  chipActive: {
    backgroundColor: DF_COLORS.accent,
    borderColor: DF_COLORS.accent,
  },
  chipText: {
    fontSize: 12,
    fontFamily: DF_FONTS.bold,
    color: DF_COLORS.ink,
  },
  chipTextActive: {
    color: DF_COLORS.white,
  },
  togglesBox: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 16,
    backgroundColor: DF_COLORS.surface,
    borderRadius: 12,
    padding: 12,
  },
  checkRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  checkText: {
    fontSize: 13,
    fontFamily: DF_FONTS.bold,
    color: DF_COLORS.ink,
  },
  photoPickerBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: DF_COLORS.surface,
    borderRadius: 12,
    borderWidth: 1,
    borderStyle: 'dashed',
    borderColor: DF_COLORS.borderStrong,
    paddingHorizontal: 12,
    paddingVertical: 11,
  },
  photoPickerText: {
    flex: 1,
    fontSize: 12,
    fontFamily: DF_FONTS.bold,
    color: DF_COLORS.ink,
  },
  photoPill: {
    backgroundColor: DF_COLORS.paper,
    borderRadius: 8,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderWidth: 1,
    borderColor: DF_COLORS.border,
  },
  photoPillText: {
    fontSize: 11,
    fontFamily: DF_FONTS.extraBold,
    color: DF_COLORS.ink,
  },
  footer: {
    marginTop: 10,
    flexDirection: 'row',
    justifyContent: 'flex-end',
    gap: 10,
    borderTopWidth: 1,
    borderTopColor: DF_COLORS.borderSoft,
    paddingTop: 12,
  },
  cancelBtn: {
    paddingHorizontal: 18,
    paddingVertical: 11,
    borderRadius: 12,
    backgroundColor: DF_COLORS.surfaceAlt,
  },
  cancelText: {
    fontSize: 13,
    fontFamily: DF_FONTS.bold,
    color: DF_COLORS.ink,
  },
  saveBtn: {
    paddingHorizontal: 22,
    paddingVertical: 11,
    borderRadius: 12,
    backgroundColor: DF_COLORS.accent,
  },
  saveText: {
    fontSize: 13,
    fontFamily: DF_FONTS.extraBold,
    color: DF_COLORS.white,
  },
});
