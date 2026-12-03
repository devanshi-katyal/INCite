import { describe, expect, it } from "vitest";

import { findCosingHeaderRow, parseCsv } from "@/scripts/lib/csv";

describe("CSV parser and CosIng header detection", () => {
  it("parses quoted fields with commas, escaped quotes, and CRLF line endings", () => {
    const input =
      'Name,Function,Notes\r\n"NIACINAMIDE","SKIN CONDITIONING, SMOOTHING","Contains ""vitamin B3"""\r\nGLYCERIN,HUMECTANT,Simple\r\n';
    const rows = parseCsv(input);

    expect(rows).toEqual([
      ["Name", "Function", "Notes"],
      ["NIACINAMIDE", "SKIN CONDITIONING, SMOOTHING", 'Contains "vitamin B3"'],
      ["GLYCERIN", "HUMECTANT", "Simple"],
    ]);
  });

  it("handles quoted newlines and empty trailing cells", () => {
    const input = 'A,B,C\n"line1\nline2",val,\n';
    expect(parseCsv(input)).toEqual([
      ["A", "B", "C"],
      ["line1\nline2", "val", ""],
    ]);
  });

  it("finds the CosIng header row after leading title and notes rows", () => {
    const fixture = [
      "European Commission CosIng Export",
      "Generated on 2026-01-01",
      "Note: cosmetic ingredient database",
      "",
      '"COSING Ref No","INCI name","INN name","Ph. Eur. Name","CAS No","EC No","Chem/IUPAC Name / Description","Restriction","Function","Update Date"',
      '"12345","NIACINAMIDE","","","98-92-0","202-713-4","Pyridine-3-carboxamide","","SKIN CONDITIONING, SMOOTHING","2025-01-01"',
    ].join("\n");

    const rows = parseCsv(fixture);
    const header = findCosingHeaderRow(rows);

    expect(header).toEqual({
      headerIndex: 4,
      inciIndex: 1,
      functionIndex: 8,
    });
  });

  it("matches INCI name and Function columns case-insensitively", () => {
    const rows = [
      ["CosIng Export"],
      ["inci name", "cas", "cosmetic function"],
      ["AQUA", "7732-18-5", "SOLVENT"],
    ];

    expect(findCosingHeaderRow(rows)).toEqual({
      headerIndex: 1,
      inciIndex: 0,
      functionIndex: 2,
    });
  });

  it("returns null if header is missing within the first 30 rows", () => {
    const rows = Array.from({ length: 30 }, (_, i) => [`Note ${i}`, "Other"]);
    rows.push(["INCI name", "Function"]);

    expect(findCosingHeaderRow(rows)).toBeNull();
  });
});

