import fs from "node:fs"
import os from "node:os"
import path from "node:path"
import { it, expect, afterAll } from "vitest"
import {
  checkSources,
  checkReferences,
  type CheckOptions,
} from "../src/node/check.js"
import { buildDocuments } from "../src/node/library.js"
import {
  formatCheckResult,
  formatGithubAnnotations,
} from "../src/node/report.js"

const root = fs.mkdtempSync(path.join(os.tmpdir(), "cudoc-rule-validation-"))
afterAll(() => fs.rmSync(root, { recursive: true, force: true }))
const sourceRoot = path.join(root, "docs")
fs.mkdirSync(sourceRoot)
fs.writeFileSync(path.join(sourceRoot, "a.md"), "# A\n")
const library = buildDocuments({ sourceRoot, outDir: path.join(root, "out") })

it.each([
  { severity: { "forbidden-host": "off" } },
  { severity: { unknown: "error" } },
  { ignore: ["unknown"] },
  { ignore: "missing-anchor" },
])("rejects invalid check options %j with or without collection", (value) => {
  const options = value as unknown as CheckOptions
  expect(() => checkSources({ sourceRoot }, options)).toThrow(
    /cudoc: check (severity|ignore)/,
  )
  expect(() => checkReferences(library, options)).toThrow(
    /cudoc: check (severity|ignore)/,
  )
})

it.each([
  { severity: "fatal" },
  { position: { start: { line: 1 }, end: { line: 1, column: 2 } } },
  { position: { start: { line: 2, column: 1 }, end: { line: 1, column: 2 } } },
  { reference: 123 },
  { suggestions: [false] },
])("rejects malformed findings %j in both stages", (data) => {
  const invalid = { message: "invalid", ...data }
  const options = {
    rules: [{ name: "source-test", source: () => [invalid] }],
  } as unknown as CheckOptions
  expect(() => checkSources({ sourceRoot }, options)).toThrow(/source-test/)
  const rules = [
    { name: "library-test", library: () => [{ ...invalid, documentId: "a" }] },
  ] as unknown as CheckOptions["rules"]
  expect(() => checkReferences(library, { rules })).toThrow(/library-test/)
})

it("identifies custom rules in both human-readable reports", () => {
  const checked = checkSources(
    { sourceRoot },
    {
      rules: [{ name: "project-link", source: () => [{ message: "broken" }] }],
    },
  )
  expect(formatCheckResult(checked)).toContain("custom-rule (project-link)")
  expect(formatGithubAnnotations(checked)).toContain(
    "custom-rule (project-link)",
  )
})
