// Main test coverage for shadow restore-point workflows
// FEATURE: Shadow tests
import { describe, it, after } from "node:test";
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import {
  createRestorePoint,
  restorePoint,
  listRestorePoints,
} from "../../build/git/shadow.js";
import { writeFile, mkdir, rm, readFile } from "fs/promises";
import { join } from "path";

const FIXTURE_DIR = join(process.cwd(), "tests", "_shadow_fixtures");

// Purpose: Recreate the temporary fixture directory used by the shadow restore-point tests.
// Inputs: No direct inputs beyond the fixed fixture directory path for this module.
// Returns/Effects: Deletes any existing fixture directory and creates a fresh empty one.
async function setup() {
  await rm(FIXTURE_DIR, { recursive: true, force: true });
  await mkdir(FIXTURE_DIR, { recursive: true });
}

// Purpose: Remove the temporary fixture directory after the shadow tests finish.
// Inputs: No direct inputs beyond the fixed fixture directory path for this module.
// Returns/Effects: Deletes the fixture directory tree if it exists.
async function cleanup() {
  await rm(FIXTURE_DIR, { recursive: true, force: true });
}

// Purpose: Count persisted restore-point backup rows in the fixture sqlite database.
// Inputs: The repository root whose `.scplus` sqlite database should be inspected.
// Returns/Effects: Opens the sqlite database, counts backup rows, and returns the numeric count.
function getRestorePointBackupCount(rootDir) {
  const db = new DatabaseSync(join(rootDir, ".scplus", "state", "index.sqlite"));
  try {
    const row = db.prepare("SELECT COUNT(*) AS count FROM restore_point_backups").get();
    return Number(row.count);
  } finally {
    db.close();
  }
}

describe("shadow", async () => {
  await setup();

  describe("listRestorePoints", () => {
    it("returns empty array when no restore points exist", async () => {
      const points = await listRestorePoints(FIXTURE_DIR);
      assert.ok(Array.isArray(points));
      assert.equal(points.length, 0);
    });
  });

  describe("createRestorePoint", () => {
    it("creates a restore point with id and timestamp", async () => {
      await writeFile(join(FIXTURE_DIR, "file1.txt"), "original content");
      const point = await createRestorePoint(
        FIXTURE_DIR,
        ["file1.txt"],
        "test backup",
      );
      assert.ok(point.id.startsWith("rp-"));
      assert.ok(point.timestamp > 0);
      assert.deepEqual(point.files, ["file1.txt"]);
      assert.equal(point.message, "test backup");
    });

    it("appears in listRestorePoints after creation", async () => {
      const points = await listRestorePoints(FIXTURE_DIR);
      assert.ok(points.length >= 1);
      assert.ok(points.some((p) => p.message === "test backup"));
    });

    it("can create multiple restore points", async () => {
      await writeFile(join(FIXTURE_DIR, "file2.txt"), "second file");
      await createRestorePoint(FIXTURE_DIR, ["file2.txt"], "backup 2");
      const points = await listRestorePoints(FIXTURE_DIR);
      assert.ok(points.length >= 2);
    });

    it("handles non-existent files gracefully", async () => {
      const point = await createRestorePoint(
        FIXTURE_DIR,
        ["nonexistent.txt"],
        "empty backup",
      );
      assert.ok(point.id);
    });

    it("cleans up partial backups when a concurrent backup task fails", async () => {
      await setup();
      await writeFile(join(FIXTURE_DIR, "ok.txt"), "safe");
      await mkdir(join(FIXTURE_DIR, "dir-as-file"), { recursive: true });

      await assert.rejects(
        () => createRestorePoint(
          FIXTURE_DIR,
          ["ok.txt", "dir-as-file"],
          "failing backup",
        ),
      );

      const points = await listRestorePoints(FIXTURE_DIR);
      assert.deepEqual(points, []);
      assert.equal(getRestorePointBackupCount(FIXTURE_DIR), 0);
    });
  });

  describe("restorePoint", () => {
    it("restores file contents from a backup", async () => {
      await writeFile(join(FIXTURE_DIR, "restore_test.txt"), "before change");
      const point = await createRestorePoint(
        FIXTURE_DIR,
        ["restore_test.txt"],
        "pre-change",
      );
      await writeFile(join(FIXTURE_DIR, "restore_test.txt"), "after change");
      const content1 = await readFile(
        join(FIXTURE_DIR, "restore_test.txt"),
        "utf-8",
      );
      assert.equal(content1, "after change");
      const restoredFiles = await restorePoint(FIXTURE_DIR, point.id);
      assert.ok(restoredFiles.includes("restore_test.txt"));
      const content2 = await readFile(
        join(FIXTURE_DIR, "restore_test.txt"),
        "utf-8",
      );
      assert.equal(content2, "before change");
    });

    it("throws for non-existent restore point", async () => {
      await assert.rejects(() => restorePoint(FIXTURE_DIR, "rp-nonexistent"), {
        message: /not found/,
      });
    });

    it("returns list of restored files", async () => {
      await writeFile(join(FIXTURE_DIR, "multi1.txt"), "a");
      await writeFile(join(FIXTURE_DIR, "multi2.txt"), "b");
      const point = await createRestorePoint(
        FIXTURE_DIR,
        ["multi1.txt", "multi2.txt"],
        "multi backup",
      );
      await writeFile(join(FIXTURE_DIR, "multi1.txt"), "changed");
      const restored = await restorePoint(FIXTURE_DIR, point.id);
      assert.ok(restored.length >= 2);
    });
  });

  after(cleanup);
});
