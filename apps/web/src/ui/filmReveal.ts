// 스크롤 크레딧(T-10-029 → T-10-062): 선수 은퇴 리포트와 감독 엔딩 크레딧(T-11-971)이 함께 쓴다.
// 장면(data-credit)이 화면 아래쪽 15%를 넘어 들어오면 한 번 올라온다. 그 전에는 자리만 차지하고 숨어 있다
// (opacity 대신 visibility — 전환 중간 프레임의 axe 명도 대비, T-10-003 참고). 감속 모션이면 처음부터 다 보인다.
import { motionOK } from './motion.js';

/** 컴포넌트 초기화 중에 부른다. onSeen은 장면이 들어올 때 그 이름(data-credit)으로 한 번 불린다. stop은 화면을 떠날 때. */
export function filmReveal(onSeen: (credit: string) => void) {
  // 장면 하나마다 관찰자를 두지 않고 하나로 본다. 들어온 장면은 credit-wait → credit-in으로 바꾸고 관찰을 멈춘다.
  const io = motionOK
    ? new IntersectionObserver(
        (entries) => {
          for (const e of entries) {
            if (!e.isIntersecting) continue;
            const el = e.target as HTMLElement;
            el.classList.replace('credit-wait', 'credit-in');
            if (el.dataset.credit) onSeen(el.dataset.credit);
            io!.unobserve(el);
          }
        },
        { rootMargin: '0px 0px -15% 0px' },
      )
    : null;
  return {
    reveal(el: HTMLElement) {
      if (!io) return;
      el.classList.add('credit-wait');
      io.observe(el);
      return { destroy: () => io.unobserve(el) };
    },
    stop: () => io?.disconnect(),
  };
}
