import React, { useEffect, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import { StatusBar } from 'expo-status-bar';
import {
  Nunito_600SemiBold,
  Nunito_700Bold,
  Nunito_800ExtraBold,
  useFonts,
} from '@expo-google-fonts/nunito';
import { DF_COLORS } from './src/theme';
import type { AuthSession } from './src/types';
import { loadSession } from './src/lib/storage';
import { LoginScreen } from './src/screens/LoginScreen';
import { TabletShell } from './src/screens/TabletShell';

export default function App() {
  const [fontsLoaded] = useFonts({
    Nunito_600SemiBold,
    Nunito_700Bold,
    Nunito_800ExtraBold,
  });
  const [booting, setBooting] = useState(true);
  const [session, setSession] = useState<AuthSession | null>(null);
  const [expiryNotice, setExpiryNotice] = useState<string | null>(null);

  useEffect(() => {
    void loadSession()
      .then(setSession)
      .finally(() => setBooting(false));
  }, []);

  const handleSessionChange = (next: AuthSession | null, notice?: string) => {
    setSession(next);
    setExpiryNotice(notice ?? null);
  };

  return (
    <SafeAreaProvider>
      <SafeAreaView style={styles.container}>
        <StatusBar style="dark" />
        {booting || !fontsLoaded ? (
          <View style={styles.center}>
            <Text style={styles.bootText}>Cargando Donde Flor POS Tablet...</Text>
          </View>
        ) : session ? (
          <TabletShell session={session} onSessionChange={handleSessionChange} />
        ) : (
          <LoginScreen
            expiryNotice={expiryNotice}
            onSignedIn={(s) => handleSessionChange(s, undefined)}
          />
        )}
      </SafeAreaView>
    </SafeAreaProvider>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: DF_COLORS.base,
  },
  center: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
  },
  bootText: {
    fontSize: 16,
    fontWeight: '700',
    color: DF_COLORS.inkMuted,
  },
});
