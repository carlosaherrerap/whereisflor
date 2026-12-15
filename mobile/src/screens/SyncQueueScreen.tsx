import React from 'react';
import { FlatList, Pressable, StyleSheet, Text, View } from 'react-native';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { DF_COLORS } from '../theme';
import { PAYMENT_LABELS, type QueuedSaleRecord } from '../types';
import { formatPen } from '../lib/uuid';

interface SyncQueueScreenProps {
  queue: QueuedSaleRecord[];
  syncing: boolean;
  canSync: boolean;
  onSyncNow: () => void;
}

export function SyncQueueScreen({
  queue,
  syncing,
  canSync,
  onSyncNow,
}: SyncQueueScreenProps) {
  const ordered = [...queue].sort((a, b) => b.localSeq - a.localSeq);
  const pendingCount = queue.filter((q) => q.status !== 'SINCRONIZADO').length;

  return (
    <View style={styles.root}>
      <View style={styles.topBar}>
        <View>
          <Text style={styles.title}>Orden de Operaciones y Cola Offline</Text>
          <Text style={styles.subtitle}>
            Cada venta recibe un numero de orden secuencial. Las ventas sin luz o internet suben
            primero en estricto orden al volver la conexion.
          </Text>
        </View>

        <Pressable
          disabled={syncing || !canSync || pendingCount === 0}
          onPress={onSyncNow}
          style={[
            styles.syncBtn,
            (syncing || !canSync || pendingCount === 0) && { opacity: 0.45 },
          ]}
        >
          <MaterialCommunityIcons name="sync" size={18} color={DF_COLORS.white} />
          <Text style={styles.syncBtnText}>
            {syncing ? 'Sincronizando...' : `Sincronizar pendientes (${pendingCount})`}
          </Text>
        </Pressable>
      </View>

      <FlatList
        data={ordered}
        keyExtractor={(item) => item.idempotencyKey}
        contentContainerStyle={styles.list}
        ListEmptyComponent={
          <View style={styles.emptyBox}>
            <Text style={styles.emptyText}>
              Aun no se han registrado operaciones desde esta tablet.
            </Text>
          </View>
        }
        renderItem={({ item }) => {
          const isSynced = item.status === 'SINCRONIZADO';
          const isError = item.status === 'ERROR';
          const hour = new Date(item.deviceCreatedAt).toLocaleTimeString('es-PE', {
            hour: '2-digit',
            minute: '2-digit',
            second: '2-digit',
          });

          return (
            <View style={styles.rowCard}>
              <View style={styles.seqBadge}>
                <Text style={styles.seqText}>#{item.localSeq}</Text>
              </View>

              <View style={{ flex: 1 }}>
                <View style={styles.rowHeader}>
                  <Text style={styles.rowTitle}>
                    {item.numeroComprobante || `Pendiente ${item.terminalPrefijo}`}
                  </Text>
                  <Text style={styles.rowTime}>{hour}</Text>
                </View>
                <Text style={styles.rowSub} numberOfLines={1}>
                  {item.itemsSummary}
                </Text>
                <Text style={styles.rowMeta}>
                  Pago: {PAYMENT_LABELS[item.metodoPago]}
                  {item.clienteNombre ? ` · Cliente: ${item.clienteNombre}` : ''}
                </Text>
                {item.lastError ? <Text style={styles.rowErr}>{item.lastError}</Text> : null}
              </View>

              <View style={styles.rightCol}>
                <Text style={styles.rowTotal}>{formatPen(item.total)}</Text>
                <View
                  style={[
                    styles.statusPill,
                    {
                      backgroundColor: isSynced
                        ? DF_COLORS.sageTint
                        : isError
                          ? DF_COLORS.dangerTint
                          : DF_COLORS.ochreTint,
                    },
                  ]}
                >
                  <Text
                    style={[
                      styles.statusText,
                      {
                        color: isSynced
                          ? DF_COLORS.sageText
                          : isError
                            ? DF_COLORS.danger
                            : DF_COLORS.ochreText,
                      },
                    ]}
                  >
                    {isSynced ? 'SINCRONIZADO' : isError ? 'REVISAR' : 'OFFLINE PENDIENTE'}
                  </Text>
                </View>
              </View>
            </View>
          );
        }}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: DF_COLORS.base,
    padding: 14,
  },
  topBar: {
    backgroundColor: DF_COLORS.paper,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: DF_COLORS.border,
    padding: 16,
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 12,
    marginBottom: 12,
  },
  title: {
    fontSize: 20,
    fontWeight: '800',
    color: DF_COLORS.ink,
  },
  subtitle: {
    fontSize: 12,
    fontWeight: '600',
    color: DF_COLORS.inkMuted,
    marginTop: 2,
    maxWidth: 640,
  },
  syncBtn: {
    backgroundColor: DF_COLORS.accent,
    borderRadius: 14,
    paddingHorizontal: 16,
    paddingVertical: 11,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  syncBtnText: {
    fontSize: 13,
    fontWeight: '800',
    color: DF_COLORS.white,
  },
  list: {
    gap: 10,
    paddingBottom: 24,
  },
  emptyBox: {
    backgroundColor: DF_COLORS.paper,
    borderRadius: 18,
    borderWidth: 1,
    borderColor: DF_COLORS.border,
    padding: 36,
    alignItems: 'center',
  },
  emptyText: {
    fontSize: 14,
    fontWeight: '600',
    color: DF_COLORS.inkMuted,
  },
  rowCard: {
    backgroundColor: DF_COLORS.paper,
    borderRadius: 18,
    borderWidth: 1,
    borderColor: DF_COLORS.border,
    padding: 14,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
  },
  seqBadge: {
    width: 52,
    height: 52,
    borderRadius: 14,
    backgroundColor: DF_COLORS.surface,
    borderWidth: 1,
    borderColor: DF_COLORS.borderStrong,
    justifyContent: 'center',
    alignItems: 'center',
  },
  seqText: {
    fontSize: 16,
    fontWeight: '800',
    color: DF_COLORS.ink,
  },
  rowHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  rowTitle: {
    fontSize: 16,
    fontWeight: '800',
    color: DF_COLORS.ink,
  },
  rowTime: {
    fontSize: 12,
    fontWeight: '700',
    color: DF_COLORS.inkMuted,
  },
  rowSub: {
    fontSize: 13,
    fontWeight: '600',
    color: DF_COLORS.ink,
    marginTop: 2,
  },
  rowMeta: {
    fontSize: 12,
    color: DF_COLORS.inkMuted,
    marginTop: 2,
  },
  rowErr: {
    fontSize: 11,
    fontWeight: '700',
    color: DF_COLORS.danger,
    marginTop: 3,
  },
  rightCol: {
    alignItems: 'flex-end',
    gap: 6,
  },
  rowTotal: {
    fontSize: 18,
    fontWeight: '800',
    color: DF_COLORS.ink,
  },
  statusPill: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 8,
  },
  statusText: {
    fontSize: 11,
    fontWeight: '800',
  },
});
