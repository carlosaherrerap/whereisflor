import React, { useState } from 'react';
import { Modal, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { File, Paths } from 'expo-file-system';
import * as Sharing from 'expo-sharing';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { DF_COLORS, DF_FONTS } from '../theme';
import type { AuthSession } from '../types';
import { MobileApiError, requestSqlBackupText } from '../lib/api';

interface SecretBackupModalProps {
  session: AuthSession;
}

/**
 * Boton discreto de respaldo SQL completo para desarrollador (solo rol admin).
 * Ubicado en la esquina inferior derecha igual que en la web.
 */
export function SecretBackupModal({ session }: SecretBackupModalProps) {
  const [open, setOpen] = useState(false);
  const [pin, setPin] = useState('');
  const [downloading, setDownloading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [doneMsg, setDoneMsg] = useState<string | null>(null);

  if (session.user.role !== 'admin') {
    return null;
  }

  const handleDownload = async () => {
    setError(null);
    setDoneMsg(null);
    if (!pin.trim()) {
      setError('Ingresa el PIN de desarrollador.');
      return;
    }

    setDownloading(true);
    try {
      const { filename, sqlContent } = await requestSqlBackupText(session, pin.trim());
      const targetFile = new File(Paths.cache, filename);
      targetFile.write(sqlContent);

      const canShare = await Sharing.isAvailableAsync();
      if (canShare) {
        await Sharing.shareAsync(targetFile.uri, {
          mimeType: 'application/sql',
          dialogTitle: `Guardar respaldo ${filename}`,
        });
      }

      setPin('');
      setDoneMsg(`Respaldo generado: ${filename}`);
    } catch (err) {
      setError(
        err instanceof MobileApiError
          ? err.message
          : 'Error de conexion con el servidor para generar el backup.',
      );
    } finally {
      setDownloading(false);
    }
  };

  return (
    <>
      <Pressable
        onPress={() => {
          setError(null);
          setDoneMsg(null);
          setPin('');
          setOpen(true);
        }}
        style={styles.secretBtn}
        accessibilityLabel="Herramienta de respaldo SQL"
      >
        <MaterialCommunityIcons name="harddisk" size={16} color={DF_COLORS.inkSoft} />
      </Pressable>

      <Modal visible={open} transparent animationType="fade" onRequestClose={() => setOpen(false)}>
        <View style={styles.backdrop}>
          <View style={styles.card}>
            <View style={styles.header}>
              <View style={styles.titleRow}>
                <MaterialCommunityIcons name="key-variant" size={18} color={DF_COLORS.accent} />
                <Text style={styles.title}>Respaldo SQL Completo</Text>
              </View>
              <Pressable onPress={() => setOpen(false)} style={styles.closeBtn}>
                <MaterialCommunityIcons name="close" size={18} color={DF_COLORS.inkMuted} />
              </Pressable>
            </View>

            <Text style={styles.desc}>
              Descarga toda la base de datos en formato estandar .sql listo para restaurar en
              PostgreSQL local o nube.
            </Text>

            {error ? (
              <View style={styles.errBox}>
                <Text style={styles.errText}>{error}</Text>
              </View>
            ) : null}

            {doneMsg ? (
              <View style={styles.okBox}>
                <MaterialCommunityIcons
                  name="check-circle-outline"
                  size={16}
                  color={DF_COLORS.sageText}
                />
                <Text style={styles.okText} numberOfLines={2}>
                  {doneMsg}
                </Text>
              </View>
            ) : null}

            <Text style={styles.label}>PIN DE DESARROLLADOR</Text>
            <TextInput
              value={pin}
              onChangeText={setPin}
              secureTextEntry
              placeholder="Ingresa el BACKUP_PIN"
              placeholderTextColor={DF_COLORS.inkMuted}
              style={styles.input}
            />

            <Pressable
              disabled={downloading}
              onPress={() => void handleDownload()}
              style={[styles.submitBtn, downloading && { opacity: 0.55 }]}
            >
              <MaterialCommunityIcons name="database-export-outline" size={18} color={DF_COLORS.white} />
              <Text style={styles.submitText}>
                {downloading ? 'Generando respaldo .sql...' : 'Descargar Backup .sql'}
              </Text>
            </Pressable>
          </View>
        </View>
      </Modal>
    </>
  );
}

const styles = StyleSheet.create({
  secretBtn: {
    position: 'absolute',
    right: 12,
    bottom: 12,
    width: 34,
    height: 34,
    borderRadius: 10,
    backgroundColor: DF_COLORS.header,
    borderWidth: 1,
    borderColor: DF_COLORS.border,
    alignItems: 'center',
    justifyContent: 'center',
    opacity: 0.4,
    zIndex: 30,
  },
  backdrop: {
    flex: 1,
    backgroundColor: DF_COLORS.overlay,
    justifyContent: 'center',
    alignItems: 'center',
    padding: 20,
  },
  card: {
    width: 400,
    maxWidth: '94%',
    backgroundColor: DF_COLORS.paper,
    borderRadius: 24,
    borderWidth: 1,
    borderColor: DF_COLORS.border,
    padding: 20,
  },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    borderBottomWidth: 1,
    borderBottomColor: DF_COLORS.borderSoft,
    paddingBottom: 10,
  },
  titleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  title: {
    fontSize: 18,
    fontFamily: DF_FONTS.extraBold,
    color: DF_COLORS.ink,
  },
  closeBtn: {
    padding: 6,
    borderRadius: 8,
    backgroundColor: DF_COLORS.surface,
  },
  desc: {
    marginTop: 12,
    fontSize: 12,
    fontFamily: DF_FONTS.regular,
    color: DF_COLORS.inkMuted,
    lineHeight: 18,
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
  okBox: {
    marginTop: 10,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: DF_COLORS.sageTint,
    borderRadius: 10,
    padding: 10,
  },
  okText: {
    flex: 1,
    fontSize: 12,
    fontFamily: DF_FONTS.bold,
    color: DF_COLORS.sageText,
  },
  label: {
    marginTop: 14,
    marginBottom: 6,
    fontSize: 11,
    fontFamily: DF_FONTS.extraBold,
    color: DF_COLORS.inkMuted,
  },
  input: {
    backgroundColor: DF_COLORS.surface,
    borderWidth: 1,
    borderColor: DF_COLORS.borderStrong,
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 11,
    fontSize: 14,
    fontFamily: DF_FONTS.bold,
    color: DF_COLORS.ink,
  },
  submitBtn: {
    marginTop: 14,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: DF_COLORS.accent,
    borderRadius: 12,
    paddingVertical: 12,
  },
  submitText: {
    fontSize: 14,
    fontFamily: DF_FONTS.extraBold,
    color: DF_COLORS.white,
  },
});
