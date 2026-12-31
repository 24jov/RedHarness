import { expect, test } from "bun:test";
import { buildActivityFeed } from "../web/src/components/ConsoleChrome";
import type { Report } from "../src/shared/contracts";

const scan = (project: string, messages: [string, string][]) =>
  ({ project, events: messages.map(([at, message]) => ({ at, message })) }) as unknown as Report;

test("activity feed merges scan events newest first with a tone from the message", () => {
  const feed = buildActivityFeed([
    scan("acme-web", [["2026-12-30T10:00:00.000Z", "Scan started"], ["2026-12-30T10:02:00.000Z", "Scan complete: 2 findings"]]),
    scan("billing-api", [["2026-12-30T10:01:00.000Z", "Rate limit warning, retrying"], ["2026-12-30T10:03:00.000Z", "Validator failed: timeout"]]),
  ]);
  expect(feed.map((entry) => entry.text)).toEqual([
    "Validator failed: timeout",
    "Scan complete: 2 findings",
    "Rate limit warning, retrying",
    "Scan started",
  ]);
  expect(feed.map((entry) => entry.tone)).toEqual(["error", "ok", "warn", undefined]);
  expect(feed[0]?.source).toBe("billing-api");
});

test("activity feed keeps the newest entries and respects the limit", () => {
  const events: [string, string][] = Array.from({ length: 12 }, (_, index) => [
    new Date(Date.UTC(2026, 11, 30, 10, index)).toISOString(),
    `event ${index}`,
  ]);
  const feed = buildActivityFeed([scan("acme-web", events)], 5);
  expect(feed).toHaveLength(5);
  expect(feed[0]?.text).toBe("event 11");
  expect(feed.at(-1)?.text).toBe("event 7");
});
