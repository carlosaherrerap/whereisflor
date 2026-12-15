import React, { useState } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { DF_COLORS, DF_FONTS } from '../theme';
import type { NotificationItem, TabletRoute } from '../types';

interface NotificationsBellModalProps {
  notifications: NotificationItem[];
  totalCount: number;
  onNavigate: (route: TabletRoute) => void;
}

function mapLinkToRoute(linkTo: string): TabletRoute {
  if (linkTo.includes('/compras')) return 'PURCHASES';
  if (linkTo.includes('/productos')) return 'CATALOG';
  if (linkTo.includes('/ventas')) return 'SALES';
  if (linkTo.includes('/analytics')) return 'ANALYTICS';
  return 'POS';
}

export function NotificationsBellModal({
  notifications,
  totalCount,
  onNavigate,
}: NotificationsBellModalProps) {
  const [open, setOpen] = useState(false);

  return (
    <>
      <Pressable
        onPress={() => setOpen(true)}
        style={[
          styles.bellBtn,
          {
            backgroundColor: open ? DF_COLORS.accentTint : DF_COLORS.paper,
            borderColor: totalCount > 0 ? DF_COLORS.accentBorder : DF_COLORS.border,
          },
        ]}
        accessibilityLabel={`Notificaciones y avisos (${totalCount})`}
      >
        <MaterialCommunityIcons
          name="bell-outline"
          size={18}
          color={totalCount > 0 ? DF_COLORS.accent : DF_COLORS.inkMuted}
        />
        {totalCount > 0 ? (
          <View style={styles.badge}>
            <Text style={styles.badgeText}>{totalCount > 99 ? '99+' : totalCount}</Text>
          </View>
        ) : null}
      </Pressable>

      <Modal visible={open} transparent animationType="fade" onRequestClose={() => setOpen(false)}>
        <Pressable style={styles.backdrop} onPress={() => setOpen(false)}>
          <Pressable style={styles.panel} onPress={() => undefined}>
            <View style={styles.header}>
              <View>
                <Text style={styles.title}>Avisos del Sistema ({totalCount})</Text>
                <Text style={styles.subtitle}>Stock critico, recepciones y alertas en vivo</Text>
              </View>
              <Pressable onPress={() => setOpen(false)} style={styles.closeBtn}>
                <MaterialCommunityIcons name="close" size={18} color={DF_COLORS.inkMuted} />
              </Pressable>
            </View>

            <ScrollView style={styles.list} contentContainerStyle={{ gap: 8 }}>
              {notifications.length === 0 ? (
                <View style={styles.emptyBox}>
                  <MaterialCommunityIcons
                    name="check-circle-outline"
                    size={18}
                    color={DF_COLORS.sageText}
                  />
                  <Text style={styles.emptyText}>
                    Todo en orden. No hay productos agotandose ni avisos pendientes.
                  </Text>
                </View>
              ) : (
                notifications.map((item) => {
                  const isHigh = item.severidad === 'alta';
                  const isPurchase = item.tipo === 'COMPRA_PENDIENTE';
                  return (
                    <Pressable
                      key={item.id}
                      onPress={() => {
                        setOpen(false);
                        onNavigate(mapLinkToRoute(item.linkTo));
                      }}
                      style={[
                        styles.itemCard,
                        {
                          backgroundColor: isHigh
                            ? DF_COLORS.dangerTint
                            : isPurchase
                              ? DF_COLORS.ochreTint
                              : DF_COLORS.accentTintSoft,
                          borderColor: isHigh ? DF_COLORS.dangerBorder : DF_COLORS.accentBorder,
                        },
                      ]}
                    >
                      <MaterialCommunityIcons
                        name={isPurchase ? 'truck-delivery-outline' : 'alert-outline'}
                        size={18}
                        color={
                          isPurchase
                            ? DF_COLORS.ochreText
                            : isHigh
                              ? DF_COLORS.danger
                              : DF_COLORS.accent
                        }
                        style={{ marginTop: 2 }}
                      />
                      <View style={{ flex: 1 }}>
                        <Text style={styles.itemTitle}>{item.titulo}</Text>
                        <Text style={styles.itemMsg}>{item.mensaje}</Text>
                      </View>
                    </Pressable>
                  );
                })
              )}
            </ScrollView>
          </Pressable>
        </Pressable>
      </Modal>
    </>
  );
}

const styles = StyleSheet.create({
  bellBtn: {
    width: 36,
    height: 36,
    borderRadius: 11,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  badge: {
    position: 'absolute',
    top: -6,
    right: -6,
    minWidth: 18,
    height: 18,
    borderRadius: 9,
    backgroundColor: DF_COLORS.accent,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 4,
  },
  badgeText: {
    color: DF_COLORS.white,
    fontSize: 10,
    fontFamily: DF_FONTS.extraBold,
  },
  backdrop: {
    flex: 1,
    backgroundColor: DF_COLORS.overlay,
    justifyContent: 'flex-start',
    alignItems: 'flex-end',
    paddingTop: 64,
    paddingRight: 20,
  },
  panel: {
    width: 380,
    maxWidth: '92%',
    maxHeight: '78%',
    backgroundColor: DF_COLORS.paper,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: DF_COLORS.borderStrong,
    padding: 14,
  },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    borderBottomWidth: 1,
    borderBottomColor: DF_COLORS.borderSoft,
    paddingBottom: 10,
  },
  title: {
    fontSize: 16,
    fontFamily: DF_FONTS.extraBold,
    color: DF_COLORS.ink,
  },
  subtitle: {
    fontSize: 11,
    fontFamily: DF_FONTS.regular,
    color: DF_COLORS.inkSoft,
  },
  closeBtn: {
    padding: 6,
    borderRadius: 8,
    backgroundColor: DF_COLORS.surface,
  },
  list: {
    marginTop: 10,
  },
  emptyBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: DF_COLORS.sageTint,
    borderRadius: 12,
    padding: 12,
  },
  emptyText: {
    flex: 1,
    fontSize: 12,
    fontFamily: DF_FONTS.bold,
    color: DF_COLORS.sageText,
  },
  itemCard: {
    flexDirection: 'row',
    gap: 8,
    borderRadius: 12,
    borderWidth: 1,
    padding: 10,
  },
  itemTitle: {
    fontSize: 11,
    fontFamily: DF_FONTS.extraBold,
    color: DF_COLORS.ink,
    textTransform: 'uppercase',
  },
  itemMsg: {
    marginTop: 2,
    fontSize: 12,
    fontFamily: DF_FONTS.regular,
    color: DF_COLORS.ink,
    lineHeight: 16,
  },
});
