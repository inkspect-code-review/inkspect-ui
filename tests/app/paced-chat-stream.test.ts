import assert from "node:assert/strict";
import test from "node:test";
import { consumePacedChatStream } from "../../src/components/paced-chat-stream";

const answer = "ab🙂 hello from Ask AI";
function response() {
  const frames = [
    ["delta", { text: answer.slice(0, 4) }],
    ["delta", { text: answer.slice(4) }],
    ["done", { assistantMessage: { content: answer } }],
  ];
  return new Response(frames.map(([event, data]) => `event: ${event}\ndata: ${JSON.stringify(data)}\n\n`).join(""), {
    headers: { "Content-Type": "text/event-stream" },
  });
}

test("bursty replies appear in smaller pieces before the final message", async () => {
  const pieces: string[] = [];
  let completed = false;
  await consumePacedChatStream(response(), event => {
    if (event.event === "delta") {
      assert.equal(completed, false);
      assert.ok(!/[\uD800-\uDBFF]$/.test(event.data.text));
      pieces.push(event.data.text);
    } else if (event.event === "done") {
      assert.equal(pieces.join(""), answer);
      completed = true;
    }
  }, new AbortController().signal, () => false);
  assert.ok(completed && pieces.length > 2);
});

test("reduced motion drains a burst at once", async () => {
  const pieces: string[] = [];
  await consumePacedChatStream(response(), event => {
    if (event.event === "delta") pieces.push(event.data.text);
  }, new AbortController().signal, () => true);
  assert.deepEqual(pieces, [answer]);
});

test("aborting a reveal discards pending text and its final event", async () => {
  const controller = new AbortController();
  const events: string[] = [];
  await consumePacedChatStream(response(), event => {
    events.push(event.event);
    controller.abort();
  }, controller.signal, () => false);
  assert.deepEqual(events, ["delta"]);
});
