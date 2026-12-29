// Main test coverage for filesystem walker behavior
// FEATURE: Walker tests
import { describe, it, before, after } from "node:test";
import assert from "node:assert/strict";
import { walkDirectory, groupByDirectory } from "../../build/core/walker.js";
import { writeFile, mkdir, rm, symlink } from "fs/promises";
import { join } from "path";

const FIXTURE_DIR = join(process.cwd(), "tests", "_walk_fixtures");

describe("walker", () => {
  before(async () => {
    await rm(FIXTURE_DIR, { recursive: true, force: true });
    await mkdir(join(FIXTURE_DIR, "src", "utils"), { recursive: true });
    await mkdir(join(FIXTURE_DIR, "docs"), { recursive: true });
    await writeFile(join(FIXTURE_DIR, "index.ts"), "export {}");
    await writeFile(join(FIXTURE_DIR, "src", "app.ts"), "const x = 1;");
    await writeFile(
      join(FIXTURE_DIR, "src", "utils", "helpers.ts"),
      "export function h() {}",
    );
    await writeFile(join(FIXTURE_DIR, "docs", "readme.txt"), "Hello");
  });

  describe("walkDirectory", () => {
    it("returns files and directories", async () => {
      const entries = await walkDirectory({ rootDir: FIXTURE_DIR });
      assert.ok(entries.length > 0);
      const files = entries.filter((e) => !e.isDirectory);
      const dirs = entries.filter((e) => e.isDirectory);
      assert.ok(files.length >= 3);
      assert.ok(dirs.length >= 2);
    });

    it("includes relative paths", async () => {
      const entries = await walkDirectory({ rootDir: FIXTURE_DIR });
      const paths = entries.map((e) => e.relativePath);
      assert.ok(paths.includes("index.ts"));
      assert.ok(paths.some((p) => p.includes("src")));
    });

    it("respects depth limit", async () => {
      const entries = await walkDirectory({
        rootDir: FIXTURE_DIR,
        depthLimit: 1,
      });
      const deepFiles = entries.filter((e) =>
        e.relativePath.includes("helpers.ts"),
      );
      assert.equal(
        deepFiles.length,
        0,
        "files inside utils/ should not appear at depthLimit 1",
      );
    });

    it("respects targetPath", async () => {
      const entries = await walkDirectory({
        rootDir: FIXTURE_DIR,
        targetPath: "src",
      });
      const nonSrcFiles = entries.filter((e) => e.relativePath === "index.ts");
      assert.equal(nonSrcFiles.length, 0);
      assert.ok(entries.some((e) => e.relativePath.includes("app.ts")));
    });

    it("ignores node_modules", async () => {
      await mkdir(join(FIXTURE_DIR, "node_modules", "pkg"), {
        recursive: true,
      });
      await writeFile(
        join(FIXTURE_DIR, "node_modules", "pkg", "index.js"),
        "module.exports = {}",
      );
      const entries = await walkDirectory({ rootDir: FIXTURE_DIR });
      const nmEntries = entries.filter((e) =>
        e.relativePath.includes("node_modules"),
      );
      assert.equal(nmEntries.length, 0);
      await rm(join(FIXTURE_DIR, "node_modules"), {
        recursive: true,
        force: true,
      });
    });

    it("ignores .git directory", async () => {
      const entries = await walkDirectory({ rootDir: FIXTURE_DIR });
      const gitEntries = entries.filter((e) => e.relativePath.includes(".git"));
      assert.equal(gitEntries.length, 0);
    });

    it("returns empty for non-existent targetPath", async () => {
      const entries = await walkDirectory({
        rootDir: FIXTURE_DIR,
        targetPath: "nonexistent",
      });
      assert.equal(entries.length, 0);
    });

    it("includes depth info", async () => {
      const entries = await walkDirectory({ rootDir: FIXTURE_DIR });
      const topLevel = entries.filter((e) => e.depth === 0);
      assert.ok(topLevel.length > 0);
    });

    it("respects .gitignore", async () => {
      await writeFile(join(FIXTURE_DIR, ".gitignore"), "docs/\n");
      const entries = await walkDirectory({ rootDir: FIXTURE_DIR });
      const docFiles = entries.filter((e) =>
        e.relativePath.includes("readme.txt"),
      );
      assert.equal(docFiles.length, 0, "files inside docs/ should be ignored");
      await rm(join(FIXTURE_DIR, ".gitignore"));
    });

    it("treats symlinked directories as directories", async () => {
      await mkdir(join(FIXTURE_DIR, "linked-target"), { recursive: true });
      await symlink(join(FIXTURE_DIR, "linked-target"), join(FIXTURE_DIR, "linked-dir"));
      const entries = await walkDirectory({ rootDir: FIXTURE_DIR });
      const linkedEntry = entries.find((entry) => entry.relativePath === "linked-dir");
      assert.ok(linkedEntry);
      assert.equal(linkedEntry.isDirectory, true);
      await rm(join(FIXTURE_DIR, "linked-dir"), { force: true });
      await rm(join(FIXTURE_DIR, "linked-target"), { recursive: true, force: true });
    });

    it("skips broken symlinks without failing the walk", async () => {
      await symlink(join(FIXTURE_DIR, "missing-target"), join(FIXTURE_DIR, "broken-link"));
      const entries = await walkDirectory({ rootDir: FIXTURE_DIR });
      const brokenEntry = entries.find((entry) => entry.relativePath === "broken-link");
      assert.equal(brokenEntry, undefined);
      assert.ok(entries.some((entry) => entry.relativePath === "index.ts"));
      await rm(join(FIXTURE_DIR, "broken-link"), { force: true });
    });
  });

  describe("groupByDirectory", () => {
    it("groups files by their parent directory", async () => {
      const entries = await walkDirectory({ rootDir: FIXTURE_DIR });
      const groups = groupByDirectory(entries);
      assert.ok(groups instanceof Map);
      assert.ok(groups.size > 0);
    });

    it("puts root files under '.'", async () => {
      const entries = await walkDirectory({ rootDir: FIXTURE_DIR });
      const groups = groupByDirectory(entries);
      const rootGroup = groups.get(".");
      assert.ok(rootGroup);
      assert.ok(rootGroup.some((e) => e.relativePath === "index.ts"));
    });
  });

  after(async () => {
    await rm(FIXTURE_DIR, { recursive: true, force: true });
  });
});
