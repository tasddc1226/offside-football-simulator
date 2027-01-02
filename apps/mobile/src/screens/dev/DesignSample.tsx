// T-11-1016 디자인 견본(앱) — 새 화면은 이 파일을 복사해 시작하고 쓰지 않는 구역을 지운다. 웹의 같은 견본은
// apps/web/src/ui/dev/DesignSample.svelte, 규칙은 docs/operations/design-system.md. 개발 빌드에서 offside://design 으로 연다.
// 여기 문구는 견본이라 한국어로 적는다. 진짜 화면은 i18n 사전에서 가져온다.
import { useState } from 'react';
import { View } from 'react-native';
import { GAP } from '@offside/app-core/design-tokens';
import { LoadState, type LoadStatus } from '../../components/LoadState';
import {
  ActionBar,
  Btn,
  Card,
  ChipGroup,
  ListRow,
  Opt,
  Pill,
  ResultState,
  Row,
  Screen,
  Tabs,
  Topbar,
  Txt,
} from '../../ui';
import { PopSheet } from '../../ui/PopSheet';
import { SettingsLabel, Switch } from '../settings/parts';

const TABS = [
  { key: 'pick', label: '고르기' },
  { key: 'list', label: '목록' },
  { key: 'state', label: '상태' },
] as const;
const FILTERS = [
  { key: 'all', label: '전체' },
  { key: 'fw', label: '공격수' },
  { key: 'mf', label: '미드필더' },
] as const;
const PLANS = [
  { key: 'speed', name: '스피드 훈련', sub: '스피드가 올라요' },
  { key: 'shoot', name: '슈팅 훈련', sub: '슈팅이 올라요' },
  { key: 'rest', name: '휴식', sub: '컨디션이 회복돼요' },
] as const;
const PLAYERS = [
  { name: '선수 하나', sub: '공격수 · 시즌 3', ovr: 88 },
  {
    name: '이름이 아주 길어서 한 줄에 다 들어가지 않는 선수',
    sub: '미드필더 · 시즌 2',
    ovr: 84,
  },
] as const;

export default function DesignSample() {
  const [tab, setTab] = useState<(typeof TABS)[number]['key']>('pick');
  const [filter, setFilter] = useState<(typeof FILTERS)[number]['key']>('all');
  const [plan, setPlan] = useState<(typeof PLANS)[number]['key']>('speed');
  const [on, setOn] = useState(true);
  const [status, setStatus] = useState<LoadStatus>('error');
  const [sheet, setSheet] = useState(false);

  return (
    <>
      {/* 1. 화면 틀: 아래 고정 버튼은 footer로 넘긴다. 금색 버튼은 화면에 하나. */}
      <Screen
        footer={
          <ActionBar>
            <Btn kind="primary" block onPress={() => setSheet(true)}>
              훈련 진행
            </Btn>
          </ActionBar>
        }
      >
        {/* 2. 머리: 화면 이름 하나 + 가장 중요한 숫자 하나. 뒤로 · 소식 · 설정은 Topbar가 알아서 그린다. */}
        <Topbar
          title="디자인 견본"
          side={
            <View style={{ alignItems: 'flex-end' }}>
              <Txt v="sm" tone="onPitch">
                구단 자금
              </Txt>
              <Txt num tone="pitchAccent" v="h2">
                20억
              </Txt>
            </View>
          }
        />

        {/* 3. 화면 안에서 영역을 나누는 탭. */}
        <Tabs tabs={TABS} value={tab} label="견본 영역" onPick={setTab} testIDPrefix="sample" />

        {tab === 'pick' ? (
          <>
            {/* 4. 카드: 제목 → 설명 → 내용. 고르는 칸은 Opt, 고른 칸은 selected만 바꾼다. */}
            <Card gap={GAP.component}>
              <Txt v="h2">훈련을 골라요</Txt>
              <Txt tone="muted">고른 칸은 초록 테두리로 보여요.</Txt>
              {PLANS.map((p) => (
                <Opt key={p.key} selected={plan === p.key} onPress={() => setPlan(p.key)}>
                  <Txt bold>{p.name}</Txt>
                  <Txt v="sm" tone="muted">
                    {p.sub}
                  </Txt>
                </Opt>
              ))}
            </Card>
            <Card>
              <Row>
                <SettingsLabel title="결과만 보기" muted="켜면 연출을 건너뛰어요." />
                <Switch value={on} onChange={setOn} label="결과만 보기" />
              </Row>
            </Card>
          </>
        ) : tab === 'list' ? (
          <>
            {/* 5. 거르기 칩 + 목록 줄. ListRow가 긴 이름을 자르고 숫자 자리를 지킨다. */}
            <Card gap={GAP.component}>
              <Txt v="h2">보유 선수</Txt>
              <ChipGroup
                items={FILTERS}
                value={filter}
                label="포지션"
                onPick={setFilter}
                testIDPrefix="sample-pos"
              />
              <View>
                {PLAYERS.map((p, i) => (
                  <ListRow
                    key={p.name}
                    first={i === 0}
                    title={p.name}
                    sub={p.sub}
                    value={p.ovr}
                    onPress={() => setSheet(true)}
                  />
                ))}
              </View>
            </Card>
            <Card gap={GAP.component}>
              <Txt v="h2">상태 표시</Txt>
              <Row>
                <Pill>대기</Pill>
                <Pill tone="good">완료</Pill>
                <Pill tone="bad">부상</Pill>
              </Row>
              <Row>
                <Btn>보통</Btn>
                <Btn kind="tonal">중간 강조</Btn>
                <Btn kind="danger" onPress={() => setSheet(true)}>
                  방출
                </Btn>
              </Row>
            </Card>
          </>
        ) : (
          <>
            {/* 6. 불러오는 중 · 실패 · 빈 화면 · 로그인 안내는 한 틀(LoadState · ResultState). */}
            <Card>
              <LoadState
                status={status}
                failText="목록을 불러오지 못했어요."
                retry={() => setStatus('loading')}
              >
                <Txt>불러온 내용</Txt>
              </LoadState>
            </Card>
            <Card>
              <ResultState body="아직 은퇴한 선수가 없어요." compact />
            </Card>
            <Card>
              <ResultState
                variant="loginGate"
                body="로그인하면 구단을 다른 기기에서도 볼 수 있어요."
                action={<Btn>로그인</Btn>}
              />
            </Card>
          </>
        )}
      </Screen>

      {/* 7. 확인 창: 강한 버튼 하나 + 약한 버튼 하나. */}
      {sheet ? (
        <PopSheet label="선수 방출" onClose={() => setSheet(false)} closeX={false}>
          <View style={{ gap: GAP.component }}>
            <Txt v="h2">이 선수를 방출할까요?</Txt>
            <Txt tone="muted">방출한 선수는 되돌릴 수 없어요.</Txt>
            <Btn kind="danger" block onPress={() => setSheet(false)}>
              방출
            </Btn>
            <Btn kind="ghost" block onPress={() => setSheet(false)}>
              취소
            </Btn>
          </View>
        </PopSheet>
      ) : null}
    </>
  );
}
