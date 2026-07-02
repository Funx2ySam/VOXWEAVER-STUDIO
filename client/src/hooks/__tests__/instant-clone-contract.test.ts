import { describe, expect, it } from "vitest";
import { applyMsgpackInput, hasMsgpackInput } from "../instant-clone-contract";

describe("instant-clone contract", () => {
  it("applyMsgpackInput stores panel callback payload for getMsgpackInput", () => {
    const file = new File(["audio"], "sample.wav", { type: "audio/wav" });
    const input = applyMsgpackInput(undefined, { files: [file], transcripts: ["hello"] });
    expect(hasMsgpackInput(input)).toBe(true);
    expect(input.files).toHaveLength(1);
    expect(input.transcripts[0]).toBe("hello");
  });
});