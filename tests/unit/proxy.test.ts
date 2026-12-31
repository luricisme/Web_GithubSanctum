import { NextRequest } from "next/server";
import { afterEach, describe, expect, it } from "vitest";
import { isLoopbackHost } from "@/lib/loopback";
import { config, proxy } from "@/proxy";
import { installBridge, removeBridge } from "../support/desktop-bridge";

describe("isLoopbackHost (FR-032)", () => {
  it.each([
    "127.0.0.1",
    "127.0.0.1:3000",
    "localhost",
    "localhost:3000",
    "LOCALHOST:8080",
  ])("allows %s", (host) => {
    expect(isLoopbackHost(host)).toBe(true);
  });

  it.each([
    "127.0.0.1.evil.test",
    "evil.test",
    "evil.test:3000",
    "localhost.evil.test",
    "",
    "[::1]",
    "[::1]:3000",
    "127.0.0.1:99999999",
    "0.0.0.0:3000",
    "192.168.1.5:3000",
  ])("refuses %j", (host) => {
    expect(isLoopbackHost(host)).toBe(false);
  });

  it("refuses a missing header", () => {
    expect(isLoopbackHost(null)).toBe(false);
    expect(isLoopbackHost(undefined)).toBe(false);
  });
});

describe("proxy", () => {
  const request = (host: string) =>
    new NextRequest("http://127.0.0.1:3000/", { headers: { host } });

  it("passes loopback requests through", () => {
    const response = proxy(request("127.0.0.1:3000"));
    expect(response.status).toBe(200);
  });

  it("answers 421 for another Host", () => {
    expect(proxy(request("evil.test")).status).toBe(421);
    expect(proxy(request("127.0.0.1.evil.test")).status).toBe(421);
  });

  it("leaves static assets out of its matcher", () => {
    expect(config.matcher[0]).toContain("_next/static");
    expect(config.matcher[0]).toContain("_next/image");
  });
});

describe("proxy in the desktop app (feature 014)", () => {
  afterEach(removeBridge);
  const status = (headers: Record<string, string>) =>
    proxy(
      new NextRequest("http://127.0.0.1:3000/", {
        headers: { host: "127.0.0.1:3000", ...headers },
      }),
    ).status;

  it("lets through only requests with this start's value", () => {
    installBridge({ session: "fixture-session" });
    expect(status({ "x-sanctum-session": "fixture-session" })).toBe(200);
    expect(status({})).toBe(421);
    expect(status({ "x-sanctum-session": "" })).toBe(421);
    expect(status({ "x-sanctum-session": "fixture-sessioN" })).toBe(421);
    expect(status({ "x-sanctum-session": "fixture-session-2" })).toBe(421);
  });

  it("still refuses another Host", () => {
    installBridge({ session: "fixture-session" });
    expect(
      status({ host: "evil.test", "x-sanctum-session": "fixture-session" }),
    ).toBe(421);
  });

  it("asks for nothing outside the desktop app", () => {
    expect(status({})).toBe(200);
  });
});
