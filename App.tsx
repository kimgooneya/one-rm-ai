import { StatusBar } from 'expo-status-bar';
import React, { useEffect, useState } from 'react';
import { ActivityIndicator, BackHandler, KeyboardAvoidingView, Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import { CheckInScreen } from './src/screens/CheckInScreen';
import { FinishScreen } from './src/screens/FinishScreen';
import { HistoryScreen } from './src/screens/HistoryScreen';
import { HomeScreen } from './src/screens/HomeScreen';
import { SessionScreen } from './src/screens/SessionScreen';
import { SettingsScreen } from './src/screens/SettingsScreen';
import { StatsScreen } from './src/screens/StatsScreen';
import { WorkoutScreen } from './src/screens/WorkoutScreen';
import { StoreProvider, useStore } from './src/store';
import { c } from './src/theme';

type Tab = 'home' | 'history' | 'stats' | 'settings';
type Route =
  | { name: 'tabs' }
  | { name: 'checkin' }
  | { name: 'workout' }
  | { name: 'finish' }
  | { name: 'session'; id: string };

const TABS: [Tab, string][] = [
  ['home', '홈'],
  ['history', '기록'],
  ['stats', '통계'],
  ['settings', '설정'],
];

function Root() {
  const { ready, active } = useStore();
  const [tab, setTab] = useState<Tab>('home');
  const [route, setRoute] = useState<Route>({ name: 'tabs' });
  const toTabs = () => setRoute({ name: 'tabs' });

  // 안드로이드 뒤로 가기 버튼
  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      if (route.name === 'finish') setRoute({ name: 'workout' });
      else if (route.name !== 'tabs') toTabs();
      else if (tab !== 'home') setTab('home');
      else return false;
      return true;
    });
    return () => sub.remove();
  }, [route.name, tab]);

  if (!ready) {
    return (
      <View style={[st.fill, { alignItems: 'center', justifyContent: 'center' }]}>
        <ActivityIndicator color={c.accent} />
      </View>
    );
  }

  const openSession = (id: string) => setRoute({ name: 'session', id });
  const needsActive = route.name === 'workout' || route.name === 'finish';

  let body: React.ReactNode;
  if (route.name === 'checkin') {
    body = <CheckInScreen onStarted={() => setRoute({ name: 'workout' })} onCancel={toTabs} />;
  } else if (route.name === 'workout' && active) {
    body = <WorkoutScreen onFinish={() => setRoute({ name: 'finish' })} onBack={toTabs} onDiscarded={toTabs} />;
  } else if (route.name === 'finish' && active) {
    body = <FinishScreen onSaved={openSession} onBack={() => setRoute({ name: 'workout' })} />;
  } else if (route.name === 'session') {
    body = <SessionScreen id={route.id} onBack={toTabs} />;
  } else {
    body = (
      <View style={st.fill}>
        <View style={st.fill}>
          {tab === 'home' && (
            <HomeScreen
              onStart={() => setRoute({ name: 'checkin' })}
              onResume={() => setRoute({ name: 'workout' })}
              onOpenSession={openSession}
            />
          )}
          {tab === 'history' && <HistoryScreen onOpenSession={openSession} />}
          {tab === 'stats' && <StatsScreen />}
          {tab === 'settings' && <SettingsScreen />}
        </View>
        <View style={st.tabBar}>
          {TABS.map(([key, label]) => (
            <Pressable
              key={key}
              accessibilityRole="tab"
              accessibilityLabel={`${label} 탭`}
              accessibilityState={{ selected: tab === key && !needsActive }}
              onPress={() => {
                setTab(key);
                toTabs();
              }}
              style={st.tabBtn}
            >
              <Text style={[st.tabText, tab === key && { color: c.accent }]}>{label}</Text>
            </Pressable>
          ))}
        </View>
      </View>
    );
  }

  return (
    <KeyboardAvoidingView style={st.fill} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      {body}
    </KeyboardAvoidingView>
  );
}

export default function App() {
  return (
    <SafeAreaProvider>
      <StoreProvider>
        <SafeAreaView style={[st.fill, { backgroundColor: c.bg }]}>
          <StatusBar style="light" />
          <Root />
        </SafeAreaView>
      </StoreProvider>
    </SafeAreaProvider>
  );
}

const st = StyleSheet.create({
  fill: { flex: 1 },
  tabBar: { flexDirection: 'row', borderTopWidth: 1, borderColor: c.border, backgroundColor: c.card },
  tabBtn: { flex: 1, minHeight: 52, alignItems: 'center', justifyContent: 'center' },
  tabText: { color: c.sub, fontSize: 14, fontWeight: '700' },
});
