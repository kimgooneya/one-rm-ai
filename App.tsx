import { BarlowCondensed_600SemiBold } from '@expo-google-fonts/barlow-condensed/600SemiBold';
import { BarlowCondensed_700Bold } from '@expo-google-fonts/barlow-condensed/700Bold';
import { useFonts } from 'expo-font';
import { StatusBar } from 'expo-status-bar';
import React, { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Appearance, BackHandler, KeyboardAvoidingView, Platform, Pressable, Text, View, useColorScheme } from 'react-native';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import { CheckInScreen } from './src/screens/CheckInScreen';
import { FormCheckScreen } from './src/screens/FormCheckScreen';
import { FinishScreen } from './src/screens/FinishScreen';
import { HistoryScreen, HistoryView } from './src/screens/HistoryScreen';
import { HomeScreen } from './src/screens/HomeScreen';
import { ProfileScreen } from './src/screens/ProfileScreen';
import { ProgramsScreen } from './src/screens/ProgramsScreen';
import { ProgramEditScreen } from './src/screens/ProgramEditScreen';
import { SessionEditScreen } from './src/screens/SessionEditScreen';
import { SessionScreen } from './src/screens/SessionScreen';
import { SettingsScreen } from './src/screens/SettingsScreen';
import { StatsScreen } from './src/screens/StatsScreen';
import { WelcomeScreen } from './src/screens/WelcomeScreen';
import { WorkoutScreen } from './src/screens/WorkoutScreen';
import { LoadFailed, StorageNotice } from './src/components/StorageNotice';
import { Icon, IconName, Num, useNow } from './src/components/ui';
import { isPaused, sessionDurationSec } from './src/lib/duration';
import { fmtDuration } from './src/lib/format';
import { restEndsAt, restState, restTargetOf } from './src/lib/rest';
import { syncRestActivity } from './src/lib/restActivity';
import { scheduleRestNotification } from './src/lib/restNotification';
import { StoreProvider, useStore } from './src/store';
import { ThemeName, applyTheme, c, themed } from './src/theme';
import type { Session } from './src/types';

type Tab = 'home' | 'programs' | 'history' | 'stats' | 'settings';
type Route =
  | { name: 'tabs' }
  | { name: 'checkin' }
  | { name: 'workout' }
  | { name: 'finish' }
  | { name: 'session'; id: string }
  | { name: 'edit'; id: string }
  | { name: 'profile' }
  | { name: 'formcheck' }
  | { name: 'program'; id: string | null };

const TABS: [Tab, string, IconName][] = [
  ['home', '홈', 'home'],
  ['programs', '프로그램', 'barbell'],
  ['history', '기록', 'calendar'],
  ['stats', '통계', 'stats-chart'],
  ['settings', '설정', 'settings-sharp'],
];

/** 다른 탭을 보는 동안에도 진행 중인 운동으로 바로 돌아갈 수 있게 하는 막대 */
function ActiveBar({ session, onPress }: { session: Session; onPress: () => void }) {
  const now = useNow(1000);
  return (
    <Pressable accessibilityRole="button" accessibilityLabel="진행 중인 운동으로 돌아가기" onPress={onPress} style={st.activeBar}>
      <Text style={st.activeText}>{isPaused(session) ? '일시 중지한 운동' : '진행 중인 운동'}</Text>
      <Num bold style={{ color: c.ink, fontSize: 24, flex: 1 }}>
        {fmtDuration(sessionDurationSec(session, now))}
      </Num>
      <Text style={st.activeText}>이어서 기록</Text>
      <Icon name="chevron-forward" size={16} color={c.ink} />
    </Pressable>
  );
}

function Root() {
  const { ready, loadFailed, active, settings, exerciseName } = useStore();
  // 숫자 전용 글꼴. 불러오지 못해도 시스템 글꼴로 계속 쓸 수 있게 오류는 막지 않는다
  const [fontsLoaded, fontError] = useFonts({ BarlowCondensed_600SemiBold, BarlowCondensed_700Bold });
  const [tab, setTab] = useState<Tab>('home');
  const [route, setRoute] = useState<Route>({ name: 'tabs' });
  // 기록 상세를 보고 돌아왔을 때 보던 달이 그대로 있도록 여기서 들고 있는다. null이면 이번 달
  const [historyView, setHistoryView] = useState<HistoryView | null>(null);
  const toTabs = () => setRoute({ name: 'tabs' });
  // 기록 수정 화면과 프로그램 수정 화면의 나가기 동작. 고친 내용이 있으면 버릴지 묻는 것까지 그 화면이 정한다
  const editBack = useRef<(() => void) | null>(null);

  // 안드로이드 뒤로 가기 버튼
  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      if (route.name === 'finish') setRoute({ name: 'workout' });
      else if (route.name === 'edit' || route.name === 'program') editBack.current?.();
      else if (route.name !== 'tabs') toTabs();
      else if (tab !== 'home') setTab('home');
      else return false;
      return true;
    });
    return () => sub.remove();
  }, [route.name, tab]);

  // 휴식이 끝나는 시각에 로컬 알림을 예약해 둔다. 다른 앱을 보거나 화면이 잠겨 있어도 울리게 하려는 것이다.
  // 같은 시각까지 줄어드는 실시간 현황(다이내믹 아일랜드, 잠금 화면)도 함께 띄운다.
  // 세트를 완료하거나 휴식 시간을 바꾸면 다시 맞추고, 휴식 중지를 누르거나 운동을 끝내면 거둔다
  const restEnd = restEndsAt(active, settings);
  const rest = active ? restState(active, 0) : null;
  // 묶음의 한 바퀴 뒤에는 묶은 운동을 모두 적는다
  const ids = rest?.exerciseIds ?? [];
  const name = ids.map(exerciseName).join(' + ');
  useEffect(() => {
    if (!ready) return;
    const detail = `휴식 ${fmtDuration(restTargetOf(settings, ids))}`;
    scheduleRestNotification(restEnd, name ? `${name} · ${detail}` : '');
    syncRestActivity(
      restEnd != null && rest?.since != null && name ? { startedAt: rest.since, endsAt: restEnd, name, detail } : null,
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready, restEnd, name]);

  // 불러오지 못한 것을 빈 앱으로 보여 주면 첫 실행 화면이 설정을 덮는다
  if (loadFailed) return <LoadFailed />;

  if (!ready || (!fontsLoaded && !fontError)) {
    return (
      <View style={[st.fill, { alignItems: 'center', justifyContent: 'center' }]}>
        <ActivityIndicator color={c.text} />
      </View>
    );
  }

  const openSession = (id: string) => setRoute({ name: 'session', id });
  const needsActive = route.name === 'workout' || route.name === 'finish';

  let body: React.ReactNode;
  if (!settings.onboarded) {
    // 처음 설치했을 때 한 번. 쓰던 기기는 store가 불러올 때 건너뛰게 해 둔다
    body = <WelcomeScreen />;
  } else if (route.name === 'checkin') {
    body = <CheckInScreen onStarted={() => setRoute({ name: 'workout' })} onCancel={toTabs} />;
  } else if (route.name === 'workout' && active) {
    body = <WorkoutScreen onFinish={() => setRoute({ name: 'finish' })} onBack={toTabs} onDiscarded={toTabs} />;
  } else if (route.name === 'finish' && active) {
    body = <FinishScreen onSaved={openSession} onBack={() => setRoute({ name: 'workout' })} />;
  } else if (route.name === 'session') {
    body = (
      <SessionScreen
        id={route.id}
        onBack={toTabs}
        onEdit={() => setRoute({ name: 'edit', id: route.id })}
        onOpenProgram={(id) => setRoute({ name: 'program', id })}
      />
    );
  } else if (route.name === 'edit') {
    body = <SessionEditScreen id={route.id} onDone={() => openSession(route.id)} backRef={editBack} />;
  } else if (route.name === 'profile') {
    body = <ProfileScreen onBack={toTabs} />;
  } else if (route.name === 'formcheck') {
    body = <FormCheckScreen onBack={toTabs} />;
  } else if (route.name === 'program') {
    // 기록 상세에서 열었어도 끝나면 프로그램 탭으로 간다. 만든 프로그램이 거기 있다
    body = (
      <ProgramEditScreen
        key={route.id ?? 'new'}
        id={route.id}
        onDone={() => {
          setTab('programs');
          toTabs();
        }}
        backRef={editBack}
      />
    );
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
          {tab === 'programs' && <ProgramsScreen onOpenProgram={(id) => setRoute({ name: 'program', id })} />}
          {tab === 'history' && <HistoryScreen view={historyView} onViewChange={setHistoryView} onOpenSession={openSession} />}
          {tab === 'stats' && <StatsScreen />}
          {tab === 'settings' && <SettingsScreen onOpenProfile={() => setRoute({ name: 'profile' })} onOpenFormCheck={() => setRoute({ name: 'formcheck' })} />}
        </View>
        {active && tab !== 'home' && <ActiveBar session={active} onPress={() => setRoute({ name: 'workout' })} />}
        <View style={st.tabBar}>
          {TABS.map(([key, label, icon]) => (
            <Pressable
              key={key}
              accessibilityRole="tab"
              accessibilityLabel={`${label} 탭`}
              accessibilityState={{ selected: tab === key && !needsActive }}
              onPress={() => {
                setTab(key);
                toTabs();
              }}
              style={[st.tabBtn, tab === key && { borderColor: c.text }]}
            >
              <Icon name={icon} size={22} color={tab === key ? c.text : c.faint} />
              <Text style={[st.tabText, tab === key && { color: c.text }]}>{label}</Text>
            </Pressable>
          ))}
        </View>
      </View>
    );
  }

  return (
    <KeyboardAvoidingView style={st.fill} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <StorageNotice />
      {body}
    </KeyboardAvoidingView>
  );
}

/**
 * 설정의 테마를 색에 반영한다. 여기서 색을 바꾼 뒤 아래 화면을 그리므로 화면은 c를 그대로 읽으면 된다.
 * 설정이 바뀌면 이 컴포넌트부터 다시 그려져 모든 화면이 새 색을 읽는다
 */
function Themed() {
  const { settings } = useStore();
  const system = useColorScheme();
  const setting = settings.theme ?? 'dark';
  const theme: ThemeName = setting === 'system' ? (system === 'light' ? 'light' : 'dark') : setting;
  applyTheme(theme);

  // 키보드와 시스템 창도 같은 모드로 뜨게 한다. 웹에는 이 함수가 없다
  useEffect(() => {
    if (Platform.OS !== 'web') Appearance.setColorScheme(setting === 'system' ? 'unspecified' : setting);
  }, [setting]);

  return (
    <SafeAreaView style={[st.fill, { backgroundColor: c.bg }]}>
      <StatusBar style={theme === 'light' ? 'dark' : 'light'} />
      <Root />
    </SafeAreaView>
  );
}

export default function App() {
  return (
    <SafeAreaProvider>
      <StoreProvider>
        <Themed />
      </StoreProvider>
    </SafeAreaProvider>
  );
}

const st = themed(() => ({
  fill: { flex: 1 },
  tabBar: { flexDirection: 'row', borderTopWidth: 1, borderColor: c.border, backgroundColor: c.bg },
  // 선택한 탭은 위쪽 초크 줄로 표시한다
  tabBtn: {
    flex: 1,
    minHeight: 56,
    gap: 3,
    alignItems: 'center',
    justifyContent: 'center',
    borderTopWidth: 2,
    borderColor: 'transparent',
    marginTop: -1,
  },
  tabText: { color: c.faint, fontSize: 11, fontWeight: '700' },
  activeBar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    minHeight: 48,
    paddingHorizontal: 16,
    backgroundColor: c.text,
  },
  activeText: { color: c.ink, fontSize: 14, fontWeight: '800' },
}));
