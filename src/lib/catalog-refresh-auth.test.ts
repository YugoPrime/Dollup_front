import { describe, expect, it } from "vitest";
import { checkRefreshAuth, refreshReasonForLog } from "./catalog-refresh-auth";

const SECRET = "4f".repeat(32); // 64 characters, like the real one

describe("checkRefreshAuth (POST /api/catalog-refresh)", () => {
  it("accepts the shared secret as a bearer token", () => {
    expect(checkRefreshAuth(`Bearer ${SECRET}`, SECRET)).toBe("ok");
  });

  it("refuses a wrong secret, a missing header and other schemes", () => {
    expect(checkRefreshAuth(`Bearer ${"a".repeat(64)}`, SECRET)).toBe("denied");
    expect(checkRefreshAuth(null, SECRET)).toBe("denied");
    expect(checkRefreshAuth(`Basic ${SECRET}`, SECRET)).toBe("denied");
    expect(checkRefreshAuth(SECRET, SECRET)).toBe("denied");
  });

  it("refuses the secret with a character missing or added", () => {
    expect(checkRefreshAuth(`Bearer ${SECRET.slice(0, -1)}`, SECRET)).toBe("denied");
    expect(checkRefreshAuth(`Bearer ${SECRET}0`, SECRET)).toBe("denied");
  });

  it("stays switched off while the secret is unset or shorter than 32 characters", () => {
    expect(checkRefreshAuth(`Bearer ${SECRET}`, undefined)).toBe("disabled");
    expect(checkRefreshAuth("Bearer ", "")).toBe("disabled");
    expect(checkRefreshAuth("Bearer short", "short")).toBe("disabled");
  });
});

describe("refreshReasonForLog", () => {
  it("names the event and the order", () => {
    expect(refreshReasonForLog({ reason: "order.placed", order_id: "order_01KX9" })).toBe(
      "order.placed order_01KX9",
    );
  });

  it("keeps only safe characters, so a body cannot forge log lines", () => {
    expect(
      refreshReasonForLog({ reason: "order.placed\n[catalog] fake", order_id: "x".repeat(200) }),
    ).toBe(`order.placedcatalogfake ${"x".repeat(64)}`);
  });

  it("says unknown when the body is missing or not an object", () => {
    expect(refreshReasonForLog(null)).toBe("unknown");
    expect(refreshReasonForLog("order.placed")).toBe("unknown");
  });
});
