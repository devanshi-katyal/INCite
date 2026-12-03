export function parseCsv(input: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = "";
  let inQuotes = false;

  const text = input.charCodeAt(0) === 0xfeff ? input.slice(1) : input;

  for (let i = 0; i < text.length; i += 1) {
    const ch = text[i];
    if (ch === undefined) continue;

    if (inQuotes) {
      if (ch === '"') {
        if (text[i + 1] === '"') {
          field += '"';
          i += 1;
        } else {
          inQuotes = false;
        }
      } else {
        field += ch;
      }
      continue;
    }

    if (ch === '"') {
      inQuotes = true;
    } else if (ch === ",") {
      row.push(field);
      field = "";
    } else if (ch === "\r") {
      if (text[i + 1] === "\n") {
        i += 1;
      }
      row.push(field);
      rows.push(row);
      row = [];
      field = "";
    } else if (ch === "\n") {
      row.push(field);
      rows.push(row);
      row = [];
      field = "";
    } else {
      field += ch;
    }
  }

  if (field.length > 0 || row.length > 0) {
    row.push(field);
    rows.push(row);
  }

  return rows;
}

export interface CosingHeaderMatch {
  headerIndex: number;
  inciIndex: number;
  functionIndex: number;
}

export function findCosingHeaderRow(
  rows: string[][],
  maxScan = 30,
): CosingHeaderMatch | null {
  const limit = Math.min(rows.length, maxScan);

  for (let r = 0; r < limit; r += 1) {
    const row = rows[r];
    if (!row) continue;

    let inciIndex = -1;
    let functionIndex = -1;

    for (let c = 0; c < row.length; c += 1) {
      const cell = (row[c] ?? "").toLowerCase().trim();
      if (inciIndex === -1 && cell.includes("inci name")) {
        inciIndex = c;
      }
      if (functionIndex === -1 && cell.includes("function")) {
        functionIndex = c;
      }
    }

    if (inciIndex !== -1 && functionIndex !== -1) {
      return { headerIndex: r, inciIndex, functionIndex };
    }
  }

  return null;
}

