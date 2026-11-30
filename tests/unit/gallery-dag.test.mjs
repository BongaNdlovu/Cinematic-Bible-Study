import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import * as acorn from "acorn";

const ROOT = path.resolve(new URL("../../", import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, "$1"));
const GALLERY_DIR = path.join(ROOT, "js", "pages", "gallery");
const GALLERY_PREFIX = "/js/pages/gallery/";

function galleryFiles() {
  return fs.readdirSync(GALLERY_DIR).filter((f) => f.endsWith(".js")).sort();
}

function collectSpecifiers(ast) {
  const specs = [];
  (function visit(node) {
    if (Array.isArray(node)) {
      node.forEach(visit);
      return;
    }
    if (!node || typeof node !== "object") return;
    if (
      (node.type === "ImportDeclaration" ||
        node.type === "ExportNamedDeclaration" ||
        node.type === "ExportAllDeclaration") &&
      node.source &&
      typeof node.source.value === "string"
    ) {
      specs.push(node.source.value);
    } else if (
      node.type === "ImportExpression" &&
      node.source &&
      node.source.type === "Literal" &&
      typeof node.source.value === "string"
    ) {
      specs.push(node.source.value);
    }
    for (const key of Object.keys(node)) {
      if (key !== "type") visit(node[key]);
    }
  })(ast);
  return specs;
}

function buildGalleryGraph() {
  const files = galleryFiles();
  const fileSet = new Set(files);
  const allImports = new Map();
  const internalEdges = new Map();
  for (const file of files) {
    const src = fs.readFileSync(path.join(GALLERY_DIR, file), "utf8");
    const ast = acorn.parse(src, { ecmaVersion: "latest", sourceType: "module" });
    const specs = collectSpecifiers(ast);
    allImports.set(file, specs);
    const localDeps = [];
    for (const spec of specs) {
      if (spec.startsWith(GALLERY_PREFIX)) {
        const target = spec.slice(GALLERY_PREFIX.length);
        assert.ok(fileSet.has(target), `${file} imports missing gallery module ${spec}`);
        localDeps.push(target);
      }
    }
    internalEdges.set(file, localDeps);
  }
  return { files, allImports, internalEdges };
}

function findCycles(files, edges) {
  const state = new Map();
  const stack = [];
  const cycles = [];
  function dfs(node) {
    state.set(node, 1);
    stack.push(node);
    for (const next of edges.get(node) || []) {
      const nextState = state.get(next) || 0;
      if (nextState === 1) {
        const at = stack.indexOf(next);
        cycles.push([...stack.slice(at), next].join(" -> "));
      } else if (nextState === 0) {
        dfs(next);
      }
    }
    stack.pop();
    state.set(node, 2);
  }
  for (const file of files) {
    if (!state.get(file)) dfs(file);
  }
  return cycles;
}

test("js/pages/gallery/ ES module import graph is a strict DAG with zero cycles", () => {
  const { files, internalEdges } = buildGalleryGraph();
  assert.ok(files.includes("gallery.js"), "gallery.js present");
  assert.ok(files.includes("gallery-state.js"), "gallery-state.js present");
  const cycles = findCycles(files, internalEdges);
  assert.deepEqual(cycles, [], `circular imports detected: ${cycles.join("; ")}`);
});

test("no sibling module in js/pages/gallery/ imports gallery.js (except main.js)", () => {
  const { files, internalEdges } = buildGalleryGraph();
  const offenders = files.filter(
    (file) => file !== "main.js" && (internalEdges.get(file) || []).includes("gallery.js")
  );
  assert.deepEqual(offenders, [], `modules importing gallery.js: ${offenders.join(", ")}`);
});

test("gallery-state.js is a leaf module within js/pages/gallery/ and uses root-path imports everywhere", () => {
  const { files, allImports, internalEdges } = buildGalleryGraph();
  assert.deepEqual(
    internalEdges.get("gallery-state.js"),
    [],
    "gallery-state.js must not import any sibling gallery module"
  );
  const relativeImports = [];
  for (const file of files) {
    for (const spec of allImports.get(file)) {
      if (spec.startsWith("./") || spec.startsWith("../")) {
        relativeImports.push(`${file} -> ${spec}`);
      }
    }
  }
  assert.deepEqual(
    relativeImports,
    [],
    `relative ES imports break hash-release-assets: ${relativeImports.join(", ")}`
  );
});

test("no sibling module in js/pages/gallery/ contains a raw path reference to gallery.js", () => {
  const offenders = galleryFiles().filter((file) => {
    if (file === "gallery.js" || file === "main.js") return false;
    const src = fs.readFileSync(path.join(GALLERY_DIR, file), "utf8");
    return src.includes("js/pages/gallery/gallery.js");
  });
  assert.deepEqual(offenders, [], `raw gallery.js path references found in: ${offenders.join(", ")}`);
});
