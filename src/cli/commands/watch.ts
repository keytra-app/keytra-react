import { watch as watchDirectory, type FSWatcher } from "node:fs";
import { dirname, join, relative, resolve } from "node:path";
import { createClient, redact } from "../client";
import { writeIfChanged } from "../files";
import { loadConfig, type GlobalOptions } from "../load-config";
import { findSources, readSources, sourceMessages } from "../sources";
import { writeIndex } from "../codegen";
import { renderTypes } from "../typegen";
import { pullWithConfig } from "./pull";
import { pushWithConfig } from "./push";

const DEBOUNCE_MS = 400;

interface WatchOptions extends GlobalOptions {
  /** Also push every saved source file to Keytra. Off by default: saves stay local. */
  push: boolean;
  poll: string | undefined;
}

export async function watch(options: WatchOptions): Promise<void> {
  const { cwd, push } = options;
  // Never prune while watching: a half-edited file must not delete server keys.
  const config = { ...(await loadConfig(options)), prune: false };
  const seconds = options.poll === undefined ? undefined : Number(options.poll);
  if (seconds !== undefined && !(seconds >= 1)) {
    throw new Error(`--poll needs a number of seconds (at least 1), got "${options.poll}".`);
  }
  if (!push && seconds === undefined && !config.types && !config.generate) {
    throw new Error('Nothing to watch: set "types" or "generate", or use --push or --poll.');
  }
  if (push || seconds !== undefined) createClient(config); // Fails early without an API key.

  const sync = async () => {
    const sources = await readSources(config, cwd);
    if (push)
      await pushWithConfig(config, { cwd, prune: false, namespace: undefined, dryRun: false });
    const messages = sourceMessages(config, sources);
    if (config.types) {
      const content = renderTypes(messages);
      await writeIfChanged(cwd, resolve(config.root, config.types), content, true);
    }
    await writeIndex(config, cwd, messages, true);
  };

  // One task at a time; a failure (e.g. invalid JSON mid-edit) is reported and watching goes on.
  let queue = Promise.resolve();
  const run = (task: () => Promise<void>) => {
    queue = queue.then(task).catch((error: unknown) => {
      console.error(`Error: ${redact(error instanceof Error ? error.message : String(error))}`);
    });
  };

  const pending = new Set<string>();
  let timer: NodeJS.Timeout | undefined;
  const onChange = () =>
    run(async () => {
      const changed = [...pending];
      pending.clear();
      // Pulled target files often share the directory; only source files count.
      const files = new Set((await findSources(config)).map((s) => s.file));
      const hits = changed.filter((file) => files.has(file));
      if (!hits.length) return;
      console.log(`changed   ${hits.map((file) => relative(cwd, file)).join(", ")}`);
      await sync();
    });

  const directories = new Set((await findSources(config)).map((s) => dirname(s.file)));
  const watchers: FSWatcher[] = [...directories].map((directory) =>
    watchDirectory(directory, (_event, name) => {
      if (!name?.endsWith(".json")) return;
      pending.add(join(directory, name));
      clearTimeout(timer);
      timer = setTimeout(onChange, DEBOUNCE_MS);
    }).on("error", (error) => console.error(`Error: watching ${directory}: ${error.message}`)),
  );
  const poller =
    seconds === undefined
      ? undefined
      : setInterval(
          () => run(() => pullWithConfig(config, { cwd, locales: undefined, types: true }, true)),
          seconds * 1000,
        );

  const mode = push ? "pushing to Keytra" : "regenerating types";
  console.log(
    `Watching ${[...directories].map((d) => relative(cwd, d) || ".").join(", ")} (${mode}` +
      `${seconds ? `, pulling every ${seconds}s` : ""}). Press Ctrl+C to stop.`,
  );

  await new Promise<void>((done) => {
    const stop = () => {
      process.off("SIGINT", stop).off("SIGTERM", stop);
      for (const watcher of watchers) watcher.close();
      clearTimeout(timer);
      clearInterval(poller);
      // Let a running push or pull finish before exiting.
      void queue.then(() => {
        console.log("Stopped.");
        done();
      });
    };
    process.on("SIGINT", stop).on("SIGTERM", stop);
  });
}
