// 은퇴 커리어 공유(웹 ShareBar.svelte, T-10-029 → T-10-067). 내 은퇴 선수 화면(은퇴 직후·선수 상세) 아래에 고정된 버튼으로,
// 로그인하지 않아도 보기 전용 공유 링크(/career/<id>)를 공유한다 — 링크는 공개 명예의 전당 상세라 로그인과 무관하다.
// T-10-069 이 기기에 없는 계정의 내 선수도 띄운다 — 띄울지는 LegendView.shareId(legend.ts)가 정한다. 왼쪽 반은 홈으로.
// T-11-213 선수 상세(하단 메뉴가 있는 화면)에서는 홈 버튼 없이 공유 버튼만 둔다(home={false}).
import { FONT, RADIUS } from '@offside/app-core/design-tokens';
import { useEffect, useState } from 'react';
import { Platform, Share, TextInput, View } from 'react-native';
import * as Clipboard from 'expo-clipboard';
import {
  flushOutbox,
  onUploadStatus,
  retirementUploadStatus,
  retryOutboxNow,
} from '@offside/app-core/outbox';
import {
  checkShareLink,
  retryResultText,
  shareLinkText,
  shareLinkTitle,
  uploadStatusLine,
} from '@offside/app-core/shareLink';
import { shareText as L } from '@offside/app-core/i18n/ko/share';
import { retiredText as RL } from '@offside/app-core/i18n/ko/retired';
import { trackShare } from '../../analytics';
import { shareUrl, toast } from '../../game/host';
import { goHome } from '../../game/nav';
import { runNativeShare } from './shareFlow';
import { useColors } from '../../theme/useColors';
import { rem } from '../../theme/type';
import { ActionBar } from '../../ui/ActionBar';
import { Btn } from '../../ui/Btn';
import { Txt } from '../../ui/Txt';

export function ShareBar({
  id,
  home = true,
  inline = false,
  next,
}: {
  id: string;
  home?: boolean;
  inline?: boolean;
  /** T-11-856 은퇴 화면 '다음 판' 실험군. 홈 버튼 자리에 '다음 선수'를 둔다(공유 버튼 크기 · 자리는 그대로). */
  next?: (() => void) | undefined;
}) {
  const c = useColors();
  const [busy, setBusy] = useState(false);
  const [url, setUrl] = useState<string | null>(null);

  // T-11-433 서버 반영 상태(웹 ShareBar.svelte와 같다). 기기 안 큐 · 거절 기록만 읽고, 큐가 바뀔 때 다시 읽는다.
  const [status, setStatus] = useState(() => retirementUploadStatus(id));
  useEffect(() => {
    setStatus(retirementUploadStatus(id));
    return onUploadStatus(() => setStatus(retirementUploadStatus(id)));
  }, [id]);
  const line = uploadStatusLine(status);
  const [retrying, setRetrying] = useState(false);
  async function retryUpload() {
    if (retrying) return;
    setRetrying(true);
    try {
      await retryOutboxNow();
    } finally {
      setRetrying(false);
    }
    toast(retryResultText(retirementUploadStatus(id)));
  }

  // 링크를 서버에 확인한 뒤 공유한다.
  const checkLink = () => checkShareLink(id, { flush: flushOutbox, url: shareUrl });

  async function run() {
    if (busy) return;
    setBusy(true);
    try {
      // 네이티브 공유 시트 우선. 사용자가 닫으면 조용히 끝내고, 못 쓰면 클립보드로 복사한다(T-11-676 순서 · 계측은 shareFlow).
      const r = await runNativeShare({
        // 한 번 확인한 링크는 다시 서버에 묻지 않는다.
        link: async () => {
          if (url) return url;
          const link = await checkLink();
          setUrl(link);
          return link;
        },
        // Android는 message만 실어 보내므로 링크를 글에 함께 넣는다.
        share: async (link) => {
          const res = await Share.share({
            title: shareLinkTitle(),
            message: Platform.OS === 'ios' ? shareLinkText() : `${shareLinkText()}\n${link}`,
            url: link,
          });
          return res.action === Share.dismissedAction ? 'dismissed' : 'shared';
        },
        copy: (link) => Clipboard.setStringAsync(link).then(() => {}),
        track: trackShare,
      });
      if (r.kind === 'link_failed') toast((r.error as Error).message);
      else if (r.kind === 'copied') toast(L.linkCopied);
      else if (r.kind === 'copy_failed') toast(L.linkCopyHint);
    } finally {
      setBusy(false);
    }
  }

  return (
    <ActionBar inline={inline}>
      {line ? (
        <View
          testID={`upload-status-${status.state}`}
          accessibilityLiveRegion="polite"
          style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}
        >
          <Txt v="xs" tone={status.state === 'rejected' ? 'bad' : 'muted'} style={{ flex: 1 }}>
            {line.text}
          </Txt>
          {line.retry ? (
            <Btn sm testID="upload-retry" disabled={retrying} onPress={() => void retryUpload()}>
              {L.uploadRetry}
            </Btn>
          ) : null}
        </View>
      ) : null}
      {url ? (
        <TextInput
          value={url}
          editable
          showSoftInputOnFocus={false}
          selectTextOnFocus
          accessibilityLabel={L.linkLabel}
          testID="share-url"
          // 읽기 전용: 값은 바꾸지 못하고 선택·복사만 된다.
          onChangeText={() => {}}
          style={{
            fontSize: rem(FONT.label),
            paddingVertical: 10,
            paddingHorizontal: 12,
            borderRadius: RADIUS.sm,
            borderWidth: 1,
            borderColor: 'transparent',
            backgroundColor: c.bg,
            color: c.ink,
          }}
        />
      ) : null}
      <View style={{ flexDirection: 'row', gap: 8 }}>
        {next ? (
          <Btn style={{ flex: 1 }} testID="next-run" onPress={next}>
            {RL.nextPlayer}
          </Btn>
        ) : home ? (
          <Btn style={{ flex: 1 }} testID="share-home" onPress={goHome}>
            {L.home}
          </Btn>
        ) : null}
        <Btn
          kind="primary"
          style={{ flex: 1 }}
          testID="share-career"
          disabled={busy}
          onPress={() => void run()}
        >
          {busy ? L.making : url ? L.recopy : L.shareCareer}
        </Btn>
      </View>
    </ActionBar>
  );
}
