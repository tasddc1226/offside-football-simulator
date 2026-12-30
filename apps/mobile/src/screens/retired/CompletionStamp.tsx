// T-11-1004 은퇴 화면의 완주 도장 칸(웹 ui/CompletionStamp.svelte와 같은 규칙). 은퇴 업로드 응답에 실린 결과만 그리고 서버에 따로 묻지 않는다.
// 결과가 없으면(꺼짐 · 대상 아님 · 아직 안 올라감) 아무것도 그리지 않는다.
import { useEffect, useState } from 'react';
import { View } from 'react-native';
import { isMember } from '@offside/app-core/account';
import { stampCard } from '@offside/app-core/completionStamp';
import { completionStampText as L } from '@offside/app-core/i18n/ko/completionStamp';
import { onUploadStatus } from '@offside/app-core/outboxStore';
import { useSnapshot } from 'valtio';
import { accountCache } from '../../store';
import { useColors } from '../../theme/useColors';
import { Card } from '../../ui/Card';
import { Txt } from '../../ui/Txt';

export function CompletionStamp({ cid }: { cid: string }) {
  const c = useColors();
  const profile = useSnapshot(accountCache).value;
  const member = !!profile && profile !== 'error' && isMember(profile);
  const [card, setCard] = useState(() => stampCard(cid, member));
  useEffect(() => {
    const read = () => setCard(stampCard(cid, member));
    read();
    return onUploadStatus(read);
  }, [cid, member]);
  if (!card) return null;
  const counted = card.state === 'stamp' || card.state === 'grant';
  return (
    <Card
      testID={`completion-stamp-${card.state}`}
      style={[{ marginBottom: 16, gap: 6 }, card.state === 'grant' && { borderColor: c.good }]}
    >
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
        <Txt v="sm" bold accessibilityRole="header" style={{ flex: 1 }}>
          {L.title}
        </Txt>
        {counted ? (
          <>
            <View
              style={{ flexDirection: 'row', gap: 4 }}
              accessibilityElementsHidden
              importantForAccessibility="no-hide-descendants"
            >
              {Array.from({ length: card.need }, (_, i) => (
                <View
                  key={i}
                  style={{
                    width: 14,
                    height: 14,
                    borderRadius: 7,
                    borderWidth: 1.5,
                    borderColor: i < card.have ? c.good : c.line,
                    backgroundColor: i < card.have ? c.good : undefined,
                  }}
                />
              ))}
            </View>
            <Txt v="sm" bold style={{ fontVariant: ['tabular-nums'] }}>
              {L.count(card)}
            </Txt>
          </>
        ) : null}
      </View>
      <Txt v="sm" tone={card.state === 'grant' ? undefined : 'muted'}>
        {card.text}
      </Txt>
    </Card>
  );
}
