/**
 * Type contracts of `TableExtractor` and `rowExtractor`. Code written against
 * 1.4.0 must keep compiling, and a row extractor must not be able to name the
 * library. `npm run typecheck` checks this file through `tsconfig.test.json`;
 * vitest only runs the few runtime assertions.
 */
import { describe, it, expect, expectTypeOf, vi } from "vitest"
import type { Library } from "../src/node/library.js"
import {
  rowExtractor,
  isRowExtractor,
  type EmbedRow,
  type TableColumn,
  type TableExtractor,
  type TableExtractorContext,
  type TreeNode,
} from "../src/node/resolve-embed.js"

/** An interface extending the 1.4.0 type, as a site's own config may do. */
interface LabelledExtractor extends TableExtractor {
  label: string
}

/** A 1.4.0 extractor that reads the library through its context. */
const counting: TableExtractor = {
  version: "v1",
  extract(_row, context) {
    expectTypeOf(context.library).toEqualTypeOf<Library>()
    return String(context.library.documents.length)
  },
}

const labelled: LabelledExtractor = { ...counting, label: "count" }

/** A 1.4.0 extractor whose own metadata happens to be called `scope`. */
interface ScopedMetadata extends TableExtractor {
  scope: string
}
const ownScope: ScopedMetadata = { ...counting, scope: "row" }
const registered: Record<string, TableExtractor> = { ownScope, labelled }

/** A 1.4.0 caller that runs a registered extractor itself. */
function callRegistered(
  library: Library,
  name: string,
  row: EmbedRow,
  column: TableColumn,
) {
  return library.extractors?.[name]?.extract(row, {
    library,
    documentId: "a",
    column,
  })
}

describe("TableExtractor types", () => {
  it("rejects invalid row extractor arguments immediately", () => {
    const invalid: unknown[] = [
      undefined,
      null,
      {},
      { version: "v1" },
      { version: "v1", extract: null },
      { version: "v1", extract: "function" },
    ]
    for (const value of invalid) {
      expect(() =>
        rowExtractor(value as Parameters<typeof rowExtractor>[0]),
      ).toThrow("cudoc: rowExtractor needs an extract function")
    }
    for (const value of [
      { version: "", extract() {} },
      { version: 1, extract() {} },
    ])
      expect(() =>
        rowExtractor(value as Parameters<typeof rowExtractor>[0]),
      ).toThrow(
        "cudoc: rowExtractor needs version, when given, to be a non-empty string",
      )
    expect(() =>
      rowExtractor({ sources: "a.mjs", extract() {} } as never),
    ).toThrow(
      "cudoc: rowExtractor needs sources, when given, to be a list of file paths",
    )
  })

  it("marks the wrapper and passes only the row context", () => {
    const row = {} as EmbedRow
    const column = {} as TableColumn
    const node = {} as TreeNode
    const library = {} as Library
    const callback = vi.fn(() => "value")
    const made = rowExtractor({ version: "v1", extract: callback })
    expect(isRowExtractor(made)).toBe(true)
    expect(isRowExtractor({ version: "v1", extract: callback })).toBe(false)
    expect(made.extract(row, { library, documentId: "a", column, node })).toBe(
      "value",
    )
    expect(callback).toHaveBeenCalledWith(row, {
      documentId: "a",
      column,
      node,
    })
  })
  it("keeps the 1.4.0 shape, with version optional and sources added", () => {
    expectTypeOf<Parameters<TableExtractor["extract"]>[1]>().toEqualTypeOf<{
      library: Library
      documentId: string
      column: TableColumn
      node?: TreeNode
    }>()
    expectTypeOf<TableExtractor["version"]>().toEqualTypeOf<
      string | undefined
    >()
    expectTypeOf<TableExtractor["sources"]>().toEqualTypeOf<
      string[] | undefined
    >()
    // No property beyond these, so a site's own `scope` never collides.
    expectTypeOf<keyof TableExtractor>().toEqualTypeOf<
      "version" | "sources" | "extract"
    >()
    expectTypeOf(labelled).toExtend<TableExtractor>()
    expectTypeOf(ownScope).toExtend<TableExtractor>()
    expect(Object.keys(registered)).toEqual(["ownScope", "labelled"])
    expectTypeOf(callRegistered).returns.toEqualTypeOf<
      ReturnType<TableExtractor["extract"]> | undefined
    >()
  })

  it("type checks a row extractor without the library and returns a TableExtractor", () => {
    const made = rowExtractor({
      version: "v1",
      extract(row, context) {
        expectTypeOf(context).toEqualTypeOf<TableExtractorContext>()
        // @ts-expect-error a row extractor has no library to read
        void context.library
        return row.section.title
      },
    })
    expectTypeOf(made).toEqualTypeOf<TableExtractor>()
    // A row extractor sits in the same map as any other.
    const extractors: Record<string, TableExtractor> = { made, counting }
    expect(Object.keys(extractors)).toEqual(["made", "counting"])
  })

  it("refuses a function that asks for the library", () => {
    const wantsLibrary = (
      _row: EmbedRow,
      context: TableExtractorContext & { library: Library },
    ) => String(context.library.documents.length)
    // @ts-expect-error the context rowExtractor checks against has no library
    rowExtractor({ version: "v1", extract: wantsLibrary })
    expect(typeof wantsLibrary).toBe("function")
  })
})
