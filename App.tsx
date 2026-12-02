import React from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { AppShell } from './src/AppShell';

interface ErrorBoundaryState {
  error: Error | null;
}

class RootErrorBoundary extends React.Component<
  { children: React.ReactNode },
  ErrorBoundaryState
> {
  state: ErrorBoundaryState = { error: null };

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return { error };
  }

  render() {
    if (this.state.error) {
      return (
        <View style={styles.errRoot}>
          <ScrollView contentContainerStyle={styles.errCard}>
            <Text style={styles.errTitle}>RisuGlass 시작 오류</Text>
            <Text style={styles.errMsg} selectable>
              {this.state.error.name}: {this.state.error.message}
            </Text>
            {this.state.error.stack ? (
              <Text style={styles.errStack} selectable>
                {this.state.error.stack}
              </Text>
            ) : null}
          </ScrollView>
        </View>
      );
    }
    return this.props.children;
  }
}

export default function App() {
  return (
    <RootErrorBoundary>
      <SafeAreaProvider>
        <AppShell />
      </SafeAreaProvider>
    </RootErrorBoundary>
  );
}

const styles = StyleSheet.create({
  errRoot: {
    flex: 1,
    backgroundColor: '#0D1730',
    padding: 24,
    paddingTop: 64,
  },
  errCard: {
    backgroundColor: 'rgba(255,255,255,0.1)',
    borderRadius: 20,
    padding: 20,
    gap: 10,
  },
  errTitle: {
    color: '#FB7185',
    fontSize: 20,
    fontWeight: '800',
  },
  errMsg: {
    color: '#F4F7FF',
    fontSize: 15,
    fontWeight: '600',
  },
  errStack: {
    color: 'rgba(235,242,255,0.72)',
    fontSize: 12,
  },
});
