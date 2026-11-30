import test from "node:test";
import assert from "node:assert/strict";
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = fileURLToPath(new URL("../../", import.meta.url));
const MANIFEST_PATH = path.join(ROOT, "vendor", "MANIFEST.json");

const TEXT_EXTS = new Set([".js", ".mjs", ".cjs", ".css", ".json", ".svg", ".txt", ".md", ".map"]);

function sha256File(absPath) {
  const raw = fs.readFileSync(absPath);
  const ext = path.extname(absPath).toLowerCase();
  const payload = TEXT_EXTS.has(ext)
    ? Buffer.from(raw.toString("utf8").replace(/\r\n/g, "\n"), "utf8")
    : raw;
  return crypto.createHash("sha256").update(payload).digest("hex");
}

function walkVendor(dir) {
  const out = [];
  for (const entry of fs.readdirSync(path.join(ROOT, dir), { withFileTypes: true })) {
    const rel = dir + "/" + entry.name;
    if (entry.isDirectory()) out.push(...walkVendor(rel));
    else if (rel !== "vendor/MANIFEST.json") out.push(rel);
  }
  return out.sort();
}

const manifest = JSON.parse(fs.readFileSync(MANIFEST_PATH, "utf8"));

test("vendor/MANIFEST.json has valid structure and unique entries", () => {
  assert.equal(manifest.schemaVersion, 1);
  assert.ok(Array.isArray(manifest.files) && manifest.files.length > 0, "manifest must list vendor files");
  const seen = new Set();
  for (const entry of manifest.files) {
    assert.equal(typeof entry.path, "string");
    assert.ok(entry.path.startsWith("vendor/"), entry.path + " must sit under vendor/");
    assert.ok(!seen.has(entry.path), "duplicate manifest entry: " + entry.path);
    seen.add(entry.path);
    assert.match(entry.sha256, /^[0-9a-f]{64}$/, entry.path + " must have a 64-char hex sha256");
    assert.ok(typeof entry.version === "string" && entry.version.length > 0, entry.path + " must record a version");
  }
});

test("every vendor file listed in vendor/MANIFEST.json exists and matches its SHA-256 digest", () => {
  const mismatches = [];
  for (const entry of manifest.files) {
    const abs = path.join(ROOT, ...entry.path.split("/"));
    if (!fs.existsSync(abs)) {
      mismatches.push(entry.path + " (missing on disk)");
      continue;
    }
    const actual = sha256File(abs);
    if (actual !== entry.sha256) {
      mismatches.push(entry.path + " (expected " + entry.sha256 + ", got " + actual + ")");
    }
  }
  assert.deepEqual(mismatches, []);
});

test("every shipped runtime file under vendor/ is tracked in vendor/MANIFEST.json", () => {
  const listed = new Set(manifest.files.map((e) => e.path));
  const onDisk = walkVendor("vendor");
  const untracked = onDisk.filter((rel) => !listed.has(rel));
  assert.deepEqual(untracked, []);
});
