import React, { useEffect, useState } from 'react';
import { Image, Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import * as ImagePicker from 'expo-image-picker';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { DF_COLORS, DF_FONTS } from '../theme';
import { canManageCatalog, type AuthSession, type ProductItem } from '../types';
import {
  deleteProductImageApi,
  MobileApiError,
  resolveMediaUrl,
  setPrimaryProductImageApi,
  uploadProductImagesApi,
} from '../lib/api';
import { formatPen, formatQty } from '../lib/uuid';

interface ProductInfoModalProps {
  session: AuthSession;
  product: ProductItem | null;
  visible: boolean;
  onClose: () => void;
  onProductUpdated?: (updated: ProductItem) => void;
}

const MIN_GALLERY_SLOTS = 5;

export function ProductInfoModal({
  session,
  product,
  visible,
  onClose,
  onProductUpdated,
}: ProductInfoModalProps) {
  const canEdit = canManageCatalog(session.user.role);
  const [activeIndex, setActiveIndex] = useState(0);
  const [uploading, setUploading] = useState(false);
  const [busyId, setBusyId] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setActiveIndex(0);
    setError(null);
  }, [product?.id, visible]);

  if (!product) return null;

  const images = product.images ?? [];
  const totalSlots = Math.max(MIN_GALLERY_SLOTS, images.length);
  const selectedImage = images[activeIndex] ?? null;
  const selectedUrl = selectedImage ? resolveMediaUrl(session.serverUrl, selectedImage.url) : null;

  const handlePickAndUpload = async () => {
    setError(null);
    const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!perm.granted) {
      setError('Se requiere permiso de galeria para subir fotos.');
      return;
    }

    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ['images'],
      allowsMultipleSelection: true,
      selectionLimit: 10,
      quality: 0.82,
    });

    if (result.canceled || result.assets.length === 0) return;

    setUploading(true);
    try {
      const files = result.assets.map((asset, idx) => ({
        uri: asset.uri,
        name: asset.fileName || `producto_${product.id}_${Date.now()}_${idx}.jpg`,
        type: asset.mimeType || 'image/jpeg',
      }));
      const updated = await uploadProductImagesApi(session, product.id, files);
      onProductUpdated?.(updated);
      setActiveIndex(0);
    } catch (err) {
      setError(err instanceof MobileApiError ? err.message : 'No se pudieron subir las imagenes.');
    } finally {
      setUploading(false);
    }
  };

  const handleSetPrimary = async (imageId: number) => {
    setError(null);
    setBusyId(imageId);
    try {
      const updated = await setPrimaryProductImageApi(session, product.id, imageId);
      onProductUpdated?.(updated);
      setActiveIndex(0);
    } catch (err) {
      setError(
        err instanceof MobileApiError ? err.message : 'No se pudo actualizar la foto principal.',
      );
    } finally {
      setBusyId(null);
    }
  };

  const handleDeleteImage = async (imageId: number) => {
    setError(null);
    setBusyId(imageId);
    try {
      const updated = await deleteProductImageApi(session, product.id, imageId);
      onProductUpdated?.(updated);
      setActiveIndex(0);
    } catch (err) {
      setError(err instanceof MobileApiError ? err.message : 'No se pudo eliminar la imagen.');
    } finally {
      setBusyId(null);
    }
  };

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <View style={styles.backdrop}>
        <View style={styles.card}>
          <View style={styles.header}>
            <View style={{ flex: 1 }}>
              <View style={styles.codeRow}>
                <View style={styles.codePill}>
                  <Text style={styles.codeText}>{product.codigoInterno}</Text>
                </View>
                <Text style={styles.catText}>{product.categoriaNombre}</Text>
              </View>
              <Text style={styles.title}>{product.nombre}</Text>
              <Text style={styles.subtitle}>{product.detalleComercial}</Text>
            </View>
            <Pressable onPress={onClose} style={styles.closeBtn}>
              <MaterialCommunityIcons name="close" size={20} color={DF_COLORS.inkMuted} />
            </Pressable>
          </View>

          {error ? (
            <View style={styles.errBox}>
              <Text style={styles.errText}>{error}</Text>
            </View>
          ) : null}

          <ScrollView contentContainerStyle={styles.bodyRow}>
            {/* Columna izquierda: galeria 5+ fotos con skeleton */}
            <View style={styles.galleryCol}>
              <View style={styles.mainPhotoBox}>
                {selectedUrl && selectedImage ? (
                  <>
                    <Image source={{ uri: selectedUrl }} style={styles.mainPhoto} />
                    {selectedImage.esPrincipal ? (
                      <View style={styles.primaryTag}>
                        <Text style={styles.primaryTagText}>Foto principal</Text>
                      </View>
                    ) : null}
                    {canEdit ? (
                      <View style={styles.photoActions}>
                        {!selectedImage.esPrincipal ? (
                          <Pressable
                            disabled={busyId === selectedImage.id}
                            onPress={() => void handleSetPrimary(selectedImage.id)}
                            style={styles.photoActionBtn}
                          >
                            <MaterialCommunityIcons
                              name="star-outline"
                              size={14}
                              color={DF_COLORS.accent}
                            />
                            <Text style={styles.photoActionText}>Hacer principal</Text>
                          </Pressable>
                        ) : null}
                        <Pressable
                          disabled={busyId === selectedImage.id}
                          onPress={() => void handleDeleteImage(selectedImage.id)}
                          style={[styles.photoActionBtn, { borderColor: DF_COLORS.dangerBorder }]}
                        >
                          <MaterialCommunityIcons
                            name="trash-can-outline"
                            size={16}
                            color={DF_COLORS.danger}
                          />
                        </Pressable>
                      </View>
                    ) : null}
                  </>
                ) : (
                  <View style={styles.skeletonMain}>
                    <View style={styles.skeletonIconBox}>
                      <MaterialCommunityIcons
                        name="image-outline"
                        size={32}
                        color={DF_COLORS.inkSoft}
                      />
                    </View>
                    <View style={styles.skelBarLg} />
                    <View style={styles.skelBarSm} />
                    <Text style={styles.skelCaption}>
                      Espacio foto {activeIndex + 1} de {totalSlots} (sin imagen aun)
                    </Text>
                  </View>
                )}
              </View>

              <View style={styles.thumbGrid}>
                {Array.from({ length: totalSlots }).map((_, idx) => {
                  const img = images[idx];
                  const uri = img ? resolveMediaUrl(session.serverUrl, img.url) : null;
                  const isSelected = activeIndex === idx;
                  return (
                    <Pressable
                      key={img ? `img-${img.id}` : `slot-${idx}`}
                      onPress={() => setActiveIndex(idx)}
                      style={[
                        styles.thumbSlot,
                        { borderColor: isSelected ? DF_COLORS.accent : DF_COLORS.border },
                      ]}
                    >
                      {uri ? (
                        <Image source={{ uri }} style={styles.thumbImg} />
                      ) : (
                        <View style={styles.thumbEmpty}>
                          <MaterialCommunityIcons
                            name="image-outline"
                            size={16}
                            color={DF_COLORS.inkSoft}
                          />
                          <Text style={styles.thumbNum}>{idx + 1}</Text>
                        </View>
                      )}
                      {img?.esPrincipal ? <View style={styles.primaryDot} /> : null}
                    </Pressable>
                  );
                })}
              </View>

              {canEdit ? (
                <Pressable
                  disabled={uploading}
                  onPress={() => void handlePickAndUpload()}
                  style={[styles.uploadBtn, uploading && { opacity: 0.6 }]}
                >
                  <MaterialCommunityIcons name="upload" size={16} color={DF_COLORS.accent} />
                  <Text style={styles.uploadText}>
                    {uploading
                      ? 'Subiendo fotos al servidor...'
                      : `Subir fotos (${images.length}/5+ guardadas)`}
                  </Text>
                </Pressable>
              ) : null}
            </View>

            {/* Columna derecha: ficha completa */}
            <View style={styles.specCol}>
              <View style={styles.priceBanner}>
                <View>
                  <Text style={styles.priceLabel}>PRECIO DE VENTA</Text>
                  <Text style={styles.priceValue}>
                    {formatPen(product.precioVenta)}
                    <Text style={styles.priceUnit}> /{product.unidadStockSimbolo}</Text>
                  </Text>
                </View>
                <View style={{ alignItems: 'flex-end' }}>
                  <Text style={styles.stockLabel}>STOCK ACTUAL</Text>
                  <Text
                    style={[
                      styles.stockValue,
                      {
                        color:
                          product.stockActual <= product.stockMinimo
                            ? DF_COLORS.danger
                            : DF_COLORS.sage,
                      },
                    ]}
                  >
                    {formatQty(product.stockActual, product.permiteDecimal)}{' '}
                    {product.unidadStockSimbolo}
                  </Text>
                </View>
              </View>

              <View style={styles.specCard}>
                <SpecRow label="Codigo interno" value={product.codigoInterno} />
                <SpecRow
                  label="Codigo de barras"
                  value={product.codigoBarras || 'Sin asignar'}
                />
                <SpecRow label="Detalle boleta" value={product.detalleComercial} />
                <SpecRow
                  label="Stock minimo"
                  value={`${formatQty(product.stockMinimo, product.permiteDecimal)} ${product.unidadStockSimbolo}`}
                />
                {product.stockPendienteAprobacion > 0 ? (
                  <SpecRow
                    label="En recepcion pendiente"
                    value={`+${formatQty(product.stockPendienteAprobacion, product.permiteDecimal)} ${product.unidadStockSimbolo}`}
                    accentColor={DF_COLORS.ochreText}
                  />
                ) : null}
                {product.costoReferencia !== null ? (
                  <SpecRow
                    label="Costo de compra ref."
                    value={formatPen(product.costoReferencia)}
                  />
                ) : null}
                <SpecRow
                  label="Venta a granel / monto"
                  value={
                    product.permiteDecimal ? 'Si (peso / medida)' : 'Por unidad entera'
                  }
                  isLast
                />
              </View>
            </View>
          </ScrollView>
        </View>
      </View>
    </Modal>
  );
}

function SpecRow({
  label,
  value,
  accentColor,
  isLast,
}: {
  label: string;
  value: string;
  accentColor?: string;
  isLast?: boolean;
}) {
  return (
    <View style={[styles.specRow, !isLast && styles.specRowBorder]}>
      <Text style={[styles.specLabel, accentColor ? { color: accentColor } : undefined]}>
        {label}
      </Text>
      <Text
        style={[styles.specVal, accentColor ? { color: accentColor } : undefined]}
        numberOfLines={2}
      >
        {value}
      </Text>
    </View>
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
    width: 820,
    maxWidth: '96%',
    maxHeight: '92%',
    backgroundColor: DF_COLORS.paper,
    borderRadius: 24,
    borderWidth: 1,
    borderColor: DF_COLORS.border,
    padding: 20,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 12,
    borderBottomWidth: 1,
    borderBottomColor: DF_COLORS.borderSoft,
    paddingBottom: 12,
  },
  codeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  codePill: {
    backgroundColor: DF_COLORS.surfaceAlt,
    borderRadius: 7,
    paddingHorizontal: 8,
    paddingVertical: 2,
  },
  codeText: {
    fontSize: 11,
    fontFamily: DF_FONTS.extraBold,
    color: DF_COLORS.ink,
  },
  catText: {
    fontSize: 11,
    fontFamily: DF_FONTS.bold,
    color: DF_COLORS.inkMuted,
    textTransform: 'uppercase',
  },
  title: {
    marginTop: 4,
    fontSize: 22,
    fontFamily: DF_FONTS.extraBold,
    color: DF_COLORS.ink,
  },
  subtitle: {
    fontSize: 13,
    fontFamily: DF_FONTS.regular,
    color: DF_COLORS.inkMuted,
  },
  closeBtn: {
    padding: 8,
    borderRadius: 10,
    backgroundColor: DF_COLORS.surface,
  },
  errBox: {
    marginTop: 10,
    backgroundColor: DF_COLORS.dangerTint,
    borderRadius: 10,
    padding: 10,
  },
  errText: {
    fontSize: 12,
    fontFamily: DF_FONTS.bold,
    color: DF_COLORS.danger,
  },
  bodyRow: {
    flexDirection: 'row',
    gap: 18,
    paddingTop: 14,
  },
  galleryCol: {
    flex: 1,
    gap: 10,
  },
  mainPhotoBox: {
    height: 240,
    borderRadius: 18,
    borderWidth: 1,
    borderColor: DF_COLORS.border,
    backgroundColor: DF_COLORS.header,
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center',
  },
  mainPhoto: {
    width: '100%',
    height: '100%',
    resizeMode: 'cover',
  },
  primaryTag: {
    position: 'absolute',
    left: 10,
    top: 10,
    backgroundColor: DF_COLORS.accent,
    borderRadius: 8,
    paddingHorizontal: 9,
    paddingVertical: 4,
  },
  primaryTagText: {
    fontSize: 11,
    fontFamily: DF_FONTS.extraBold,
    color: DF_COLORS.white,
  },
  photoActions: {
    position: 'absolute',
    right: 10,
    bottom: 10,
    flexDirection: 'row',
    gap: 6,
  },
  photoActionBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: DF_COLORS.paper,
    borderWidth: 1,
    borderColor: DF_COLORS.borderStrong,
    borderRadius: 10,
    paddingHorizontal: 9,
    paddingVertical: 6,
  },
  photoActionText: {
    fontSize: 11,
    fontFamily: DF_FONTS.bold,
    color: DF_COLORS.ink,
  },
  skeletonMain: {
    alignItems: 'center',
    gap: 8,
    padding: 16,
  },
  skeletonIconBox: {
    width: 60,
    height: 60,
    borderRadius: 16,
    backgroundColor: DF_COLORS.surfaceAlt,
    alignItems: 'center',
    justifyContent: 'center',
  },
  skelBarLg: {
    width: 110,
    height: 8,
    borderRadius: 4,
    backgroundColor: DF_COLORS.border,
  },
  skelBarSm: {
    width: 76,
    height: 6,
    borderRadius: 4,
    backgroundColor: DF_COLORS.borderSoft,
  },
  skelCaption: {
    fontSize: 11,
    fontFamily: DF_FONTS.regular,
    color: DF_COLORS.inkSoft,
    textAlign: 'center',
  },
  thumbGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  thumbSlot: {
    width: 62,
    height: 62,
    borderRadius: 12,
    borderWidth: 2,
    backgroundColor: DF_COLORS.surface,
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center',
  },
  thumbImg: {
    width: '100%',
    height: '100%',
    resizeMode: 'cover',
  },
  thumbEmpty: {
    alignItems: 'center',
  },
  thumbNum: {
    fontSize: 10,
    fontFamily: DF_FONTS.bold,
    color: DF_COLORS.inkSoft,
  },
  primaryDot: {
    position: 'absolute',
    right: 4,
    top: 4,
    width: 7,
    height: 7,
    borderRadius: 4,
    backgroundColor: DF_COLORS.accent,
  },
  uploadBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: DF_COLORS.surface,
    borderWidth: 1,
    borderColor: DF_COLORS.borderStrong,
    borderRadius: 12,
    paddingVertical: 10,
  },
  uploadText: {
    fontSize: 13,
    fontFamily: DF_FONTS.bold,
    color: DF_COLORS.ink,
  },
  specCol: {
    flex: 1,
    gap: 12,
  },
  priceBanner: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    backgroundColor: DF_COLORS.accentTintSoft,
    borderWidth: 1,
    borderColor: DF_COLORS.accentBorder,
    borderRadius: 16,
    padding: 14,
  },
  priceLabel: {
    fontSize: 10,
    fontFamily: DF_FONTS.extraBold,
    color: DF_COLORS.accentInk,
  },
  priceValue: {
    fontSize: 26,
    fontFamily: DF_FONTS.extraBold,
    color: DF_COLORS.ink,
  },
  priceUnit: {
    fontSize: 13,
    fontFamily: DF_FONTS.bold,
    color: DF_COLORS.inkMuted,
  },
  stockLabel: {
    fontSize: 10,
    fontFamily: DF_FONTS.extraBold,
    color: DF_COLORS.inkMuted,
  },
  stockValue: {
    fontSize: 20,
    fontFamily: DF_FONTS.extraBold,
  },
  specCard: {
    backgroundColor: DF_COLORS.surface,
    borderWidth: 1,
    borderColor: DF_COLORS.border,
    borderRadius: 16,
    overflow: 'hidden',
  },
  specRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 14,
    paddingVertical: 10,
    gap: 10,
  },
  specRowBorder: {
    borderBottomWidth: 1,
    borderBottomColor: DF_COLORS.borderSoft,
  },
  specLabel: {
    fontSize: 12,
    fontFamily: DF_FONTS.regular,
    color: DF_COLORS.inkMuted,
  },
  specVal: {
    flex: 1,
    textAlign: 'right',
    fontSize: 12,
    fontFamily: DF_FONTS.extraBold,
    color: DF_COLORS.ink,
  },
});
