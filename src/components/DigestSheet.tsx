import React, { useMemo, useState } from 'react';
import { Platform, ScrollView, Share, Text, View } from 'react-native';
import { DEFAULT_DIGEST_OPTIONS, DIGEST_QUESTIONS, DIGEST_WEEKS, DigestOptions, DigestWeeks, digestSessions, periodDigest, sessionDigest } from '../lib/digest';
import { useStore } from '../store';
import { c, r, themed } from '../theme';
import type { Session } from '../types';
import { Button, Chip, Label, Sheet, notify, s } from './ui';

/** 공유 창을 띄운다. 공유 창이 없는 브라우저에서는 클립보드에 복사한다 */
async function shareText(text: string): Promise<void> {
  try {
    if (Platform.OS !== 'web') {
      // 창(Modal)을 닫지 않고 띄운다. iOS의 Share는 맨 위에 떠 있는 화면 위에 공유 창을 올린다
      await Share.share({ message: text });
      return;
    }
    if (typeof navigator.share === 'function') {
      try {
        await navigator.share({ text });
        return;
      } catch (e) {
        // 사용자가 공유 창을 닫은 것이면 복사하지 않는다
        if (e instanceof Error && e.name === 'AbortError') return;
      }
    }
    await navigator.clipboard.writeText(text);
    notify('요약을 복사했습니다', '쓰는 AI 앱에 붙여 넣으세요.');
  } catch {
    notify('공유하지 못했습니다', '잠시 뒤 다시 시도해 주세요.');
  }
}

/**
 * AI 앱에 보낼 기록 요약을 미리 보고 공유하는 창. session이 있으면 그 기록 하나, 없으면 최근 몇 주를 요약한다.
 * 보이는 글이 그대로 나간다.
 */
export function DigestSheet(props: { visible: boolean; onClose: () => void; session?: Session }) {
  return (
    <Sheet visible={props.visible} onClose={props.onClose} title="AI용 요약">
      {/* 열 때마다 새로 만들어 메모와 통증이 꺼진 상태에서 시작한다 */}
      {props.visible && <DigestBody session={props.session} />}
    </Sheet>
  );
}

function DigestBody({ session }: { session?: Session }) {
  const { sessions, settings, exerciseById, exerciseName } = useStore();
  const [now] = useState(() => Date.now());
  const [weeks, setWeeks] = useState<DigestWeeks>(DIGEST_WEEKS[0]);
  const [options, setOptions] = useState<DigestOptions>(DEFAULT_DIGEST_OPTIONS);
  const text = useMemo(() => {
    const src = { sessions, settings, exerciseById, exerciseName };
    return session ? sessionDigest(src, session, options) : periodDigest(src, weeks, now, options);
  }, [sessions, settings, exerciseById, exerciseName, session, weeks, now, options]);
  const empty = !session && digestSessions(sessions, weeks, now).length === 0;

  return (
    <View style={{ gap: 14 }}>
      <View>
        <Label>질문</Label>
        <View style={st.chips}>
          {DIGEST_QUESTIONS.map((q) => (
            <Chip key={q.id} label={q.label} active={q.id === options.question} onPress={() => setOptions({ ...options, question: q.id })} />
          ))}
        </View>
      </View>
      {!session && (
        <View>
          <Label>기간</Label>
          <View style={st.chips}>
            {DIGEST_WEEKS.map((w) => (
              <Chip key={w} label={`최근 ${w}주`} active={w === weeks} onPress={() => setWeeks(w)} />
            ))}
          </View>
        </View>
      )}
      <View>
        <Label>함께 넣기</Label>
        <View style={st.chips}>
          <Chip
            label="메모"
            a11y="메모 넣기"
            active={options.includeNotes}
            onPress={() => setOptions({ ...options, includeNotes: !options.includeNotes })}
          />
          <Chip
            label="통증"
            a11y="통증 넣기"
            active={options.includePain}
            onPress={() => setOptions({ ...options, includePain: !options.includePain })}
          />
        </View>
      </View>
      <View>
        <Label>보낼 내용</Label>
        <ScrollView nestedScrollEnabled style={st.preview} contentContainerStyle={{ padding: 12 }}>
          <Text accessibilityLabel="보낼 내용 미리보기" style={st.text}>
            {text}
          </Text>
        </ScrollView>
      </View>
      <Text style={s.sub}>
        {empty
          ? '이 기간에는 저장된 기록이 없습니다. 기간을 늘려 보세요.'
          : '공유하면 위의 글이 이 기기를 떠나 고른 앱으로 전달됩니다. 외부 AI 앱이면 그 회사의 서버로 보내집니다.'}
      </Text>
      <Button label="공유" disabled={empty} onPress={() => shareText(text)} />
    </View>
  );
}

const st = themed(() => ({
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  preview: { height: 250, backgroundColor: c.bg, borderRadius: r.sm },
  text: { color: c.text, fontSize: 13, lineHeight: 20 },
}));
