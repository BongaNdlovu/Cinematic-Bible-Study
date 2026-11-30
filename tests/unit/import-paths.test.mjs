import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import * as acorn from "acorn";

const ROOT = fileURLToPath(new URL("../../", import.meta.url));
const RELATIVE_SPECIFIER = /^\.\.?\//;

function walkJs(dir) {
  const out = [];
  for (const entry of fs.readdirSync(path.join(ROOT, dir), { withFileTypes: true })) {
    const rel = dir + "/" + entry.name;
    if (entry.isDirectory()) out.push(...walkJs(rel));
    else if (entry.name.endsWith(".js")) out.push(rel);
  }
  return out.sort();
}

function parseAst(src) {
  try {
    return acorn.parse(src, { ecmaVersion: "latest", sourceType: "module" });
  } catch {
    return acorn.parse(src, { ecmaVersion: "latest", sourceType: "script" });
  }
}

function findRelativeImports(src) {
  const hits = [];
  const ast = parseAst(src);
  (function visit(node) {
    if (!node || typeof node !== "object") return;
    if (Array.isArray(node)) {
      node.forEach(visit);
      return;
    }
    if (
      (node.type === "ImportDeclaration" ||
        node.type === "ExportNamedDeclaration" ||
        node.type === "ExportAllDeclaration") &&
      node.source &&
      typeof node.source.value === "string" &&
      RELATIVE_SPECIFIER.test(node.source.value)
    ) {
      hits.push(node.source.value);
    }
    if (node.type === "ImportExpression" && node.source) {
      if (node.source.type === "Literal" && typeof node.source.value === "string" && RELATIVE_SPECIFIER.test(node.source.value)) {
        hits.push("import(" + node.source.value + ")");
      } else if (
        node.source.type === "TemplateLiteral" &&
        node.source.quasis.length > 0 &&
        RELATIVE_SPECIFIER.test(node.source.quasis[0].value.raw)
      ) {
        hits.push("import(`" + node.source.quasis[0].value.raw + "...`)");
      }
    }
    for (const key of Object.keys(node)) {
      if (key !== "type") visit(node[key]);
    }
  })(ast);
  return hits;
}

test("relative import detector flags static, re-export, and dynamic relative specifiers", () => {
  const bad = [
    'import { a } from "./local.js";',
    'export { b } from "../parent.js";',
    'export * from "./reexport.js";',
    'const m = await import("./lazy.js");',
    'const n = await import(`../${name}.js`);'
  ].join("\n");
  assert.equal(findRelativeImports(bad).length, 5);

  const good = [
    'import * as THREE from "three";',
    'import { x } from "/js/pages/study/helper.js";',
    'export { y } from "/js/pages/study/other.js";',
    'const z = await import("/js/pages/map/globe.js");',
    '// import "./commented.js";'
  ].join("\n");
  assert.deepEqual(findRelativeImports(good), []);
});

test("no JS file under js/ uses relative ./ or ../ ES import/export specifiers", () => {
  const files = walkJs("js");
  assert.ok(files.length > 0, "expected JS files under js/");
  const offenders = [];
  for (const rel of files) {
    const src = fs.readFileSync(path.join(ROOT, ...rel.split("/")), "utf8");
    for (const spec of findRelativeImports(src)) {
      offenders.push(rel + " -> " + spec);
    }
  }
  assert.deepEqual(offenders, []);
});
