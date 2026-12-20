import { milestone } from '@offside/app-core/featureMilestones';
import { useEffect, lazy, Suspense, useState, useSyncExternalStore } from 'react';
import { View, Image } from 'react-native';
import { createVault } from '@offside/app-core/portraitVault';
import { playerStyleText as L } from '@offside/app-core/i18n/ko/playerStyle';
import { Btn, Txt } from '../ui';
import { IapPacks } from '../screens/owner/IapPacks';

const PortraitProgress = lazy(() => import('./PortraitProgress'));

export function PortraitVault({
  image,
  apply,
  expanded = false,
}: {
  expanded?: boolean;
  image: string;
  apply: (url: string) => void;
}) {
  const [vault] = useState(createVault);
  const [deleting, setDeleting] = useState('');
  const [opened, setOpen] = useState(expanded);
  useEffect(() => {
    if (expanded) {
      milestone('portrait_open');
      void vault.refresh();
    }
  }, [expanded, vault]);
  const { flag, preview, page, status, confirmation, busy, offset } = useSyncExternalStore(
    vault.subscribe,
    vault.snapshot,
  );
  return (
    <>
      {preview && (
        <Suspense fallback={<Txt>{L.drawing}</Txt>}>
          <PortraitProgress preview={preview} apply={apply} close={vault.dismissPreview} />
        </Suspense>
      )}
      <Btn
        block
        onPress={() => {
          if (!opened) milestone('portrait_open');
          setOpen(!opened);
          if (!opened && !page && !busy) void vault.refresh();
        }}
      >
        {L.createPortrait + (opened ? ' −' : ' +')}
      </Btn>
      {opened && (
        <View style={{ gap: 10 }}>
          {status !== 'ready' && !preview && (
            <Txt accessibilityLiveRegion="polite" bold>
              {L[status]}
            </Txt>
          )}
          {page && (
            <>
              <Txt bold>{L.balance({ g: page.gift, p: Math.max(0, page.paid) })}</Txt>
              {confirmation && confirmation.image === image ? (
                <>
                  <Image
                    source={{ uri: image }}
                    style={{ alignSelf: 'center', width: 104, height: 104, borderRadius: 12 }}
                  />
                  <Txt bold>{L[confirmation.kind]}</Txt>
                  <Txt v="sm">{L.transfer}</Txt>
                  <Txt v="sm">{L.consent}</Txt>
                  <Btn kind="primary" onPress={() => void vault.confirm(image)}>
                    {L.agree}
                  </Btn>
                  <Btn onPress={vault.cancel}>{L.cancel}</Btn>
                </>
              ) : (
                <>
                  <Txt v="sm">{L.grants}</Txt>
                  {!page.enabled ? (
                    <Txt>{L.paused}</Txt>
                  ) : (
                    !page.busy && (
                      <>
                        <Txt v="sm">{image ? L.cost : L.addFirst}</Txt>
                        {image !== '' && (page.gift > 0 || page.paid > 0) && (
                          <Btn kind="primary" onPress={() => vault.prepare(image)}>
                            {page.gift ? L.gift : L.paid}
                          </Btn>
                        )}
                      </>
                    )
                  )}
                  {(page.sales || page.entries.some((e) => e.canRetry)) && (
                    <Txt v="sm">{L.retryNote}</Txt>
                  )}
                  {page.entries.map((e) => (
                    <View
                      key={e.id}
                      style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}
                    >
                      <Image
                        source={{ uri: e.image }}
                        style={{ width: 64, height: 64, borderRadius: 12 }}
                      />
                      <View style={{ flex: 1, gap: 8 }}>
                        <Btn onPress={() => apply(e.image)}>
                          {(image === e.image ? '✓ ' : '') + L.apply}
                        </Btn>
                        {e.canRetry &&
                          page.enabled &&
                          !page.busy &&
                          !!image &&
                          image !== e.image && (
                            <Btn onPress={() => vault.prepare(image, e.id)}>{L.retry}</Btn>
                          )}
                        {deleting === e.id ? (
                          <>
                            <Txt v="sm">{L.eraseHint}</Txt>
                            <Btn
                              onPress={() => {
                                setDeleting('');
                                void vault.erase(e.id);
                              }}
                            >
                              {L.eraseConfirm}
                            </Btn>
                            <Btn onPress={() => setDeleting('')}>{L.cancel}</Btn>
                          </>
                        ) : (
                          <Btn
                            sm
                            disabled={flag?.state === 'sending'}
                            onPress={() => setDeleting(e.id)}
                          >
                            {L.erase}
                          </Btn>
                        )}
                        {deleting === e.id ? null : flag?.id === e.id ? (
                          <>
                            <Txt accessibilityLiveRegion="polite" v="sm">
                              {flag.state === 'flagDone' || flag.state === 'flagFailed'
                                ? L[flag.state]
                                : L.flagHint}
                            </Txt>
                            {flag.state !== 'flagDone' && (
                              <>
                                <Btn
                                  disabled={flag.state === 'sending'}
                                  onPress={() => void vault.sendFlag()}
                                >
                                  {L.flagSend}
                                </Btn>
                                <Btn disabled={flag.state === 'sending'} onPress={vault.cancelFlag}>
                                  {L.cancel}
                                </Btn>
                              </>
                            )}
                          </>
                        ) : (
                          <Btn sm onPress={() => vault.flag(e.id)}>
                            {L.flag}
                          </Btn>
                        )}
                      </View>
                    </View>
                  ))}
                  {offset > 0 && <Btn onPress={() => void vault.refresh(offset - 6)}>{L.prev}</Btn>}
                  {page.more && <Btn onPress={() => void vault.refresh(offset + 6)}>{L.next}</Btn>}
                  {page.sales && !page.busy && <IapPacks item="portrait" login={false} />}
                </>
              )}
            </>
          )}
          {!confirmation && (
            <Btn disabled={busy} onPress={() => void vault.refresh()}>
              {busy ? '…' : L.refresh}
            </Btn>
          )}
        </View>
      )}
    </>
  );
}
