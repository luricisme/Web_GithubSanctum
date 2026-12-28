import { describe, expect, it } from "vitest";
import { getZephyrCredentials } from "@/lib/env";
import { zephyrJwt } from "@/server/issues/zephyr";

// A fixed vector, computed with the algorithm of the user's fetch-testcase.mjs (exp shortened).
describe("zephyr", () => {
  it("signs the token, sorting the query into qsh", () => {
    const token = zephyrJwt(
      { accessKey: "ak", secretKey: "fixture-secret" },
      "acc-1",
      "/public/rest/api/2.0/teststep/10007",
      { projectId: "20001", offset: "0", limit: "50" },
      1_700_000_000,
    );
    expect(token).toBe(
      "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJzdWIiOiJhY2MtMSIsInFzaCI6ImYwMTJkYzQxY2NkNzg1NGUzYTE2Y2ExODBmMjQyYTI5Yzc2N2ExMTQ3ZGI4YmM3ZWNmNjRjNzRkMmExZjYyOGUiLCJpc3MiOiJhayIsImlhdCI6MTcwMDAwMDAwMCwiZXhwIjoxNzAwMDAwMTgwfQ.H6jNiEjpO4E-DCCCLsUTahqAKJ92BLtWm7CcpNeHfvI",
    );
  });

  it("keeps the path of the Zephyr base URL", () => {
    expect(
      getZephyrCredentials({
        ZEPHYR_ACCESS_KEY: "ak",
        ZEPHYR_SECRET_KEY: "sk",
        ZEPHYR_BASE_URL: "https://zephyr.example.invalid/connect/",
      })?.baseUrl,
    ).toBe("https://zephyr.example.invalid/connect");
  });
});
