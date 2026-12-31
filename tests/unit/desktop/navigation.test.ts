import { expect, it } from "vitest";
import { decide } from "../../../desktop/navigation";

const app = "http://127.0.0.1:51234";

it.each([
  [`${app}/`, "stay"],
  [`${app}/setup/connections?x=1#y`, "stay"],
  ["https://github.com/o/r/pull/1", "browser"],
  ["https://127.0.0.1:51234/", "browser"],
  ["http://127.0.0.1:51235/", "refuse"],
  ["http://localhost:51234/", "refuse"],
  ["http://127.0.0.1:51234.evil.test/", "refuse"],
  ["http://127.0.0.1:51234@evil.test/", "refuse"],
  ["http://someone@127.0.0.1:51234/", "refuse"],
  ["http://example.test/", "refuse"],
  ["file:///C:/Windows/win.ini", "refuse"],
  ["javascript:alert(1)", "refuse"],
  ["data:text/html,hi", "refuse"],
  ["ms-settings:", "refuse"],
  ["not a url", "refuse"],
])("%s: %s", (url, decision) => {
  expect(decide(url, app)).toBe(decision);
});
