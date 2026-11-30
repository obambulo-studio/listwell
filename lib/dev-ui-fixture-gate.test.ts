import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";

import { describe, expect, it } from "vitest";

import { devUiFixtureEnabled } from "./dev-ui-fixture";
import { devUiFixtureEnabled as sampleDevUiFixtureEnabled } from "./sample-report-fixture";

const fixtureRoot = path.join(import.meta.dirname, "../app/dev/ui-fixture");

const fixtureSources = (directory: string): string[] => {
  const entries = readdirSync(directory, { withFileTypes: true });
  const files: string[] = [];
  for (const entry of entries) {
    const fullPath = path.join(directory, entry.name);
    if (entry.isDirectory()) {
      files.push(...fixtureSources(fullPath));
      continue;
    }
    if (entry.name.endsWith(".tsx")) {
      files.push(fullPath);
    }
  }
  return files;
};

describe("dev UI fixtures", () => {
  it("stays off outside development", () => {
    expect(process.env.NODE_ENV).not.toBe("development");
    expect(devUiFixtureEnabled()).toBeFalsy();
    expect(sampleDevUiFixtureEnabled()).toBeFalsy();
  });

  it("returns not found unless the fixture is enabled", () => {
    const sources = fixtureSources(fixtureRoot);
    expect(sources.length).toBeGreaterThan(0);
    for (const sourcePath of sources) {
      const source = readFileSync(sourcePath, "utf-8");
      expect(source).toContain("devUiFixtureEnabled()");
      expect(source).toContain("notFound()");
    }
  });
});
