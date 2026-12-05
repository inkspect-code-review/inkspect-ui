import { consumeChatStream, type ChatStreamEvent } from "@inkspect/core/lib/chat-stream";

// Read the network at full speed. Only the visible text is paced.
export async function consumePacedChatStream(
  response: Response,
  onEvent: (event: ChatStreamEvent) => void,
  signal: AbortSignal,
  showImmediately: () => boolean,
) {
  let buffered = "";
  let timer: ReturnType<typeof setTimeout> | undefined;
  let finished: ChatStreamEvent | undefined;
  let onDrained: (() => void) | undefined;

  function reveal() {
    timer = undefined;
    if (!signal.aborted && buffered) {
      // About 75 characters/second for normal replies. Catch up gently after large bursts.
      let size = showImmediately() ? buffered.length : Math.max(3, Math.ceil(buffered.length / 60));
      if (size < buffered.length && /[\uDC00-\uDFFF]/.test(buffered[size])) size++;
      onEvent({ event: "delta", data: { text: buffered.slice(0, size) } });
      buffered = buffered.slice(size);
    }
    if (buffered && !signal.aborted) timer = setTimeout(reveal, 40);
    else onDrained?.();
  }

  function stop() {
    clearTimeout(timer);
    buffered = "";
    onDrained?.();
  }

  signal.addEventListener("abort", stop);
  try {
    await consumeChatStream(response, event => {
      if (signal.aborted) return;
      if (event.event === "delta") {
        buffered += event.data.text;
        if (buffered && timer === undefined) timer = setTimeout(reveal, 40);
      } else if (event.event === "done") {
        finished = event;
      } else {
        if (event.event === "reply-error") stop();
        onEvent(event);
      }
    });
    if (buffered && !signal.aborted) await new Promise<void>(resolve => { onDrained = resolve; });
    if (finished && !signal.aborted) onEvent(finished);
  } finally {
    signal.removeEventListener("abort", stop);
    stop();
  }
}
