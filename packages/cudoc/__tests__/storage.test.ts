/**
 * The publish transaction, in both its synchronous and asynchronous forms.
 *
 * `publishDirectory` decides which form it is running by looking at what the
 * build callback returned, so these exercise the runtime behaviour rather than
 * the overload types: an asynchronous callback must not have its staging
 * directory renamed or removed before it finishes writing, and a rejection has
 * to leave the previous output exactly as it was.
 */

import { describe, it, expect, afterEach, vi } from "vitest"
import fs from "node:fs"
import os from "node:os"
import path from "node:path"
import crypto from "node:crypto"
import { publishDirectory } from "../src/node/storage.js"

const roots: string[] = []
afterEach(() => {
  for (const root of roots.splice(0))
    fs.rmSync(root, { recursive: true, force: true })
})

const workspace = () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "cudoc-storage-"))
  roots.push(root)
  const input = path.join(root, "docs")
  fs.mkdirSync(input, { recursive: true })
  return { root, input, output: path.join(root, "out") }
}

/** Every transaction has to leave the lock and the staging directory behind it. */
const residue = (output: string) =>
  fs
    .readdirSync(path.dirname(output))
    .filter((entry) => entry.startsWith(`${path.basename(output)}.`))

const seedOwnedOutput = (output: string, contents: string) => {
  fs.mkdirSync(output, { recursive: true })
  fs.writeFileSync(path.join(output, ".cudoc-output"), "cudoc\n")
  fs.writeFileSync(path.join(output, "existing.txt"), contents)
}

/** A process id no process holds: far above any real one. */
const DEAD = "999999999"

/**
 * Writes each file, by its path relative to `dir`, with its text; a text
 * `-> target` makes a symbolic link to `target` instead.
 */
const writeFiles = (dir: string, files: Record<string, string>) => {
  for (const [name, text] of Object.entries(files)) {
    const file = path.join(dir, name)
    fs.mkdirSync(path.dirname(file), { recursive: true })
    if (text.startsWith("-> ")) fs.symlinkSync(text.slice(3), file)
    else fs.writeFileSync(file, text)
  }
}

/**
 * Every entry under `dir` by its relative path, as `writeFiles` takes it: a
 * file's text, `-> target` for a symbolic link, or `<dir>`.
 */
const contents = (dir: string): Record<string, string> => {
  const found: Record<string, string> = {}
  const walk = (at: string) => {
    for (const name of fs.readdirSync(at).sort()) {
      const file = path.join(at, name)
      const key = path.relative(dir, file).split(path.sep).join("/")
      const stat = fs.lstatSync(file)
      if (stat.isSymbolicLink()) found[key] = `-> ${fs.readlinkSync(file)}`
      else if (stat.isDirectory()) {
        found[key] = "<dir>"
        walk(file)
      } else found[key] = fs.readFileSync(file, "utf8")
    }
  }
  walk(dir)
  return found
}

const MARKER = { ".cudoc-output": "cudoc\n" }
/**
 * An output and the publication that replaces it: a directory both hold, a
 * file both hold, an entry only the old one has and a directory and a file
 * only the new one brings.
 */
const OLD = {
  ...MARKER,
  "documents/a.json": "old a",
  "documents/b.json": "old b",
  "embeds.json": "old embeds",
  "gone.json": "only before",
}
const NEW = {
  "added/c.json": "new c",
  "documents/a.json": "new a",
  "embeds.json": "new embeds",
  "pages.json": "new pages",
}
/**
 * A pair with the awkward cases: a name that only changes case, which is one
 * name on the file systems macOS and Windows use by default, a directory
 * that becomes a file, a symbolic link to nothing that changes target, and
 * a file that sorts before a directory.
 */
const OLD_AWKWARD = {
  ...MARKER,
  "Guide.html": "old guide",
  "switch/inner.txt": "old directory",
  dangling: "-> nowhere-old",
}
const NEW_AWKWARD = {
  "a.json": "sorts first",
  "guide.html": "new guide",
  switch: "now a file",
  dangling: "-> nowhere-new",
  "zeta/z.txt": "sorts last",
}

/** What `contents` reads from a directory holding exactly `files`. */
const expected = (files: Record<string, string>) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "cudoc-expected-"))
  roots.push(dir)
  writeFiles(dir, files)
  return contents(dir)
}

/** The functions a publication changes the disk with. */
const CHANGES = [
  "renameSync",
  "rmSync",
  "unlinkSync",
  "writeFileSync",
  "mkdirSync",
  "mkdtempSync",
  "utimesSync",
  "linkSync",
] as const

type Change = { index: number; name: string; target: string }

/**
 * Runs `publish` with every change to the disk after it calls `arm` numbered
 * from 1, and throws the error `fail` gives a change instead of making it.
 * Returns the changes it saw, in order.
 */
const intercept = (
  publish: (arm: () => void) => unknown,
  fail: (change: Change) => Error | undefined = () => undefined,
): Change[] => {
  const seen: Change[] = []
  let armed = false
  const calls = fs as unknown as Record<string, (...args: unknown[]) => unknown>
  const spies = CHANGES.map((name) => {
    const original = calls[name]
    return vi.spyOn(calls, name).mockImplementation((...args: unknown[]) => {
      if (armed) {
        const target = String(
          name === "renameSync" || name === "linkSync" ? args[1] : args[0],
        )
        const change = { index: seen.length + 1, name, target }
        seen.push(change)
        const error = fail(change)
        if (error) throw error
      }
      return original(...args)
    })
  })
  try {
    publish(() => {
      armed = true
    })
  } finally {
    for (const spy of spies) spy.mockRestore()
  }
  return seen
}

/** A build writing `files`, which counts the commit's changes from its end. */
const buildWith =
  (files: Record<string, string>, arm: () => void) => (staging: string) => {
    writeFiles(staging, files)
    arm()
  }

describe("synchronous publishing", () => {
  it("commits immediately and returns nothing", () => {
    const { input, output } = workspace()
    const result = publishDirectory(input, output, (staging) => {
      fs.writeFileSync(path.join(staging, "page.txt"), "written")
    })
    expect(result).toBeUndefined()
    expect(fs.readFileSync(path.join(output, "page.txt"), "utf8")).toBe(
      "written",
    )
    expect(residue(output)).toEqual([])
  })

  it("dates every published file at the commit, for a watching dev server", () => {
    // A dev server's watcher, such as webpack's watchpack, takes a change to
    // `embeds.json` only when the file is not older than the compilation it
    // waits on. A rename keeps the time a file was written to staging, so a
    // file written early in a long collection would look older than a compile
    // that started meanwhile; a backdated file stands for it here.
    const { input, output } = workspace()
    seedOwnedOutput(output, "before")
    const hourAgo = new Date(Date.now() - 3_600_000)
    const started = Date.now()
    publishDirectory(input, output, (staging) => {
      fs.writeFileSync(path.join(staging, "embeds.json"), "{}")
      fs.utimesSync(path.join(staging, "embeds.json"), hourAgo, hourAgo)
    })
    for (const name of ["embeds.json", ".cudoc-output"])
      expect(
        fs.statSync(path.join(output, name)).mtimeMs,
      ).toBeGreaterThanOrEqual(started - 1000)
  })

  it("leaves the previous output intact when the build throws", () => {
    const { input, output } = workspace()
    seedOwnedOutput(output, "before")
    expect(() =>
      publishDirectory(input, output, () => {
        throw new Error("build failed")
      }),
    ).toThrow("build failed")
    expect(fs.readFileSync(path.join(output, "existing.txt"), "utf8")).toBe(
      "before",
    )
    expect(residue(output)).toEqual([])
  })

  it("keeps the output directory itself and replaces its entries", () => {
    // inotify, which watchers use on Linux, watches the directory, not its
    // path: an output replaced by another directory would no longer be
    // watched, and a development server would miss every later publication.
    const { input, output } = workspace()
    writeFiles(output, OLD)
    const inode = fs.statSync(output).ino
    publishDirectory(input, output, (staging) => writeFiles(staging, NEW))
    expect(fs.statSync(output).ino).toBe(inode)
    expect(contents(output)).toEqual(expected({ ...MARKER, ...NEW }))
    expect(residue(output)).toEqual([])
  })

  it("moves the top-level files in after the directories they describe", () => {
    // A host recompiles when `embeds.json` or `pages.json` changes, and the
    // documents those files point at must be in place by then. `a.json` and
    // `zeta/` sort the wrong way round, so name order alone would fail.
    const { input, output } = workspace()
    writeFiles(output, OLD)
    const files = { ...NEW, "a.json": "first", "zeta/z.json": "last" }
    const arrived = intercept((arm) =>
      publishDirectory(input, output, buildWith(files, arm)),
    )
      .filter(
        (change) =>
          change.name === "renameSync" &&
          path.basename(path.dirname(change.target)) === "out",
      )
      .map((change) => path.basename(change.target))
    expect(arrived).toEqual([
      "added",
      "documents",
      "zeta",
      "a.json",
      "embeds.json",
      "pages.json",
    ])
  })
})

describe("asynchronous publishing", () => {
  it("publishes only after the build settles", async () => {
    const { input, output } = workspace()
    const pending = publishDirectory(input, output, async (staging) => {
      fs.writeFileSync(path.join(staging, "early.txt"), "early")
      await new Promise((resolve) => setTimeout(resolve, 10))
      fs.writeFileSync(path.join(staging, "late.txt"), "late")
    })
    expect(pending).toBeInstanceOf(Promise)
    expect(fs.existsSync(output)).toBe(false)
    await pending
    expect(fs.readFileSync(path.join(output, "early.txt"), "utf8")).toBe(
      "early",
    )
    expect(fs.readFileSync(path.join(output, "late.txt"), "utf8")).toBe("late")
    expect(residue(output)).toEqual([])
  })

  it("restores the previous output when the build rejects", async () => {
    const { input, output } = workspace()
    seedOwnedOutput(output, "before")
    await expect(
      publishDirectory(input, output, async (staging) => {
        fs.writeFileSync(path.join(staging, "partial.txt"), "partial")
        await new Promise((resolve) => setTimeout(resolve, 10))
        throw new Error("print failed")
      }),
    ).rejects.toThrow("print failed")
    expect(fs.readFileSync(path.join(output, "existing.txt"), "utf8")).toBe(
      "before",
    )
    expect(fs.existsSync(path.join(output, "partial.txt"))).toBe(false)
    expect(residue(output)).toEqual([])
  })

  it("refuses a second transaction while one is in flight", async () => {
    const { input, output } = workspace()
    const pending = publishDirectory(input, output, async (staging) => {
      await new Promise((resolve) => setTimeout(resolve, 10))
      fs.writeFileSync(path.join(staging, "page.txt"), "written")
    })
    expect(() => publishDirectory(input, output, () => {})).toThrow(
      new RegExp(`being written by process ${process.pid}`),
    )
    await pending
    expect(residue(output)).toEqual([])
  })
})

describe("a build that was killed", () => {
  it("clears the lock and staging directory it left and publishes", () => {
    const { input, output } = workspace()
    seedOwnedOutput(output, "previous")
    fs.writeFileSync(`${output}.lock`, DEAD)
    fs.mkdirSync(`${output}.cudoc-staging-Ab12Cd`)
    fs.writeFileSync(`${output}.cudoc-staging-Ab12Cd/.cudoc-output`, "cudoc\n")
    publishDirectory(input, output, (staging) => {
      fs.writeFileSync(path.join(staging, "page.txt"), "written")
    })
    expect(fs.readFileSync(path.join(output, "page.txt"), "utf8")).toBe(
      "written",
    )
    expect(residue(output)).toEqual([])
  })

  // The commit's stages as a killed build leaves them. A backup holds the
  // record of names and, under `.cudoc-entries`, the old entries moved so
  // far; its rename to `.committed-` is the commit. The build that follows
  // throws, so what is left to see is what recovery made.
  const RECORD = JSON.stringify({
    outgoing: ["documents", "embeds.json", "gone.json"],
    incoming: ["added", "documents", "embeds.json", "pages.json"],
  })
  const { [".cudoc-output"]: _, ...SAVED } = OLD
  it.each([
    [
      "a backup without a record, as a stopped restore leaves it",
      "previous",
      OLD,
      { ...MARKER },
      OLD,
    ],
    [
      "a backup holding the record and the first entries moved",
      "previous",
      { ...MARKER, "added/c.json": "new c", "embeds.json": "old embeds" },
      {
        ...MARKER,
        ".cudoc-names.json": RECORD,
        ".cudoc-entries/documents/a.json": "old a",
        ".cudoc-entries/documents/b.json": "old b",
        ".cudoc-entries/gone.json": "only before",
      },
      OLD,
    ],
    [
      "a backup holding every old entry, not yet marked committed",
      "previous",
      { ...MARKER, ...NEW },
      {
        ...MARKER,
        ".cudoc-names.json": RECORD,
        ...Object.fromEntries(
          Object.entries(SAVED).map(([name, text]) => [
            `.cudoc-entries/${name}`,
            text,
          ]),
        ),
      },
      OLD,
    ],
    [
      "a committed directory left behind",
      "committed",
      { ...MARKER, ...NEW },
      {
        ...MARKER,
        ".cudoc-names.json": RECORD,
        ".cudoc-entries/gone.json": "only before",
      },
      { ...MARKER, ...NEW },
    ],
  ])("recovers %s", (_, kind, killedOutput, leftover, result) => {
    const { input, output } = workspace()
    writeFiles(output, killedOutput)
    writeFiles(`${output}.${kind}-${crypto.randomUUID()}`, leftover)
    fs.writeFileSync(`${output}.lock`, DEAD)
    expect(() =>
      publishDirectory(input, output, () => {
        throw new Error("stop before committing")
      }),
    ).toThrow("stop before committing")
    expect(contents(output)).toEqual(expected(result))
    expect(residue(output)).toEqual([])
  })

  it("removes a backup whose output was deleted since, leaving no partial copy", () => {
    // A commit never removes the output, so only a person can have; old
    // entries put back into a new, empty directory would be neither output.
    const { input, output } = workspace()
    writeFiles(`${output}.previous-${crypto.randomUUID()}`, {
      ...MARKER,
      ".cudoc-names.json": RECORD,
      ".cudoc-entries/gone.json": "only before",
    })
    fs.writeFileSync(`${output}.lock`, DEAD)
    expect(() =>
      publishDirectory(input, output, () => {
        throw new Error("stop before committing")
      }),
    ).toThrow("stop before committing")
    expect(fs.existsSync(output)).toBe(false)
    expect(residue(output)).toEqual([])
  })

  it("removes a 1.2 backup left without an output, not restoring it", () => {
    // 1.2 moved the whole output aside before the staging directory took its
    // place; its backup has the entries at the top and no record.
    const { input, output } = workspace()
    writeFiles(`${output}.previous-${crypto.randomUUID()}`, {
      ...MARKER,
      "existing.txt": "previous",
    })
    fs.writeFileSync(`${output}.lock`, DEAD)
    expect(() =>
      publishDirectory(input, output, () => {
        throw new Error("stop before committing")
      }),
    ).toThrow("stop before committing")
    expect(fs.existsSync(output)).toBe(false)
    expect(residue(output)).toEqual([])
  })

  it("refuses a backup whose entries are a symbolic link", () => {
    // Following it would move what it points at into the output, where the
    // next commit would remove it as an old entry.
    const { root, input, output } = workspace()
    writeFiles(output, OLD)
    writeFiles(path.join(root, "elsewhere"), { "victim.txt": "the user's" })
    writeFiles(`${output}.previous-${crypto.randomUUID()}`, {
      ...MARKER,
      ".cudoc-names.json": JSON.stringify({ outgoing: [], incoming: [] }),
      ".cudoc-entries": `-> ${path.join(root, "elsewhere")}`,
    })
    fs.writeFileSync(`${output}.lock`, DEAD)
    expect(() => publishDirectory(input, output, () => {})).toThrow(
      /unreadable publication backup/,
    )
    expect(contents(path.join(root, "elsewhere"))).toEqual({
      "victim.txt": "the user's",
    })
    expect(contents(output)).toEqual(expected(OLD))
    expect(fs.existsSync(`${output}.lock`)).toBe(false)
  })

  it("refuses a record that names anything but an entry of the output", () => {
    const { root, input, output } = workspace()
    writeFiles(output, OLD)
    writeFiles(root, { "victim.txt": "the user's" })
    const backup = `${output}.previous-${crypto.randomUUID()}`
    writeFiles(backup, {
      ...MARKER,
      ".cudoc-names.json": JSON.stringify({
        outgoing: [],
        incoming: ["../victim.txt"],
      }),
    })
    fs.writeFileSync(`${output}.lock`, DEAD)
    expect(() => publishDirectory(input, output, () => {})).toThrow(
      /unreadable publication record/,
    )
    expect(fs.readFileSync(path.join(root, "victim.txt"), "utf8")).toBe(
      "the user's",
    )
    expect(contents(output)).toEqual(expected(OLD))
    expect(fs.existsSync(`${output}.lock`)).toBe(false)
  })

  it("recovers a lock that names no process at all", () => {
    // Only a lock written some other way can be empty: cudoc links its lock
    // into place with the id already in it.
    const { input, output } = workspace()
    fs.writeFileSync(`${output}.lock`, "")
    publishDirectory(input, output, (staging) => {
      fs.writeFileSync(path.join(staging, "page.txt"), "written")
    })
    expect(fs.readFileSync(path.join(output, "page.txt"), "utf8")).toBe(
      "written",
    )
    expect(residue(output)).toEqual([])
  })

  it("reports a live holder by its id, whoever it is", () => {
    const { input, output } = workspace()
    fs.writeFileSync(`${output}.lock`, String(process.ppid))
    expect(() => publishDirectory(input, output, () => {})).toThrow(
      `is being written by process ${process.ppid}; wait for it to finish`,
    )
    expect(fs.readFileSync(`${output}.lock`, "utf8")).toBe(String(process.ppid))
    fs.rmSync(`${output}.lock`)
  })

  it("leaves a directory it does not own alone", () => {
    const { input, output } = workspace()
    fs.writeFileSync(`${output}.lock`, DEAD)
    fs.mkdirSync(`${output}.cudoc-staging-Mn45Bv`)
    publishDirectory(input, output, () => {})
    expect(residue(output)).toEqual(["out.cudoc-staging-Mn45Bv"])
  })

  // A backup or staging name with some other marker, or with none, is a
  // directory someone else put there: recovery must neither move it into
  // place, where the next commit would remove it as the old output, nor
  // remove it outright.
  it.each([
    ["a marker with other text", "cudoc"],
    ["a marker that only starts like cudoc's", "cudoc\nmine\n"],
    ["an empty marker", ""],
  ])(
    "keeps a backup whose output is missing when it carries %s",
    (_, marker) => {
      const { input, output } = workspace()
      const backup = `${output}.previous-${crypto.randomUUID()}`
      fs.mkdirSync(backup)
      fs.writeFileSync(path.join(backup, ".cudoc-output"), marker)
      fs.writeFileSync(path.join(backup, "notes.txt"), "the user's")
      fs.writeFileSync(`${output}.lock`, DEAD)
      publishDirectory(input, output, (staging) => {
        fs.writeFileSync(path.join(staging, "page.txt"), "written")
      })
      expect(fs.readFileSync(path.join(backup, "notes.txt"), "utf8")).toBe(
        "the user's",
      )
      expect(fs.existsSync(path.join(output, "notes.txt"))).toBe(false)
      expect(fs.readFileSync(path.join(output, "page.txt"), "utf8")).toBe(
        "written",
      )
    },
  )

  it("keeps a backup and a staging directory it does not own beside an existing output", () => {
    const { input, output } = workspace()
    seedOwnedOutput(output, "previous")
    const backup = `${output}.previous-${crypto.randomUUID()}`
    const staging = `${output}.cudoc-staging-Xy34Zw`
    for (const dir of [backup, staging]) {
      fs.mkdirSync(dir)
      fs.writeFileSync(path.join(dir, ".cudoc-output"), "not cudoc\n")
      fs.writeFileSync(path.join(dir, "notes.txt"), "the user's")
    }
    publishDirectory(input, output, () => {})
    for (const dir of [backup, staging])
      expect(fs.readFileSync(path.join(dir, "notes.txt"), "utf8")).toBe(
        "the user's",
      )
  })

  it("does not follow a symlink named like a backup", () => {
    const { root, input, output } = workspace()
    const target = path.join(root, "elsewhere")
    seedOwnedOutput(target, "the user's")
    const backup = `${output}.previous-${crypto.randomUUID()}`
    fs.symlinkSync(target, backup)
    publishDirectory(input, output, () => {})
    expect(fs.lstatSync(backup).isSymbolicLink()).toBe(true)
    expect(fs.readFileSync(path.join(target, "existing.txt"), "utf8")).toBe(
      "the user's",
    )
  })

  it("keeps a copy of an output whose name cudoc would not have chosen", () => {
    // cudoc names a backup `.previous-<uuid>`, a committed directory
    // `.committed-<uuid>` and a staging directory `.cudoc-staging-` and six
    // letters or digits; a copy someone made by hand, carrying the marker it
    // was copied with, is none of them.
    const { input, output } = workspace()
    seedOwnedOutput(output, "previous")
    const copies = [
      "out.previous-backup",
      "out.committed-backup",
      "out.tmp-backup",
      "out.cudoc-staging-backup-copy",
    ]
    for (const name of copies)
      seedOwnedOutput(path.join(path.dirname(output), name), "the user's")
    publishDirectory(input, output, () => {})
    expect(residue(output).sort()).toEqual([...copies].sort())
  })

  it("recovers a staging directory under the name mkdtemp gave it", () => {
    const { input, output } = workspace()
    fs.writeFileSync(`${output}.lock`, DEAD)
    const leftover = fs.mkdtempSync(`${output}.cudoc-staging-`)
    fs.writeFileSync(path.join(leftover, ".cudoc-output"), "cudoc\n")
    publishDirectory(input, output, () => {})
    expect(residue(output)).toEqual([])
  })

  it("does not follow a symlink named like a staging directory", () => {
    const { root, input, output } = workspace()
    const target = path.join(root, "elsewhere")
    seedOwnedOutput(target, "the user's")
    const staging = `${output}.cudoc-staging-Qw12Er`
    fs.symlinkSync(target, staging)
    publishDirectory(input, output, () => {})
    expect(fs.lstatSync(staging).isSymbolicLink()).toBe(true)
    expect(fs.readFileSync(path.join(target, "existing.txt"), "utf8")).toBe(
      "the user's",
    )
  })

  it("releases the lock when a leftover cannot be removed, and finishes the removal next time", () => {
    // A file an editor holds open on Windows, or a directory without write
    // permission, stops the removal partway. The marker goes last, so what
    // is left is still recognised, and the lock does not outlive the attempt.
    const { input, output } = workspace()
    const leftover = `${output}.cudoc-staging-Zx98Cv`
    fs.mkdirSync(path.join(leftover, "held"), { recursive: true })
    fs.writeFileSync(path.join(leftover, ".cudoc-output"), "cudoc\n")
    fs.writeFileSync(path.join(leftover, "held/page.txt"), "held")
    const remove = fs.rmSync
    const spy = vi
      .spyOn(fs, "rmSync")
      .mockImplementation((target, options): void => {
        if (path.basename(String(target)) === "held") {
          const busy = new Error(
            "EBUSY: resource busy",
          ) as NodeJS.ErrnoException
          busy.code = "EBUSY"
          throw busy
        }
        return remove(target, options)
      })
    try {
      expect(() => publishDirectory(input, output, () => {})).toThrow(/EBUSY/)
    } finally {
      spy.mockRestore()
    }
    expect(fs.existsSync(`${output}.lock`)).toBe(false)
    expect(fs.readFileSync(path.join(leftover, ".cudoc-output"), "utf8")).toBe(
      "cudoc\n",
    )
    publishDirectory(input, output, (staging) => {
      fs.writeFileSync(path.join(staging, "page.txt"), "written")
    })
    expect(fs.existsSync(leftover)).toBe(false)
    expect(fs.readFileSync(path.join(output, "page.txt"), "utf8")).toBe(
      "written",
    )
    expect(residue(output)).toEqual([])
  })

  it("touches nothing when another process claims the stale lock first", () => {
    // Two processes find the same stale lock. The other one renames it away
    // first, so this one's rename finds nothing; by the time this one looks
    // again, the other holds the lock and has a staging directory of its own.
    // This one must neither remove that directory nor take the lock over.
    const { input, output } = workspace()
    fs.writeFileSync(`${output}.lock`, DEAD)
    const winner = `${output}.cudoc-staging-winner`
    const rename = fs.renameSync
    const spy = vi
      .spyOn(fs, "renameSync")
      .mockImplementation((from, to): void => {
        // The transaction works on the real path, which on macOS differs
        // from the temporary directory's spelling, so match by name.
        if (path.basename(String(from)) !== "out.lock") return rename(from, to)
        fs.writeFileSync(from, String(process.ppid))
        fs.mkdirSync(winner)
        fs.writeFileSync(path.join(winner, ".cudoc-output"), "cudoc\n")
        const gone = new Error("ENOENT: no such file") as NodeJS.ErrnoException
        gone.code = "ENOENT"
        throw gone
      })
    try {
      expect(() => publishDirectory(input, output, () => {})).toThrow(
        `is being written by process ${process.ppid}; wait for it to finish`,
      )
    } finally {
      spy.mockRestore()
    }
    expect(fs.existsSync(path.join(winner, ".cudoc-output"))).toBe(true)
    expect(fs.readFileSync(`${output}.lock`, "utf8")).toBe(String(process.ppid))
    fs.rmSync(`${output}.lock`)
  })
})

const busy = () => {
  const error = new Error("EBUSY: resource busy") as NodeJS.ErrnoException
  error.code = "EBUSY"
  return error
}

describe.each([
  ["an ordinary commit", OLD, NEW],
  [
    "a commit whose names change case, type or target",
    OLD_AWKWARD,
    NEW_AWKWARD,
  ],
])("%s", (_, oldFiles, newFiles) => {
  const killed = new Error("killed")
  const isCommit = (change: Change) =>
    change.name === "renameSync" &&
    path.basename(change.target).startsWith("out.committed-")

  /** The changes an uninterrupted publication makes after its build. */
  const dryRun = () => {
    const { input, output } = workspace()
    writeFiles(output, oldFiles)
    const changes = intercept((arm) =>
      publishDirectory(input, output, buildWith(newFiles, arm)),
    )
    expect(contents(output)).toEqual(expected({ ...MARKER, ...newFiles }))
    return changes
  }

  /**
   * Seeds the old output and publishes the new one, killed at the `at`-th
   * change after the build: that change and every one after it never
   * happen, the restore and the cleanup included, and the lock stays behind.
   */
  const killCommit = (at: number) => {
    const space = workspace()
    writeFiles(space.output, oldFiles)
    const inode = fs.statSync(space.output).ino
    expect(() =>
      intercept(
        (arm) =>
          publishDirectory(space.input, space.output, buildWith(newFiles, arm)),
        (change) => (change.index >= at ? killed : undefined),
      ),
    ).toThrow(killed)
    return { ...space, inode }
  }

  /**
   * Takes over the dead lock with a publication whose build throws, so all
   * it does is recover; killed at its `at`-th change when one is given,
   * counting from the lock. Returns how many changes it made.
   */
  const recover = (input: string, output: string, at = Infinity) => {
    fs.writeFileSync(`${output}.lock`, DEAD)
    let changes = 0
    expect(() =>
      intercept(
        (arm) => {
          arm()
          publishDirectory(input, output, () => {
            throw new Error("recovered")
          })
        },
        (change) => {
          changes = change.index
          return change.index >= at ? killed : undefined
        },
      ),
    ).toThrow(at === Infinity ? "recovered" : killed.message)
    return changes
  }

  it("recovers the whole old or the whole new output wherever the build was killed", () => {
    const changes = dryRun()
    const commit = changes.find(isCommit)!.index
    const before = expected(oldFiles)
    const after = expected({ ...MARKER, ...newFiles })
    const stages = new Set<string>()
    for (let at = 1; at <= changes.length; at++) {
      const { input, output, inode } = killCommit(at)
      for (const name of residue(output))
        stages.add(
          ["lock", "cudoc-staging", "previous", "committed"].find((kind) =>
            name.startsWith(`out.${kind}`),
          ) ?? name,
        )
      const left = JSON.stringify(contents(output))
      if (left !== JSON.stringify(before) && left !== JSON.stringify(after))
        stages.add("mixed")
      recover(input, output)
      expect(contents(output), `killed at change ${at}`).toEqual(
        at <= commit ? before : after,
      )
      expect(fs.statSync(output).ino).toBe(inode)
      expect(residue(output)).toEqual([])
    }
    // The kills reached every stage: a backup with an output half moved, a
    // committed directory, and a staging directory and lock throughout.
    expect([...stages].sort()).toEqual([
      "committed",
      "cudoc-staging",
      "lock",
      "mixed",
      "previous",
    ])
  }, 60_000)

  // Some hundreds of publications, which take seconds beside other suites.
  it("finishes a recovery that was itself killed partway", () => {
    // Every kill that leaves a backup is recovered by a publication killed
    // at each of its changes in turn, from taking the lock on, and then by
    // one that runs to the end. Only the two leftovers the reference says
    // recovery leaves may remain: the lock's own temporary files, and an
    // empty staging directory from a kill before its marker was written.
    const total = dryRun().length
    const before = expected(oldFiles)
    let recoveries = 0
    for (let at = 1; at <= total; at++) {
      const probe = killCommit(at)
      if (!residue(probe.output).some((name) => name.startsWith("out.prev")))
        continue
      const steps = recover(probe.input, probe.output)
      expect(contents(probe.output)).toEqual(before)
      for (let step = 1; step <= steps; step++) {
        const { input, output, inode } = killCommit(at)
        recover(input, output, step)
        recover(input, output)
        expect(
          contents(output),
          `commit killed at ${at}, recovery at ${step}`,
        ).toEqual(before)
        expect(fs.statSync(output).ino).toBe(inode)
        const unrecovered = (name: string) =>
          name.startsWith("out.lock.") ||
          (name.startsWith("out.cudoc-staging-") &&
            fs.readdirSync(path.join(path.dirname(output), name)).length === 0)
        expect(residue(output).filter((name) => !unrecovered(name))).toEqual([])
        recoveries++
      }
    }
    expect(recoveries).toBeGreaterThan(0)
  }, 60_000)

  it("restores the previous output whichever rename fails", () => {
    // A rename can fail in a running process, as one does on Windows while
    // another program holds a file open. Each of the commit's renames fails
    // once here, the last being the rename that marks the commit done.
    const renames = dryRun().filter((change) => change.name === "renameSync")
    expect(isCommit(renames.at(-1)!)).toBe(true)
    for (let failing = 1; failing <= renames.length; failing++) {
      const { input, output } = workspace()
      writeFiles(output, oldFiles)
      const inode = fs.statSync(output).ino
      let count = 0
      expect(() =>
        intercept(
          (arm) => publishDirectory(input, output, buildWith(newFiles, arm)),
          (change) =>
            change.name === "renameSync" && ++count === failing
              ? busy()
              : undefined,
        ),
      ).toThrow(/EBUSY/)
      expect(contents(output), `rename ${failing} failed`).toEqual(
        expected(oldFiles),
      )
      expect(fs.statSync(output).ino).toBe(inode)
      expect(residue(output)).toEqual([])
    }
  })
})

describe("a restore", () => {
  it("dates the files it puts back, for a dev server that saw the new ones", () => {
    // The old files return with the times they were written, which a watcher
    // that has seen the new ones would take as nothing new.
    const { input, output } = workspace()
    writeFiles(output, OLD)
    const hourAgo = new Date(Date.now() - 3_600_000)
    fs.utimesSync(path.join(output, "embeds.json"), hourAgo, hourAgo)
    const started = Date.now()
    expect(() =>
      intercept(
        (arm) => publishDirectory(input, output, buildWith(NEW, arm)),
        (change) =>
          change.name === "renameSync" &&
          path.basename(change.target).startsWith("out.committed-")
            ? busy()
            : undefined,
      ),
    ).toThrow(/EBUSY/)
    expect(contents(output)).toEqual(expected(OLD))
    expect(
      fs.statSync(path.join(output, "embeds.json")).mtimeMs,
    ).toBeGreaterThanOrEqual(started - 1000)
  })
})

describe("a lock that names this process", () => {
  it("is taken over when it is older than the process", () => {
    const { input, output } = workspace()
    const lock = `${output}.lock`
    fs.writeFileSync(lock, String(process.pid))
    const before = Date.now() / 1000 - process.uptime() - 60
    fs.utimesSync(lock, before, before)
    publishDirectory(input, output, (staging) =>
      fs.writeFileSync(path.join(staging, "page.txt"), "written"),
    )
    expect(fs.readFileSync(path.join(output, "page.txt"), "utf8")).toBe(
      "written",
    )
    expect(residue(output)).toEqual([])
  })
})
