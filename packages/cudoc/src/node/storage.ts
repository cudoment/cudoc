import fs from "node:fs"
import path from "node:path"
import crypto from "node:crypto"

export const hash = (value: string) =>
  crypto.createHash("sha256").update(value).digest("hex")
export const posix = (value: string) => value.split(path.sep).join("/")
export function contained(root: string, target: string): boolean {
  const relative = path.relative(root, target)
  return (
    relative === "" ||
    (relative !== ".." &&
      !relative.startsWith(`..${path.sep}`) &&
      !path.isAbsolute(relative))
  )
}
export function realPath(target: string): string {
  const absolute = path.resolve(target)
  if (fs.existsSync(absolute)) return fs.realpathSync(absolute)
  return path.join(realPath(path.dirname(absolute)), path.basename(absolute))
}
export function safePath(root: string, relative: string): string {
  const target = path.resolve(root, relative)
  if (
    !contained(realPath(root), realPath(target)) ||
    target === path.resolve(root)
  )
    throw new Error(`cudoc: path escapes document root: ${relative}`)
  return target
}
/**
 * Every file under `root` with one of the extensions, sorted, as absolute
 * paths. Dot entries and `node_modules` are always skipped; `exclude` is asked
 * about each remaining entry's POSIX path relative to `root`, and a directory
 * it excludes is not entered, so a symlink inside one is never seen.
 */
export function sourceFiles(
  root: string,
  extensions = [".md", ".mdx"],
  options: { exclude?: (relative: string) => boolean } = {},
): string[] {
  const base = path.resolve(root)
  const walk = (dir: string): string[] =>
    fs
      .readdirSync(dir, { withFileTypes: true })
      .sort((a, b) => a.name.localeCompare(b.name, "en"))
      .flatMap((entry) => {
        if (entry.name.startsWith(".") || entry.name === "node_modules")
          return []
        const file = path.join(dir, entry.name)
        if (options.exclude?.(posix(path.relative(base, file)))) return []
        if (entry.isSymbolicLink())
          throw new Error(`cudoc: symlink in source tree: ${file}`)
        if (entry.isDirectory()) return walk(file)
        return extensions.includes(path.extname(file).toLowerCase())
          ? [file]
          : []
      })
  return walk(base)
}
export function writeJson(file: string, value: unknown) {
  fs.mkdirSync(path.dirname(file), { recursive: true })
  fs.writeFileSync(file, JSON.stringify(value))
}

/**
 * Creates the lock already holding this process's id, or fails with `EEXIST`.
 *
 * The id is written to a file of this process's own and linked into place:
 * `link` fails when the lock exists, as an exclusive open does, and no other
 * process ever reads the lock before the id is in it. A file system without
 * hard links gets the exclusive open instead, and the id right after it.
 */
function createLock(lock: string): void {
  const pending = `${lock}.${process.pid}-${crypto.randomUUID()}`
  fs.writeFileSync(pending, String(process.pid))
  try {
    fs.linkSync(pending, lock)
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "EEXIST") throw error
    const fd = fs.openSync(lock, "wx")
    try {
      fs.writeSync(fd, String(process.pid))
    } finally {
      fs.closeSync(fd)
    }
  } finally {
    fs.rmSync(pending, { force: true })
  }
}

/** The process id a lock file names, or `NaN` when it names none. */
const holderOf = (lock: string): number => {
  try {
    return Number.parseInt(fs.readFileSync(lock, "utf8"), 10)
  } catch {
    return Number.NaN
  }
}

/**
 * Whether the process a lock names still holds it. This process's own id in
 * a lock older than the process is another's: a container hands out the same
 * ids at every start, and one stopped during a build leaves its lock behind.
 * A file system may cut a file's time to two seconds, so one that close to
 * the start is taken as this process's own.
 */
const holds = (lock: string, holder: number): boolean => {
  if (!Number.isInteger(holder) || holder <= 0 || !processAlive(holder))
    return false
  if (holder !== process.pid) return true
  try {
    const started = Date.now() - process.uptime() * 1000
    return fs.statSync(lock).mtimeMs >= started - 2000
  } catch {
    // Gone since it was read, so the next attempt settles it.
    return false
  }
}

const heldByAnother = new WeakSet<Error>()

const busy = (output: string, holder: number) => {
  const error = new Error(
    `cudoc: ${output} is being written by process ${holder}; wait for it to finish`,
  )
  if (holder !== process.pid) heldByAnother.add(error)
  return error
}

/** Whether a publication failed only because another process was writing. */
export const isHeldByAnother = (error: unknown): boolean =>
  error instanceof Error && heldByAnother.has(error)

/**
 * Takes the lock beside an output directory, holding this process's id, and
 * then recovers what a killed build left there.
 *
 * A lock whose process is gone was left by a build that was killed. A lock
 * held by a live process is a build still running, which is reported by name
 * rather than as `EEXIST`. A stale lock is claimed by renaming it, which only
 * one process can do to that file, and the lock is then taken again before
 * anything else is touched. A process that found the same stale lock but
 * renames after another has already taken the lock over finds a live id in
 * what it moved, puts it back and reports that build instead of taking the
 * lock from it; one that finds the stale lock already gone tries the lock
 * again, and gets either the lock or the name of the process that did.
 *
 * The staging directory, the backup and the committed directory a killed
 * build was working with are recovered only by the process holding the lock.
 * A running build's own directories exist only while it holds the lock, so
 * whatever recovery finds belongs to no build, and a process that lost the
 * lock cannot remove the staging directory of the one that won it. The one
 * window left is between reading a dead id and renaming: a rename that moves
 * a lock another process took over in that moment is put back, but a third
 * process can create the lock while it is away. Closing that would need a
 * rename conditioned on the file's identity, which the file system does not
 * offer.
 */
function acquireLock(lock: string, output: string): void {
  for (;;) {
    try {
      createLock(lock)
      break
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "EEXIST") throw error
    }
    const holder = holderOf(lock)
    if (holds(lock, holder)) throw busy(output, holder)
    const claimed = `${lock}.stale-${process.pid}-${crypto.randomUUID()}`
    try {
      fs.renameSync(lock, claimed)
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error
      // Another process claimed the stale lock first. Whoever takes the lock
      // next recovers the leftovers; this one touches nothing until then.
      continue
    }
    const moved = holderOf(claimed)
    if (moved !== holder && holds(claimed, moved)) {
      try {
        fs.linkSync(claimed, lock)
      } catch {
        // A lock is back in place already; the one moved here is not needed.
      }
      fs.rmSync(claimed, { force: true })
      throw busy(output, moved)
    }
    fs.rmSync(claimed, { force: true })
  }
  // A leftover that cannot be moved or removed ends this publication, and
  // the lock goes with it, so the next one in this process can try again.
  try {
    recoverLeftovers(output)
  } catch (error) {
    fs.rmSync(lock, { force: true })
    throw error
  }
}

const OWNER_MARKER = ".cudoc-output"
const OWNER_TEXT = "cudoc\n"

/**
 * Whether `dir` is a directory cudoc wrote: a real directory, not a link to
 * one, holding the ownership marker with exactly cudoc's text. Replacing an
 * output and recovering a killed build's leftovers both ask this, so nothing
 * is moved or removed on a weaker test than the one that guards the output.
 */
function ownedDirectory(dir: string): boolean {
  try {
    if (!fs.lstatSync(dir).isDirectory()) return false
    const marker = path.join(dir, OWNER_MARKER)
    return (
      fs.lstatSync(marker).isFile() &&
      fs.readFileSync(marker, "utf8") === OWNER_TEXT
    )
  } catch {
    return false
  }
}

/**
 * Removes a directory `ownedDirectory` accepts, its marker last. A removal
 * that stops partway, a process killed or a file that cannot go, leaves a
 * directory that is still owned, which the next recovery finishes.
 */
function removeOwned(dir: string): void {
  if (!fs.existsSync(dir)) return
  for (const entry of fs.readdirSync(dir))
    if (entry !== OWNER_MARKER)
      fs.rmSync(path.join(dir, entry), { recursive: true, force: true })
  fs.rmSync(dir, { recursive: true, force: true })
}

const UUID = "[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}"
const escape = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")
/** The staging prefix; `mkdtempSync` appends six letters or digits to it. */
const STAGING = ".cudoc-staging-"
/** A commit in progress: `<output>.previous-<uuid>`. */
const BACKUP = ".previous-"
/** A commit that is done and only has its old entries left to remove. */
const COMMITTED = ".committed-"
/** Inside a backup: the old output's entries, kept apart from the record. */
const SAVED = ".cudoc-entries"
/** Inside a backup: the names the output held and the names that come in. */
const RECORD = ".cudoc-names.json"

/**
 * What a backup records before any entry moves: `outgoing`, the output's own
 * entries, and `incoming`, the staging directory's, both without the marker.
 */
type NameRecord = { outgoing: string[]; incoming: string[] }

/** Whether anything is at `target`, a dangling symbolic link included. */
function present(target: string): boolean {
  try {
    fs.lstatSync(target)
    return true
  } catch {
    return false
  }
}

/** A directory's entries other than the ownership marker. */
const entriesOf = (dir: string) =>
  fs.readdirSync(dir).filter((name) => name !== OWNER_MARKER)

/**
 * The record a backup holds, or `undefined` when it holds none. A record that
 * does not parse, or names anything but a plain entry other than the marker,
 * is not one cudoc wrote, and restoring by it could remove what it names, so
 * it fails the publication instead.
 */
function readRecord(backup: string): NameRecord | undefined {
  const file = path.join(backup, RECORD)
  if (!present(file)) return undefined
  const entry = (name: unknown) =>
    typeof name === "string" &&
    name === path.basename(name) &&
    !["", ".", "..", OWNER_MARKER].includes(name)
  try {
    const record = JSON.parse(fs.readFileSync(file, "utf8")) as NameRecord
    if (
      [record.outgoing, record.incoming].every(
        (names) => Array.isArray(names) && names.every(entry),
      )
    )
      return record
  } catch {
    // Reported below with the record's path.
  }
  throw new Error(`cudoc: unreadable publication record: ${file}`)
}

/** Dates every file at the top of `dir` now, for a development server. */
function touchFiles(dir: string): void {
  // A watcher such as webpack's watchpack takes a change only when the file's
  // modification time is not older than the compilation it waits on, and a
  // rename keeps the time the file was written to staging, which can be
  // long before. Each touch is also a change event of its own.
  const now = new Date()
  for (const entry of fs.readdirSync(dir, { withFileTypes: true }))
    if (entry.isFile()) fs.utimesSync(path.join(dir, entry.name), now, now)
}

/**
 * Turns `output` back into what it held before the commit `backup` belongs
 * to, and removes the backup. Used for a failed commit and for one a killed
 * build left, and safe to run again when it stops partway.
 *
 * Every move is a rename, so an old entry is always in exactly one place: in
 * the output until it reaches the backup. An incoming name in the output is
 * therefore a new entry when the output never held that name or the backup
 * now holds it, and only then is it removed. Every entry in the backup then
 * moves back, and the top-level files are dated now, so a development server
 * that saw the new files sees the old ones return. A backup gets its name
 * with the record already in it, so one without a record is a restore that
 * stopped while removing the backup, with every entry already back, and it
 * only goes. This commit never removes the output, so one that is gone was
 * deleted by hand since, or is a 1.2 build's, which moved the whole output
 * aside; its backup only goes too, as one without a record cannot be told
 * from a partial copy, which would be neither output.
 */
function restore(output: string, backup: string): void {
  if (!present(output)) return removeOwned(backup)
  const record = readRecord(backup)
  const saved = path.join(backup, SAVED)
  const holdsEntries = present(saved)
  if (holdsEntries && !fs.lstatSync(saved).isDirectory())
    throw new Error(`cudoc: unreadable publication backup: ${backup}`)
  // Names are compared as the directories list them. On a file system that
  // ignores case or Unicode normalization, as macOS and Windows do by
  // default, looking up a new `guide.html` would find an old `Guide.html`.
  const kept = new Set(holdsEntries ? fs.readdirSync(saved) : [])
  let changed = false
  if (record) {
    const held = new Set(record.outgoing)
    const found = new Set(fs.readdirSync(output))
    for (const name of record.incoming)
      if (found.has(name) && (!held.has(name) || kept.has(name))) {
        fs.rmSync(path.join(output, name), { recursive: true, force: true })
        changed = true
      }
  }
  for (const name of kept) {
    fs.renameSync(path.join(saved, name), path.join(output, name))
    changed = true
  }
  if (changed) touchFiles(output)
  removeOwned(backup)
}

/**
 * Replaces the entries of an existing output with the staging directory's,
 * keeping the output directory itself. A watcher that follows the directory
 * rather than its path, as inotify on Linux does, would lose it if the
 * directory were replaced, and see no later publication.
 *
 * The backup is prepared inside the staging directory with its marker and
 * the record, and renamed beside the output before any entry moves, so it
 * never stands there without them; until then, recovery removes it with the
 * staging directory. Old entries no new entry replaces leave first. Each
 * incoming name then replaces its old entry, if any, directories first, so
 * the files a host watches at the top land after what they describe. The
 * backup's rename to `<output>.committed-<uuid>` is the commit: before it,
 * the output is restored; after it, the old entries are only removed.
 */
function replaceEntries(output: string, staging: string): void {
  const outgoing = entriesOf(output)
  const held = new Set(outgoing)
  const directories: string[] = []
  const others: string[] = []
  for (const name of entriesOf(staging).sort())
    (fs.lstatSync(path.join(staging, name)).isDirectory()
      ? directories
      : others
    ).push(name)
  const incoming = [...directories, ...others]
  const arriving = new Set(incoming)
  const id = crypto.randomUUID()
  const prepared = path.join(staging, `.cudoc-backup-${id}`)
  fs.mkdirSync(path.join(prepared, SAVED), { recursive: true })
  fs.writeFileSync(path.join(prepared, OWNER_MARKER), OWNER_TEXT)
  const record: NameRecord = { outgoing, incoming }
  fs.writeFileSync(path.join(prepared, RECORD), JSON.stringify(record))
  const backup = `${output}${BACKUP}${id}`
  fs.renameSync(prepared, backup)
  const save = (name: string) =>
    fs.renameSync(path.join(output, name), path.join(backup, SAVED, name))
  const committed = `${output}${COMMITTED}${id}`
  try {
    for (const name of outgoing) if (!arriving.has(name)) save(name)
    for (const name of incoming) {
      if (held.has(name)) save(name)
      fs.renameSync(path.join(staging, name), path.join(output, name))
    }
    fs.renameSync(backup, committed)
  } catch (error) {
    restore(output, backup)
    throw error
  }
  try {
    touchFiles(output)
  } finally {
    removeOwned(committed)
  }
}

/**
 * Finishes what a killed build left beside `output`: a backup restores the
 * previous output, and a committed directory and a staging directory are
 * removed. Called only with the lock held, so nothing found here is a running
 * build's.
 *
 * Only the names this module gives are considered, `<output>.previous-<uuid>`
 * for a backup, `<output>.committed-<uuid>` for a committed directory and
 * `<output>.cudoc-staging-` and the six letters or digits `mkdtemp` appends
 * for a staging directory, and only when the directory is owned, so a copy of
 * an output someone made by hand under another name is never touched.
 */
function recoverLeftovers(output: string): void {
  const dir = path.dirname(output)
  const name = escape(path.basename(output))
  const named = (infix: string, suffix: string) =>
    new RegExp(`^${name}${escape(infix)}${suffix}$`)
  const backup = named(BACKUP, UUID)
  const committed = named(COMMITTED, UUID)
  const staging = named(STAGING, "[A-Za-z0-9]{6}")
  for (const entry of fs.readdirSync(dir)) {
    const leftover = path.join(dir, entry)
    if (backup.test(entry) && ownedDirectory(leftover))
      restore(output, leftover)
    else if (
      (committed.test(entry) || staging.test(entry)) &&
      ownedDirectory(leftover)
    )
      removeOwned(leftover)
  }
}

/** Whether a process id names a running process this user can see. */
function processAlive(pid: number): boolean {
  try {
    process.kill(pid, 0)
    return true
  } catch (error) {
    // EPERM: it exists but belongs to someone else, which still means running.
    return (error as NodeJS.ErrnoException).code === "EPERM"
  }
}

/**
 * Only replace directories bearing our ownership marker. Never delete arbitrary output.
 *
 * The build writes into a staging directory, and the commit replaces the
 * output's entries with it while the output directory stays the same one
 * (see `replaceEntries`). A process killed at any point leaves what the next
 * publication turns into the whole previous output or the whole new one.
 *
 * `inputRoots` are the directories the build reads; the output may not sit
 * inside or around any of them. A build callback may be synchronous or
 * asynchronous. The return value of `build` is what decides: a thenable defers
 * the commit until it settles and makes this function return a promise,
 * anything else commits immediately and returns nothing. The overloads are a
 * convenience; the runtime check is the authority.
 */
export function publishDirectory(
  inputRoots: string | string[],
  outputRoot: string,
  build: (staging: string) => void,
): void
export function publishDirectory(
  inputRoots: string | string[],
  outputRoot: string,
  build: (staging: string) => Promise<void>,
): Promise<void>
export function publishDirectory(
  inputRoots: string | string[],
  outputRoot: string,
  build: (staging: string) => void | Promise<void>,
): void | Promise<void> {
  if (fs.existsSync(outputRoot) && fs.lstatSync(outputRoot).isSymbolicLink())
    throw new Error("cudoc: output directory must not be a symlink")
  const output = realPath(outputRoot)
  for (const inputRoot of [inputRoots].flat()) {
    const input = realPath(inputRoot)
    if (contained(input, output) || contained(output, input))
      throw new Error("cudoc: input and output directories overlap")
  }
  fs.mkdirSync(path.dirname(output), { recursive: true })
  if (fs.existsSync(output) && !ownedDirectory(output))
    throw new Error(`cudoc: refusing to replace unowned directory: ${output}`)
  const lock = `${output}.lock`
  acquireLock(lock, output)
  let staging: string
  try {
    staging = fs.mkdtempSync(`${output}${STAGING}`)
  } catch (error) {
    fs.unlinkSync(lock)
    throw error
  }
  const commit = () => {
    // A first publication has no directory to keep, and one rename puts the
    // whole staging directory in place.
    if (fs.existsSync(output)) replaceEntries(output, staging)
    else {
      fs.renameSync(staging, output)
      touchFiles(output)
    }
  }
  const cleanup = () => {
    removeOwned(staging)
    fs.unlinkSync(lock)
  }
  let result: void | Promise<void>
  try {
    fs.writeFileSync(path.join(staging, OWNER_MARKER), OWNER_TEXT)
    result = build(staging)
  } catch (error) {
    cleanup()
    throw error
  }
  const pending = result as Promise<void> | undefined
  if (typeof pending?.then !== "function") {
    try {
      commit()
    } finally {
      cleanup()
    }
    return
  }
  return pending.then(commit).finally(cleanup)
}
