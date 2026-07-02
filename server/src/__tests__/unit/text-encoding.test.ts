import { describe, expect, it } from "vitest";
import iconv from "iconv-lite";
import { decodeTextBuffer, decodeUploadFilename } from "../../utils/text-encoding.js";

describe("decodeUploadFilename", () => {
  it("decodes UTF-8 filenames misread as latin1 by multer", () => {
    const garbled = Buffer.from("第一章-老钟表匠.txt", "utf8").toString("latin1");
    expect(decodeUploadFilename(garbled)).toBe("第一章-老钟表匠.txt");
  });

  it("decodes GBK filenames exposed as latin1 bytes", () => {
    const garbled = iconv.encode("第二章-幽灵齿轮.txt", "gb18030").toString("latin1");
    expect(decodeUploadFilename(garbled)).toBe("第二章-幽灵齿轮.txt");
  });

  it("does not corrupt Western filenames with Latin extended characters", () => {
    expect(decodeUploadFilename("résumé.txt")).toBe("résumé.txt");
    expect(decodeUploadFilename("mañana.txt")).toBe("mañana.txt");
    expect(decodeUploadFilename("über.txt")).toBe("über.txt");
  });
});

describe("decodeTextBuffer", () => {
  it("reads UTF-8 text files", () => {
    const buffer = Buffer.from("这是 UTF-8 文本。", "utf8");
    expect(decodeTextBuffer(buffer)).toBe("这是 UTF-8 文本。");
  });

  it("reads GBK text files", () => {
    const buffer = iconv.encode("老钟表匠林师傅盯着桌上那只鎏金怀表。", "gb18030");
    expect(decodeTextBuffer(buffer)).toBe("老钟表匠林师傅盯着桌上那只鎏金怀表。");
  });

  it("reads Big5 text files instead of mis-decoding as GB18030", () => {
    const original = "這是繁體中文測試。老鐘錶匠。";
    const buffer = iconv.encode(original, "big5");
    expect(decodeTextBuffer(buffer)).toBe(original);
  });
});