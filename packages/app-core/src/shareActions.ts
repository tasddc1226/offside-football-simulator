// Event names carry only fixed categories. Never pass a URL, nickname, score or error message.
export type ShareCardKind = 'player' | 'team' | 'recap' | 'daily' | 'numbers';
export type ShareKind = ShareCardKind | 'friend' | 'guild' | 'lounge';
export type ShareStep =
  | 'click'
  | 'made'
  | 'make_fail'
  | 'sheet'
  | 'returned'
  | 'cancel'
  | 'save'
  | 'copy'
  | 'fail'
  | 'posted'
  | 'story';
type Sink = (kind: ShareKind, step: ShareStep) => void;
let sink: Sink | undefined;
export function configureShares(fn: Sink) {
  sink = fn;
}
export function shareStep(kind: ShareKind, step: ShareStep) {
  try {
    sink?.(kind, step);
  } catch {
    /* analytics is optional */
  }
}
export function shareFailure(kind: ShareKind, e: unknown) {
  shareStep(kind, (e as { name?: string } | null)?.name === 'AbortError' ? 'cancel' : 'fail');
}
export async function trackPost(kind: 'lounge', post: () => Promise<boolean>) {
  shareStep(kind, 'click');
  try {
    const ok = await post();
    shareStep(kind, ok ? 'posted' : 'fail');
    return ok;
  } catch (e) {
    shareStep(kind, 'fail');
    throw e;
  }
}
