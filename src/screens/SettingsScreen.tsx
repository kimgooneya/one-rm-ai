import React, { useState } from 'react';
import { Pressable, ScrollView, Text, View } from 'react-native';
import { Button, Chip, Icon, Num, SectionTitle, Stepper, Title, UnitInput, confirm, notify, s } from '../components/ui';
import { exportBackup, pickBackup } from '../lib/backup';
import { fmtDuration, fmtNum } from '../lib/format';
import { MIN_WEIGHT_STEP, isValidWeightStep, weightStepFor } from '../lib/plan';
import { latestBody } from '../lib/profile';
import { REST_STEP, withDefaultRestTarget } from '../lib/rest';
import { useStore } from '../store';
import { c, themed } from '../theme';
import { ThemeSetting } from '../types';

const THEMES: [ThemeSetting, string][] = [
  ['dark', '어둡게'],
  ['light', '밝게'],
  ['system', '기기 설정'],
];

export function SettingsScreen(props: { onOpenProfile: () => void }) {
  const { settings, setSettings, sessions, buildBackup, restoreBackup, active } = useStore();
  const [busy, setBusy] = useState(false);
  const bodyWeight = latestBody(settings.bodyLog, 'weight');
  // 적는 중인 증량 폭. 쓸 수 있는 값일 때만 저장한다
  const [stepDraft, setStepDraft] = useState<number | null>(weightStepFor(settings));

  const run = async (fn: () => Promise<void>) => {
    setBusy(true);
    try {
      await fn();
    } catch (e) {
      notify('실패', e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };

  const onImport = () =>
    run(async () => {
      const data = await pickBackup();
      if (!data) return;
      confirm(
        '기록 가져오기',
        `백업 파일의 운동 기록 ${data.sessions.length}개로 교체합니다. 지금 이 기기에 저장된 기록 ${sessions.length}개는 삭제됩니다.`,
        '교체',
        () => run(() => restoreBackup(data).then(() => notify('완료', `운동 기록 ${data.sessions.length}개를 가져왔습니다.`))),
      );
    });

  return (
    <ScrollView contentContainerStyle={{ padding: 16, paddingBottom: 32 }}>
      <Title>설정</Title>

      <Pressable
        accessibilityRole="button"
        accessibilityLabel="프로필"
        onPress={props.onOpenProfile}
        style={({ pressed }) => [st.link, pressed && { opacity: 0.6 }]}
      >
        <Text style={[s.text, { flex: 1, fontWeight: '700' }]}>프로필</Text>
        <Text style={s.sub}>
          체중{' '}
          <Num style={{ fontSize: 18, color: c.text }}>{bodyWeight != null ? fmtNum(bodyWeight, 2) : '-'}</Num>
          {bodyWeight != null ? ` ${settings.unit}` : ''}
        </Text>
        <Icon name="chevron-forward" size={18} color={c.faint} />
      </Pressable>

      <SectionTitle>무게 단위</SectionTitle>
      <Text style={[s.sub, { marginBottom: 12 }]}>표시 단위만 바뀝니다. 이미 입력한 숫자는 환산되지 않습니다.</Text>
      <View style={[s.row, { gap: 8 }]}>
        {(['kg', 'lb'] as const).map((u) => (
          <Chip key={u} label={u} active={settings.unit === u} onPress={() => {
              if (u === settings.unit) return;
              const next = { ...settings, unit: u, weightStep: undefined };
              setSettings(next);
              setStepDraft(weightStepFor(next));
            }}
          />
        ))}
      </View>

      <SectionTitle>증량 폭</SectionTitle>
      <Text style={[s.sub, { marginBottom: 12 }]}>
        운동 중 다음에 할 세트 아래에 지난번 무게에 이만큼 더한 추천 무게가 나옵니다. 지난번 그 세트를 실패 없이 계획한
        횟수만큼 했을 때만 올리고, 아니면 같은 무게를 추천합니다. 추천을 누르지 않으면 적어 둔 무게를 그대로 씁니다.
      </Text>
      <UnitInput
        key={settings.unit}
        label="증량 폭"
        unit={settings.unit}
        value={stepDraft}
        onChange={(v) => {
          setStepDraft(v);
          if (isValidWeightStep(v)) setSettings({ ...settings, weightStep: v });
        }}
      />
      <Text style={[s.hint, { marginTop: 10 }, !isValidWeightStep(stepDraft) && { color: c.warn }]}>
        {isValidWeightStep(stepDraft)
          ? `${MIN_WEIGHT_STEP}${settings.unit}부터 직접 적을 수 있습니다.`
          : `${MIN_WEIGHT_STEP}${settings.unit} 이상으로 적어 주세요. 지금은 ${fmtNum(weightStepFor(settings), 2)}${settings.unit}을 씁니다.`}
      </Text>

      <SectionTitle>화면 테마</SectionTitle>
      <View style={[s.row, { gap: 8 }]}>
        {THEMES.map(([key, label]) => (
          <Chip
            key={key}
            label={label}
            active={(settings.theme ?? 'dark') === key}
            onPress={() => setSettings({ ...settings, theme: key })}
          />
        ))}
      </View>

      <SectionTitle>기본 휴식 시간</SectionTitle>
      <Text style={[s.sub, { marginBottom: 12 }]}>
        세트를 완료하면 이 시간에서 줄어드는 휴식 타이머가 뜨고, 0:00이 되면 알람이 울립니다. 다른 앱을 보고 있거나 화면이
        꺼져 있으면 알림으로 알려 줍니다. 운동마다 다르게 하려면 휴식 타이머나 운동 옵션에서 30초씩 늘리거나 줄입니다. 따로
        바꾸지 않은 운동은 이 시간을 씁니다.
      </Text>
      <View style={{ alignSelf: 'flex-start' }}>
        <Stepper
          label="기본 휴식 시간"
          step="30초"
          value={fmtDuration(settings.restTargetSec)}
          onMinus={() => setSettings(withDefaultRestTarget(settings, settings.restTargetSec - REST_STEP))}
          onPlus={() => setSettings(withDefaultRestTarget(settings, settings.restTargetSec + REST_STEP))}
        />
      </View>

      <SectionTitle right={`기록 ${sessions.length}개`}>백업</SectionTitle>
      <Text style={[s.sub, { marginBottom: 12 }]}>
        기록은 이 기기에만 저장됩니다. 앱을 지우거나 기기를 바꾸면 사라지므로 주기적으로 파일로 내보내 두세요.
      </Text>
      <Button label="기록 내보내기" kind="secondary" disabled={busy} onPress={() => run(() => exportBackup(buildBackup()))} />
      <Button
        label="백업 파일에서 가져오기"
        kind="secondary"
        disabled={busy || !!active}
        style={{ marginTop: 8 }}
        onPress={onImport}
      />
      {!!active && <Text style={[s.sub, { marginTop: 8 }]}>진행 중인 운동을 끝낸 뒤에 가져올 수 있습니다.</Text>}
    </ScrollView>
  );
}

const st = themed(() => ({
  // 다른 화면으로 들어가는 줄
  link: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    minHeight: 52,
    marginTop: 16,
    borderTopWidth: 1,
    borderBottomWidth: 1,
    borderColor: c.border,
  },
}));
