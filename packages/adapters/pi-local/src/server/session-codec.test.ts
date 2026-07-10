import { describe, expect, it } from "vitest";

import { sessionCodec } from "./index.js";

describe("pi-local sessionCodec", () => {
  it("preserves paperclip session metadata", () => {
    const raw = {
      sessionId: "/tmp/pi-session.jsonl",
      cwd: "/tmp/workspace",
      __paperclipConfigFingerprint: "fp-1",
      __paperclipConfigFingerprintVersion: 1,
    };

    const decoded = sessionCodec.deserialize(raw);
    expect(decoded).toMatchObject(raw);

    const encoded = sessionCodec.serialize(decoded);
    expect(encoded).toMatchObject(raw);
  });
});
