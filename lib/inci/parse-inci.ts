export interface RawToken {
  raw: string;
  position: number;
  notes: string[];
}

const MAY_CONTAIN_RE =
  /(\[\s*\+\/-\s*\]|\(\s*\+\/-\s*\)|\+\/-|may contain\s*:?)/i;
const NANO_RE = /\(\s*nano\s*\)/gi;
const MARKERS_RE = /[*†‡°]/g;
const SUPERSCRIPT_DIGITS_RE = /[¹²³⁴⁵⁶⁷⁸⁹⁰]+/g;

function splitAtDepthZero(text: string): string[] {
  const pieces: string[] = [];
  let depth = 0;
  let current = "";

  for (let i = 0; i < text.length; i += 1) {
    const ch = text[i];
    if (ch === undefined) continue;

    if (ch === "(" || ch === "[") {
      depth += 1;
      current += ch;
      continue;
    }

    if (ch === ")" || ch === "]") {
      depth = Math.max(0, depth - 1);
      current += ch;
      continue;
    }

    if (depth === 0) {
      if (ch === "," || ch === ";" || ch === "•" || ch === "·") {
        pieces.push(current);
        current = "";
        continue;
      }

      if (ch === " " && text.slice(i, i + 3) === " | ") {
        pieces.push(current);
        current = "";
        i += 2;
        continue;
      }
    }

    current += ch;
  }

  pieces.push(current);
  return pieces;
}

function cleanPiece(piece: string): { raw: string; notes: string[] } | null {
  const notes: string[] = [];
  let cleaned = piece.trim();

  cleaned = cleaned.replace(MARKERS_RE, "");

  if (NANO_RE.test(cleaned)) {
    notes.push("nano");
    NANO_RE.lastIndex = 0;
    cleaned = cleaned.replace(NANO_RE, " ");
  }

  cleaned = cleaned.trim().replace(/\.+$/, "").trim();
  cleaned = cleaned.replace(/\s+/g, " ");

  if (!cleaned || cleaned.length > 120) {
    return null;
  }

  return { raw: cleaned, notes };
}

export function parseInci(input: string): {
  tokens: RawToken[];
  mayContain: string[];
} {
  let normalized = input
    .replace(SUPERSCRIPT_DIGITS_RE, "")
    .normalize("NFKC")
    .replace(/\r\n|\n|\t/g, " ")
    .replace(/\s+/g, " ")
    .trim();

  if (!normalized) {
    return { tokens: [], mayContain: [] };
  }

  const head = normalized.slice(0, 40);
  const prefixMatch = /^.*?ingredients[^:]*:/i.exec(head);
  if (prefixMatch) {
    normalized = normalized.slice(prefixMatch[0].length).trim();
  }

  const mayContainMatch = MAY_CONTAIN_RE.exec(normalized);
  let mainText = normalized;
  let mayContainText = "";

  if (mayContainMatch) {
    mainText = normalized.slice(0, mayContainMatch.index).trim();
    mayContainText = normalized
      .slice(mayContainMatch.index + mayContainMatch[0].length)
      .trim();
  }

  const tokens: RawToken[] = [];
  for (const piece of splitAtDepthZero(mainText)) {
    const cleaned = cleanPiece(piece);
    if (!cleaned) continue;
    tokens.push({
      raw: cleaned.raw,
      position: tokens.length,
      notes: cleaned.notes,
    });
  }

  const mayContain: string[] = [];
  if (mayContainText) {
    for (const piece of splitAtDepthZero(mayContainText)) {
      const cleaned = cleanPiece(piece);
      if (!cleaned) continue;
      mayContain.push(cleaned.raw);
    }
  }

  return { tokens, mayContain };
}
