import React, { useState } from 'react';
import { ScrollView, Text, View } from 'react-native';
import { Button, Card, Chip, Title, confirm, notify, s } from '../components/ui';
import { exportBackup, pickBackup } from '../lib/backup';
import { useStore } from '../store';

export function SettingsScreen() {
  const { settings, setSettings, sessions, buildBackup, restoreBackup, active } = useStore();
  const [busy, setBusy] = useState(false);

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
      <Title style={{ marginBottom: 16 }}>설정</Title>

      <Card>
        <Text style={[s.text, { fontWeight: '700' }]}>무게 단위</Text>
        <Text style={[s.sub, { marginTop: 2, marginBottom: 10 }]}>
          표시 단위만 바뀝니다. 이미 입력한 숫자는 환산되지 않습니다.
        </Text>
        <View style={[s.row, { gap: 8 }]}>
          {(['kg', 'lb'] as const).map((u) => (
            <Chip key={u} label={u} active={settings.unit === u} onPress={() => setSettings({ ...settings, unit: u })} />
          ))}
        </View>
      </Card>

      <Card style={{ marginTop: 12 }}>
        <Text style={[s.text, { fontWeight: '700' }]}>백업</Text>
        <Text style={[s.sub, { marginTop: 2, marginBottom: 12 }]}>
          기록은 이 기기에만 저장됩니다. 앱을 지우거나 기기를 바꾸면 사라지므로 주기적으로 파일로 내보내 두세요. 저장된
          운동 기록 {sessions.length}개.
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
      </Card>
    </ScrollView>
  );
}
