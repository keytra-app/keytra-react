import { mkdir, readFile, writeFile } from "node:fs/promises";
import { dirname, relative } from "node:path";

export type WriteStatus = "created" | "updated" | "unchanged";

export const isMissing = (error: unknown): boolean =>
  error instanceof Error &&
  "code" in error &&
  (error.code === "ENOENT" || error.code === "ENOTDIR");

export async function readOptional(path: string): Promise<string | null> {
  try {
    return await readFile(path, "utf8");
  } catch (error) {
    if (isMissing(error)) return null;
    throw error;
  }
}

/** Writes only when the content differs, so watchers and git stay quiet. Logs the outcome. */
export async function writeIfChanged(
  cwd: string,
  path: string,
  content: string,
  quiet = false,
): Promise<WriteStatus> {
  const existing = await readOptional(path);
  const status = existing === null ? "created" : existing === content ? "unchanged" : "updated";
  if (status !== "unchanged") {
    await mkdir(dirname(path), { recursive: true });
    await writeFile(path, content);
  }
  if (!quiet || status !== "unchanged") console.log(`${status.padEnd(9)} ${relative(cwd, path)}`);
  return status;
}
