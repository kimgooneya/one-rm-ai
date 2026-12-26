import React, { useState } from 'react';
import { Pressable, ScrollView, Text, View } from 'react-native';
import { Chip, Icon, Label, Num, Sheet, Title, confirm, notify, s } from '../components/ui';
import { DurationWheels, StepWheels } from '../components/Wheel';
import { BAR_WEIGHT_MAX } from '../components/WorkoutSheets';
import { exportCsv, pickBackup } from '../lib/backup';
import { sessionsToCsv } from '../lib/csv';
import { fmtDuration, fmtNum } from '../lib/format';
import { weightStepFor } from '../lib/plan';
import { PLATE_OPTIONS, defaultBarbell, withPlateToggled, withoutBarWeights } from '../lib/plates';
import { poseVideoAvailable } from '../lib/poseVideo';
import { dateKeyOf, fmtDateKey, latestBody } from '../lib/profile';
import { withDefaultRestTarget } from '../lib/rest';
import { useBackupExport } from '../lib/useBackupExport';
import { useStore } from '../store';
import { c, themed } from '../theme';
import { ThemeSetting } from '../types';

const THEMES: [ThemeSetting, string][] = [
  ['dark', '어둡게'],
  ['light', '밝게'],
  ['system', '기기 설정'],
];

export function SettingsScreen(props: { onOpenProfile: () => void; onOpenFormCheck: () => void }) {
  const { settings, setSettings, sessions, unreadable, restoreBackup, active, exerciseById, exerciseName } = useStore();
  const exportAll = useBackupExport();
  const [busy, setBusy] = useState(false);
  const bodyWeight = latestBody(settings.bodyLog, 'weight');
  const [sheet, setSheet] = useState<'step' | 'bar' | 'rest' | null>(null);
  const step = weightStepFor(settings);
  const barbell = defaultBarbell(settings);

  const closeSheet = () => setSheet(null);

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

      <Group>
      <Row label="프로필" onPress={props.onOpenProfile}>
        <Text style={s.sub}>
          체중 <Num style={st.value}>{bodyWeight != null ? fmtNum(bodyWeight, 2) : '-'}</Num>
          {bodyWeight != null ? ` ${settings.unit}` : ''}
        </Text>
      </Row>
      </Group>

      <Group title="운동">
      <Row label="무게 단위">
        <View style={st.choices}>
          {(['kg', 'lb'] as const).map((u) => (
            <Chip
              key={u}
              label={u}
              active={settings.unit === u}
              onPress={() => {
                if (u === settings.unit) return;
                setSettings({ ...withoutBarWeights(settings), unit: u, weightStep: undefined });
              }}
            />
          ))}
        </View>
      </Row>
      <Row label="기본 증량 폭" onPress={() => setSheet('step')}>
        <Text style={s.sub}>
          <Num style={st.value}>{fmtNum(step, 2)}</Num> {settings.unit}
        </Text>
      </Row>
      <Row label="바와 원판" onPress={() => setSheet('bar')}>
        <Text style={s.sub}>
          바 <Num style={st.value}>{fmtNum(barbell.weight, 2)}</Num> {settings.unit}
        </Text>
      </Row>
      <Row label="기본 휴식 시간" onPress={() => setSheet('rest')}>
        <Num style={st.value}>{fmtDuration(settings.restTargetSec)}</Num>
      </Row>
      </Group>

      <Group title="화면">
      <Row label="테마">
        <View style={st.choices}>
          {THEMES.map(([key, label]) => (
            <Chip
              key={key}
              label={label}
              active={(settings.theme ?? 'dark') === key}
              onPress={() => setSettings({ ...settings, theme: key })}
            />
          ))}
        </View>
      </Row>
      </Group>

      {poseVideoAvailable && (
        <Group title="시험 기능">
          <Row label="자세 분석" onPress={props.onOpenFormCheck} />
        </Group>
      )}

      <Group title="백업" right={`기록 ${sessions.length}개`}>
      <Row label="기록 내보내기" disabled={busy} onPress={() => run(exportAll)}>
        {settings.lastBackupAt != null ? (
          <Text style={s.sub}>
            내보낸 날 <Num style={st.value}>{fmtDateKey(dateKeyOf(settings.lastBackupAt))}</Num>
          </Text>
        ) : (
          <Text style={s.sub}>내보낸 적 없음</Text>
        )}
      </Row>
      <Row label="백업 파일에서 가져오기" disabled={busy || !!active} onPress={onImport} />
      <Row
        label="CSV로 내보내기"
        disabled={busy || sessions.length === 0}
        onPress={() => run(() => exportCsv(sessionsToCsv(sessions, settings.unit, exerciseById, exerciseName)))}
      />
      </Group>
      <Text style={[s.hint, { marginTop: 12, lineHeight: 18 }]}>
        기록은 이 기기에만 저장됩니다. 앱을 지우거나 기기를 바꾸면 사라지므로 주기적으로 파일로 내보내 두세요.
        내보낸 파일을 실제로 저장했는지는 앱이 알 수 없습니다. CSV는 표 계산 앱에서 보는 용도이고 다시 가져올 수 없습니다.
        {unreadable > 0 ? ` 읽지 못한 기록 ${unreadable}개는 내보낸 파일에 들어가지 않습니다.` : ''}
        {active ? ' 가져오기는 진행 중인 운동을 끝낸 뒤에 할 수 있습니다.' : ''}
      </Text>

      <Sheet visible={sheet === 'step'} onClose={closeSheet} title="기본 증량 폭">
        <StepWheels
          key={settings.unit}
          label="기본 증량 폭"
          unit={settings.unit}
          value={step}
          onChange={(v) => setSettings({ ...settings, weightStep: v })}
        />
        <Text style={st.about}>
          프로그램에서 따로 정하지 않은 운동은 이 증량 폭을 씁니다. 지난번 그 세트를 실패 없이 계획한 횟수만큼 하고 목표 RPE를
          넘지 않았을 때만 지난번 무게에 이만큼 더하고, 아니면 같은 무게로 갑니다. 프로그램으로 시작하면 이 무게가 미리 채워지고,
          그 밖에는 다음에 할 세트 아래에 추천 무게로 나옵니다.
        </Text>
      </Sheet>

      <Sheet visible={sheet === 'bar'} onClose={closeSheet} title="바와 원판">
        <Label>기본 바 무게</Label>
        <StepWheels
          key={settings.unit}
          label="기본 바 무게"
          unit={settings.unit}
          value={barbell.weight}
          max={BAR_WEIGHT_MAX}
          onChange={(v) => setSettings({ ...settings, barWeight: v })}
        />
        <Label style={{ marginTop: 20 }}>가진 원판 ({settings.unit})</Label>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
          {PLATE_OPTIONS[settings.unit].map((p) => (
            <Chip
              key={p}
              label={String(p)}
              a11y={`원판 ${p}${settings.unit}`}
              active={barbell.plates.includes(p)}
              onPress={() => setSettings(withPlateToggled(settings, p))}
            />
          ))}
        </View>
        <Text style={st.about}>
          운동 중에 바벨 운동의 무게를 고르면 한쪽에 끼울 원판을 여기서 고른 크기로 계산해 보여 줍니다. 워밍업 세트의 무게도 이
          원판으로 맞춥니다. 바 무게가 다른 운동은 운동 중 화면의 운동 옵션에서 따로 정합니다.
        </Text>
      </Sheet>

      <Sheet visible={sheet === 'rest'} onClose={closeSheet} title="기본 휴식 시간">
        <DurationWheels
          label="기본 휴식 시간"
          value={settings.restTargetSec}
          onChange={(sec) => setSettings(withDefaultRestTarget(settings, sec))}
        />
        <Text style={st.about}>
          세트를 완료하면 이 시간에서 줄어드는 휴식 타이머가 뜨고, 0:00이 되면 알람이 울립니다. 운동마다 다르게 하려면 휴식
          타이머나 운동 옵션에서 바꿉니다. 따로 바꾸지 않은 운동은 이 시간을 씁니다.
        </Text>
      </Sheet>
    </ScrollView>
  );
}

/**
 * 설정 묶음: 이름, 그 아래 굵은 초크 줄, 가는 괘선으로 나뉜 줄들.
 * 묶음의 끝에는 줄을 긋지 않고 여백으로 다음 묶음과 띄운다.
 */
function Group(props: { title?: string; right?: string; children: React.ReactNode }) {
  return (
    <View style={[st.group, !props.title && { marginTop: 16 }]}>
      {!!props.title && (
        <View style={st.groupHead}>
          <Text style={st.groupTitle}>{props.title}</Text>
          {!!props.right && <Text style={s.hint}>{props.right}</Text>}
        </View>
      )}
      <View style={s.headRule} />
      {React.Children.toArray(props.children).map((child, i) => (
        <View key={i} style={i > 0 && st.divider}>
          {child}
        </View>
      ))}
    </View>
  );
}

/**
 * 설정 한 줄: 왼쪽에 이름, 오른쪽에 지금 값이나 고르는 버튼.
 * onPress가 있으면 줄 전체가 눌리고 오른쪽 끝에 화살표가 붙는다.
 */
function Row(props: { label: string; onPress?: () => void; disabled?: boolean; children?: React.ReactNode }) {
  const inner = (
    <>
      <Text style={st.label} numberOfLines={1}>
        {props.label}
      </Text>
      {props.children}
      {props.onPress && <Icon name="chevron-forward" size={18} color={c.faint} />}
    </>
  );
  if (!props.onPress) return <View style={st.row}>{inner}</View>;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={props.label}
      accessibilityState={{ disabled: !!props.disabled }}
      disabled={props.disabled}
      onPress={props.onPress}
      style={({ pressed }) => [st.row, pressed && { opacity: 0.6 }, props.disabled && { opacity: 0.35 }]}
    >
      {inner}
    </Pressable>
  );
}

const st = themed(() => ({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    minHeight: 56,
  },
  group: { marginTop: 36 },
  groupHead: { flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between' },
  groupTitle: { color: c.text, fontSize: 22, fontWeight: '900', letterSpacing: -0.4 },
  divider: { borderTopWidth: 1, borderColor: c.border },
  label: { flex: 1, minWidth: 0, color: c.text, fontSize: 16, fontWeight: '700' },
  value: { fontSize: 20, color: c.text },
  choices: { flexDirection: 'row', gap: 6 },
  about: { color: c.sub, fontSize: 13, lineHeight: 20, marginTop: 20 },
}));
