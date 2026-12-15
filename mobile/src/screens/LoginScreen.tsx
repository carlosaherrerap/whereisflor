import React, { useEffect, useState } from 'react';
import {
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { DF_COLORS, DF_FONTS } from '../theme';
import type { AuthSession, TerminalPrefix } from '../types';
import { checkServerHealth, loginMobile, MobileApiError } from '../lib/api';
import { loadServerUrl, saveServerUrl, saveSession } from '../lib/storage';

interface LoginScreenProps {
  expiryNotice?: string | null;
  onSignedIn: (session: AuthSession) => void;
}

export function LoginScreen({ expiryNotice, onSignedIn }: LoginScreenProps) {
  const [serverUrl, setServerUrl] = useState('http://192.168.18.31:3000');
  const [showServerConfig, setShowServerConfig] = useState(false);
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [terminal, setTerminal] = useState<TerminalPrefix>('PC1');
  const [serverStatus, setServerStatus] = useState<'checking' | 'ok' | 'down'>('checking');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const isPc2 = terminal === 'PC2';

  useEffect(() => {
    void loadServerUrl().then((saved) => {
      setServerUrl(saved);
      void verifyConnection(saved);
    });
  }, []);

  const verifyConnection = async (urlToTest: string) => {
    setServerStatus('checking');
    const health = await checkServerHealth(urlToTest, 2000);
    setServerStatus(health.netOk && health.dbOk ? 'ok' : 'down');
  };

  const handleLogin = async () => {
    setError(null);
    if (!serverUrl.trim()) {
      setError('Ingresa la direccion del servidor (IP local o enlace HTTPS).');
      setShowServerConfig(true);
      return;
    }
    if (!username.trim() || !password) {
      setError('Ingresa tu usuario y contrasena.');
      return;
    }

    setSubmitting(true);
    try {
      await saveServerUrl(serverUrl);
      const session = await loginMobile(serverUrl, username.trim(), password, terminal);
      await saveSession(session);
      onSignedIn(session);
    } catch (err) {
      setError(
        err instanceof MobileApiError
          ? err.message
          : 'No se pudo conectar al servidor. Revisa la direccion de red abajo.',
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <KeyboardAvoidingView
      style={styles.root}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
    >
      <ScrollView contentContainerStyle={styles.scrollContent} keyboardShouldPersistTaps="handled">
        <View style={styles.grid}>
          {/* Bloque Editorial Izquierdo (5/12, replica exacta de apps/web LoginPage) */}
          <View style={styles.leftCard}>
            <View>
              <View style={styles.brandBadge}>
                <MaterialCommunityIcons
                  name="storefront-outline"
                  size={30}
                  color={DF_COLORS.white}
                />
              </View>

              <Text style={styles.brandTop}>Minimarket</Text>
              <Text style={styles.brandAccent}>Donde Flor</Text>

              <Text style={styles.brandDesc}>
                Punto de venta al contado y control de inventario en red local para caja 1 y caja 2.
              </Text>
            </View>

            <View style={styles.shiftCard}>
              <View style={styles.shiftHeader}>
                <MaterialCommunityIcons name="clock-outline" size={16} color={DF_COLORS.accent} />
                <Text style={styles.shiftTitle}>Control diario de turno</Text>
              </View>
              <Text style={styles.shiftBody}>
                Por seguridad operativa, toda sesion abierta expira automaticamente al llegar las{' '}
                <Text style={styles.shiftBold}>00:00 horas</Text>.
              </Text>
            </View>
          </View>

          {/* Formulario de Acceso (7/12, superficie limpia) */}
          <View style={styles.rightCard}>
            <Text style={styles.formTitle}>Iniciar Turno</Text>
            <Text style={styles.formSub}>
              Selecciona la caja desde la que atiendes e ingresa tus credenciales.
            </Text>

            {expiryNotice ? (
              <View style={styles.noticeBox}>
                <Text style={styles.noticeText}>{expiryNotice}</Text>
              </View>
            ) : null}

            {error ? (
              <View style={styles.errorBox}>
                <Text style={styles.errorText}>{error}</Text>
              </View>
            ) : null}

            {/* Switch PC1 / PC2 identico a la web */}
            <View style={styles.fieldGroup}>
              <View style={styles.labelRow}>
                <MaterialCommunityIcons
                  name="monitor"
                  size={15}
                  color={DF_COLORS.inkMuted}
                />
                <Text style={styles.fieldLabel}>Equipo de Atencion</Text>
              </View>

              <View style={styles.switchContainer}>
                <Pressable
                  onPress={() => setTerminal('PC1')}
                  style={[styles.termOption, !isPc2 && styles.termOptionActive]}
                >
                  <Text style={[styles.termText, !isPc2 && styles.termTextActive]}>PC1</Text>
                </Pressable>

                <Pressable
                  onPress={() => setTerminal(isPc2 ? 'PC1' : 'PC2')}
                  accessibilityRole="switch"
                  accessibilityState={{ checked: isPc2 }}
                  style={[
                    styles.switchTrack,
                    { backgroundColor: isPc2 ? DF_COLORS.accent : '#CFC6B6' },
                  ]}
                >
                  <View
                    style={[
                      styles.switchThumb,
                      { alignSelf: isPc2 ? 'flex-end' : 'flex-start' },
                    ]}
                  />
                </Pressable>

                <Pressable
                  onPress={() => setTerminal('PC2')}
                  style={[styles.termOption, isPc2 && styles.termOptionActive]}
                >
                  <Text style={[styles.termText, isPc2 && styles.termTextActive]}>PC2</Text>
                </Pressable>
              </View>
            </View>

            <View style={styles.fieldGroup}>
              <Text style={styles.inputFloatingLabel}>Usuario</Text>
              <TextInput
                value={username}
                onChangeText={setUsername}
                autoCapitalize="none"
                autoCorrect={false}
                placeholder="Usuario"
                placeholderTextColor={DF_COLORS.inkMuted}
                style={styles.input}
              />
            </View>

            <View style={styles.fieldGroup}>
              <Text style={styles.inputFloatingLabel}>Contrasena</Text>
              <TextInput
                value={password}
                onChangeText={setPassword}
                secureTextEntry
                placeholder="Contrasena"
                placeholderTextColor={DF_COLORS.inkMuted}
                style={styles.input}
                onSubmitEditing={() => void handleLogin()}
              />
            </View>

            <Pressable
              onPress={() => void handleLogin()}
              disabled={submitting}
              style={[styles.submitBtn, submitting && { opacity: 0.6 }]}
            >
              <MaterialCommunityIcons name="lock-outline" size={19} color={DF_COLORS.white} />
              <Text style={styles.submitText}>
                {submitting ? 'Ingresando al turno...' : 'Entrar a Caja POS'}
              </Text>
            </Pressable>

            {/* Configuracion discreta de servidor de red / nube */}
            <View style={styles.serverFooter}>
              <Pressable
                onPress={() => setShowServerConfig((v) => !v)}
                style={styles.serverToggle}
              >
                <MaterialCommunityIcons
                  name={serverStatus === 'ok' ? 'wifi' : 'wifi-off'}
                  size={15}
                  color={serverStatus === 'ok' ? DF_COLORS.sage : DF_COLORS.ochre}
                />
                <Text style={styles.serverToggleText}>
                  {serverStatus === 'ok'
                    ? `Conectado a ${serverUrl}`
                    : serverStatus === 'checking'
                      ? 'Verificando servidor...'
                      : 'Configurar direccion del servidor'}
                </Text>
                <MaterialCommunityIcons
                  name={showServerConfig ? 'chevron-up' : 'chevron-down'}
                  size={16}
                  color={DF_COLORS.inkMuted}
                />
              </Pressable>

              {showServerConfig ? (
                <View style={styles.serverEditor}>
                  <TextInput
                    value={serverUrl}
                    onChangeText={setServerUrl}
                    autoCapitalize="none"
                    autoCorrect={false}
                    placeholder="http://192.168.18.31:3000"
                    placeholderTextColor={DF_COLORS.inkMuted}
                    style={styles.serverInput}
                  />
                  <Pressable
                    onPress={() => {
                      void saveServerUrl(serverUrl);
                      void verifyConnection(serverUrl);
                    }}
                    style={styles.serverTestBtn}
                  >
                    <Text style={styles.serverTestText}>Probar</Text>
                  </Pressable>
                </View>
              ) : null}
            </View>
          </View>
        </View>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: DF_COLORS.base,
  },
  scrollContent: {
    flexGrow: 1,
    justifyContent: 'center',
    alignItems: 'center',
    padding: 24,
  },
  grid: {
    width: '100%',
    maxWidth: 980,
    flexDirection: 'row',
    gap: 20,
  },
  leftCard: {
    flex: 5,
    backgroundColor: DF_COLORS.header,
    borderRadius: 28,
    borderWidth: 1,
    borderColor: DF_COLORS.border,
    padding: 32,
    justifyContent: 'space-between',
  },
  brandBadge: {
    width: 56,
    height: 56,
    borderRadius: 18,
    backgroundColor: DF_COLORS.accent,
    alignItems: 'center',
    justifyContent: 'center',
  },
  brandTop: {
    marginTop: 22,
    fontSize: 38,
    fontFamily: DF_FONTS.extraBold,
    color: DF_COLORS.ink,
    lineHeight: 42,
  },
  brandAccent: {
    fontSize: 38,
    fontFamily: DF_FONTS.extraBold,
    color: DF_COLORS.accent,
    lineHeight: 44,
  },
  brandDesc: {
    marginTop: 14,
    fontSize: 15,
    fontFamily: DF_FONTS.regular,
    color: DF_COLORS.inkMuted,
    lineHeight: 22,
  },
  shiftCard: {
    marginTop: 24,
    backgroundColor: DF_COLORS.paper,
    borderRadius: 18,
    borderWidth: 1,
    borderColor: DF_COLORS.borderSoft,
    padding: 18,
  },
  shiftHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  shiftTitle: {
    fontSize: 14,
    fontFamily: DF_FONTS.bold,
    color: DF_COLORS.accent,
  },
  shiftBody: {
    marginTop: 6,
    fontSize: 13,
    fontFamily: DF_FONTS.regular,
    color: DF_COLORS.inkMuted,
    lineHeight: 19,
  },
  shiftBold: {
    fontFamily: DF_FONTS.extraBold,
    color: DF_COLORS.ink,
  },
  rightCard: {
    flex: 7,
    backgroundColor: DF_COLORS.paper,
    borderRadius: 28,
    borderWidth: 1,
    borderColor: DF_COLORS.border,
    padding: 32,
    justifyContent: 'center',
  },
  formTitle: {
    fontSize: 32,
    fontFamily: DF_FONTS.extraBold,
    color: DF_COLORS.ink,
  },
  formSub: {
    marginTop: 6,
    fontSize: 15,
    fontFamily: DF_FONTS.regular,
    color: DF_COLORS.inkMuted,
    marginBottom: 16,
  },
  noticeBox: {
    marginBottom: 12,
    backgroundColor: DF_COLORS.ochreTint,
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 10,
  },
  noticeText: {
    fontSize: 13,
    fontFamily: DF_FONTS.bold,
    color: DF_COLORS.ochreText,
  },
  errorBox: {
    marginBottom: 12,
    backgroundColor: DF_COLORS.dangerTint,
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 10,
  },
  errorText: {
    fontSize: 13,
    fontFamily: DF_FONTS.bold,
    color: DF_COLORS.danger,
  },
  fieldGroup: {
    marginBottom: 16,
  },
  labelRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginBottom: 8,
  },
  fieldLabel: {
    fontSize: 13,
    fontFamily: DF_FONTS.bold,
    color: DF_COLORS.inkMuted,
  },
  switchContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: DF_COLORS.surface,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: DF_COLORS.border,
    paddingHorizontal: 18,
    paddingVertical: 11,
  },
  termOption: {
    paddingHorizontal: 14,
    paddingVertical: 5,
    borderRadius: 10,
  },
  termOptionActive: {
    backgroundColor: DF_COLORS.accentTint,
  },
  termText: {
    fontSize: 17,
    fontFamily: DF_FONTS.extraBold,
    color: DF_COLORS.inkMuted,
  },
  termTextActive: {
    color: DF_COLORS.accent,
  },
  switchTrack: {
    width: 72,
    height: 34,
    borderRadius: 17,
    padding: 4,
    justifyContent: 'center',
  },
  switchThumb: {
    width: 26,
    height: 26,
    borderRadius: 13,
    backgroundColor: DF_COLORS.white,
  },
  inputFloatingLabel: {
    fontSize: 12,
    fontFamily: DF_FONTS.bold,
    color: DF_COLORS.inkMuted,
    marginBottom: 5,
  },
  input: {
    backgroundColor: DF_COLORS.surface,
    borderWidth: 1,
    borderColor: DF_COLORS.border,
    borderRadius: 14,
    paddingHorizontal: 14,
    paddingVertical: 12,
    fontSize: 15,
    fontFamily: DF_FONTS.bold,
    color: DF_COLORS.ink,
  },
  submitBtn: {
    marginTop: 6,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
    backgroundColor: DF_COLORS.accent,
    borderRadius: 16,
    paddingVertical: 15,
  },
  submitText: {
    fontSize: 16,
    fontFamily: DF_FONTS.extraBold,
    color: DF_COLORS.white,
  },
  serverFooter: {
    marginTop: 18,
    borderTopWidth: 1,
    borderTopColor: DF_COLORS.borderSoft,
    paddingTop: 12,
  },
  serverToggle: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  serverToggleText: {
    flex: 1,
    fontSize: 12,
    fontFamily: DF_FONTS.bold,
    color: DF_COLORS.inkMuted,
  },
  serverEditor: {
    marginTop: 8,
    flexDirection: 'row',
    gap: 8,
  },
  serverInput: {
    flex: 1,
    backgroundColor: DF_COLORS.surface,
    borderWidth: 1,
    borderColor: DF_COLORS.borderStrong,
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 8,
    fontSize: 13,
    fontFamily: DF_FONTS.bold,
    color: DF_COLORS.ink,
  },
  serverTestBtn: {
    backgroundColor: DF_COLORS.surfaceAlt,
    borderRadius: 10,
    paddingHorizontal: 14,
    justifyContent: 'center',
  },
  serverTestText: {
    fontSize: 12,
    fontFamily: DF_FONTS.extraBold,
    color: DF_COLORS.ink,
  },
});
