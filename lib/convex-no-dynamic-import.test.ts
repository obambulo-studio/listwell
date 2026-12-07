import { readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";

import { describe, expect, it } from "vitest";

const convexRoot = path.join(import.meta.dirname, "../convex");

const sourceFiles = (directory: string): string[] => {
  const files: string[] = [];
  for (const entry of readdirSync(directory)) {
    if (entry === "_generated") {
      continue;
    }
    const fullPath = path.join(directory, entry);
    if (statSync(fullPath).isDirectory()) {
      files.push(...sourceFiles(fullPath));
      continue;
    }
    if (/\.(?:ts|js|mjs)$/u.test(entry)) {
      files.push(fullPath);
    }
  }
  return files;
};

describe("Convex modules", () => {
  it("does not use dynamic import outside generated code", () => {
    const offenders: string[] = [];
    for (const file of sourceFiles(convexRoot)) {
      const source = readFileSync(file, "utf-8");
      if (source.includes("import(")) {
        offenders.push(path.relative(convexRoot, file));
      }
    }
    expect(offenders).toStrictEqual([]);
  });
});
