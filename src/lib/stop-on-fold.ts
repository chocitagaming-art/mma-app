/**
 * Codex (3-dic): a closed <details> only HIDES its content, so an in-place
 * YouTube iframe inside it keeps playing, sound included. /en-vivo folds the
 * weigh-in from the fight on (WEIGH_IN_OPEN), by the user's hand or by the
 * page itself. This listens on the player's closest <details> and calls `stop`
 * when it folds (the browser fires «toggle» after `open` changes either way),
 * so the facade goes back to its poster and the iframe is unmounted.
 *
 * Outside a <details> it does nothing. Returns the cleanup for useEffect.
 */
export function stopOnFold(player: Element | null, stop: () => void): () => void {
  const details = player?.closest("details") as (EventTarget & { open: boolean }) | null | undefined;
  if (!details) return () => {};
  // Already folded when we start listening: its «toggle» is gone, stop now.
  if (!details.open) {
    stop();
    return () => {};
  }
  const onToggle = () => {
    if (!details.open) stop();
  };
  details.addEventListener("toggle", onToggle);
  return () => details.removeEventListener("toggle", onToggle);
}
