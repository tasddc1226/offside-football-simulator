import { useSnapshot } from 'valtio';
import { inboxState, openInbox } from '../platform/inbox';
import { ToolBtn } from '../ui';
import { inboxText as L } from '@offside/app-core/i18n/ko/inbox';

/** 홈 머리의 알림함 버튼. 홈에서 서버를 조회하지 않는다 — 마지막 알림함 조회에 안 읽은 알림이 있으면 점을 찍는다. */
export function InboxButton() {
  const { unreadCount } = useSnapshot(inboxState);
  return (
    <ToolBtn
      icon="bell"
      onPress={() => openInbox()}
      testID="inbox-open"
      label={unreadCount ? L.titleUnread({ n: unreadCount }) : L.title}
      dot={unreadCount > 0}
    />
  );
}
