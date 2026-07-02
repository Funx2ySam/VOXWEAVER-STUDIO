import iconv from "iconv-lite";

type LegacyEncoding = "gb18030" | "gbk" | "big5";

const LEGACY_ENCODINGS: LegacyEncoding[] = ["gb18030", "gbk", "big5"];

/** Characters that strongly suggest Traditional Chinese (Big5-heavy). */
const TRADITIONAL_INDICATOR_RE =
  /[這那為體臺鐘錶廣學醫陰陽說話國門與網電腦測試專區裡後發現時間們來個們會對開關點進]/;

const MOJIBAKE_RE =
  /[ÃÂÄÅÆÇÈÉÊËÌÍÎÏÐÑÒÓÔÕÖ×ØÙÚÛÜÝÞßàáâãäåæçèéêëìíîïðñòóôõö÷øùúûüýþÿ§¡¢£¤¥¦¨©ª«¬®¯°±²³´µ¶·¸¹º»¼½¾¿ÀÁÂÃÄÅÆÇÈÉÊËÌÍÎÏÐÑÒÓÔÕÖ×ØÙÚÛÜÝÞß]/;

/** Multer/busboy exposes multipart filenames as latin1 bytes — reinterpret as UTF-8. */
export function decodeUploadFilename(name: string): string {
  if (!name) return name;

  const bytes = Buffer.from(name, "latin1");
  const utf8 = bytes.toString("utf8");
  const cjkUtf8 = countCjk(utf8);
  const cjkOriginal = countCjk(name);

  if (cjkUtf8 > cjkOriginal && !utf8.includes("\uFFFD")) {
    return utf8;
  }

  if (
    cjkUtf8 === cjkOriginal &&
    cjkOriginal > 0 &&
    utf8 !== name &&
    !utf8.includes("\uFFFD") &&
    looksLikeFilenameMojibake(name)
  ) {
    return utf8;
  }

  const gbk = iconv.decode(bytes, "gb18030");
  const cjkGbk = countCjk(gbk);
  const cjkGain = cjkGbk - cjkOriginal;

  if (
    cjkGain > 0 &&
    !gbk.includes("\uFFFD") &&
    shouldPreferGbkFilename(name, gbk, cjkGain, cjkGbk)
  ) {
    return gbk;
  }

  return name;
}

/** Decode uploaded text files: prefer UTF-8, otherwise pick the best-scoring legacy decode. */
export function decodeTextBuffer(buffer: Buffer): string {
  const candidates: Array<{ encoding: "utf8" | LegacyEncoding; text: string }> = [
    { encoding: "utf8", text: buffer.toString("utf8") },
    ...LEGACY_ENCODINGS.map((encoding) => ({
      encoding,
      text: iconv.decode(buffer, encoding),
    })),
  ];

  let best = candidates[0];
  let bestScore = Number.NEGATIVE_INFINITY;

  for (const candidate of candidates) {
    const score = scoreDecodedText(candidate.text, candidate.encoding);
    if (score > bestScore) {
      bestScore = score;
      best = candidate;
    }
  }

  if (bestScore <= Number.NEGATIVE_INFINITY / 2) {
    return candidates[0].text;
  }

  return best.text;
}

function shouldPreferGbkFilename(
  original: string,
  gbk: string,
  cjkGain: number,
  cjkGbk: number
): boolean {
  if (!looksLikeFilenameMojibake(original) && !looksLikeGbkBytePattern(original)) {
    return false;
  }

  if (hasLatinExtendedChars(original) && cjkGain < 2) {
    return false;
  }

  const stem = gbk.replace(/\.[^.]+$/, "");
  if (cjkGbk >= 2 && stem.length > 0 && cjkGbk / stem.length >= 0.25) {
    return true;
  }

  return cjkGain >= 2;
}

function looksLikeFilenameMojibake(name: string): boolean {
  return MOJIBAKE_RE.test(name);
}

/** GBK/GB18030 filenames in latin1 often contain CJK punctuation or box-drawing bytes. */
function looksLikeGbkBytePattern(name: string): boolean {
  return /[\u0080-\u00ff]/.test(name) && !hasLatinExtendedChars(name);
}

function hasLatinExtendedChars(name: string): boolean {
  return /[^\u0000-\u007f]/.test(name) && countCjk(name) === 0;
}

function scoreDecodedText(text: string, encoding: "utf8" | LegacyEncoding): number {
  const trimmed = text.trim();
  if (!trimmed) return encoding === "utf8" ? 1 : 0;
  if (text.includes("\uFFFD")) return -1_000_000;

  let score = 0;
  const cjk = countCjk(text);
  const mojibakeHints = countMojibakeHints(text);
  const rareCjk = countRareCjk(text);
  const traditionalHits = countTraditionalIndicators(text);
  const punctuation = countCjkPunctuation(text);

  for (const ch of text) {
    const code = ch.codePointAt(0) ?? 0;
    if (code >= 0x4e00 && code <= 0x9fff) score += 3;
    else if (code >= 0x3400 && code <= 0x4dbf) score -= 4;
    else if (code >= 0xf900 && code <= 0xfaff) score -= 4;
    else if (/[。，、！？；：""''（）【】《》…—\s]/.test(ch)) score += 2;
    else if (/[A-Za-z0-9]/.test(ch)) score += 1;
    else if (code < 0x20 || (code >= 0x7f && code < 0xa0)) score -= 8;
  }

  score -= mojibakeHints * 10;
  score -= rareCjk * 6;
  score += punctuation * 2;

  if (cjk > 0) {
    score += Math.min(cjk * 2, 80);
    const density = cjk / Math.max(trimmed.length, 1);
    if (density >= 0.2) score += 15;
    if (density >= 0.5) score += 10;
  }

  if (encoding === "utf8") {
    score += 12;
    if (mojibakeHints === 0 && cjk > 0) score += 8;
  }

  if (encoding === "big5") {
    score += traditionalHits * 8;
    if (traditionalHits >= 2) score += 20;
  }

  if (encoding === "gb18030" || encoding === "gbk") {
    if (traditionalHits >= 3 && cjk > 0) score -= traditionalHits * 4;
  }

  return score;
}

function countCjk(text: string): number {
  return (text.match(/[\u4e00-\u9fff]/g) ?? []).length;
}

function countRareCjk(text: string): number {
  return (text.match(/[\u3400-\u4dbf\u{f900}-\u{faff}]/gu) ?? []).length;
}

function countTraditionalIndicators(text: string): number {
  return (text.match(new RegExp(TRADITIONAL_INDICATOR_RE.source, "gu")) ?? []).length;
}

function countCjkPunctuation(text: string): number {
  return (text.match(/[。，、！？；：""''（）【】《》…—]/g) ?? []).length;
}

function countMojibakeHints(text: string): number {
  return (text.match(MOJIBAKE_RE) ?? []).length;
}