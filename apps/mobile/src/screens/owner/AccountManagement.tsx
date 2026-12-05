import { useRef, useState } from 'react';
import { View } from 'react-native';
import { accountText as L } from '@offside/app-core/i18n/ko/account';
import { Btn, Txt } from '../../ui';
import { TextField } from '../settings/parts';

export function AccountManagement({
  google,
  unlink,
  remove,
}: {
  google: boolean;
  unlink: () => void;
  remove: () => Promise<void>;
}) {
  const [expanded, setExpanded] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [word, setWord] = useState('');
  const [busy, setBusy] = useState(false);
  const pending = useRef(false);
  function reset() {
    setWord('');
    setConfirming(false);
  }
  async function submit() {
    if (pending.current || !confirming || word.trim() !== L.deleteWord) return;
    pending.current = true;
    setBusy(true);
    try {
      await remove();
    } finally {
      pending.current = false;
      setBusy(false);
      reset();
    }
  }
  return (
    <View style={{ gap: 8 }}>
      <Btn
        testID="account-manage"
        accessibilityState={{ expanded }}
        disabled={busy}
        onPress={() => {
          reset();
          setExpanded(!expanded);
        }}
      >
        {L.manageAccount}
      </Btn>
      {expanded &&
        (confirming ? (
          <>
            <Txt accessibilityRole="header">{L.deleteAccount}</Txt>
            <Txt>{L.deleteBody}</Txt>
            <Txt>{L.deleteInstruction}</Txt>
            <TextField
              accessibilityLabel={L.deleteInstruction}
              editable={!busy}
              value={word}
              onChangeText={setWord}
            />
            <Btn disabled={busy} onPress={reset}>
              {L.cancel}
            </Btn>
            <Btn
              kind="danger"
              disabled={busy || word.trim() !== L.deleteWord}
              onPress={() => void submit()}
            >
              {L.deleteConfirm}
            </Btn>
          </>
        ) : (
          <>
            {google && (
              <Btn onPress={unlink} testID="account-unlink">
                {L.unlinkGoogle}
              </Btn>
            )}
            <Btn kind="danger" onPress={() => setConfirming(true)} testID="account-delete">
              {L.deleteAccount}
            </Btn>
          </>
        ))}
    </View>
  );
}
