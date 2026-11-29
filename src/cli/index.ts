#!/usr/bin/env node
import { parseArgs } from "node:util";
import pkg from "../../package.json";
import { check, extract } from "./commands/extract";
import { init } from "./commands/init";
import { pull } from "./commands/pull";
import { push } from "./commands/push";
import { status } from "./commands/status";
import { watch } from "./commands/watch";
import { redact } from "./client";

const HELP = `Usage: keytra <command> [options]

Commands:
  init     Create keytra.config.ts            --force
  push     Upload source keys                 --prune  --namespace <ns>  --dry-run
  pull     Download translations              --locales <de,fr>  --no-types
  status   Show translation progress          --fail-on-incomplete
  check    Compare keys in code and source    --no-fail-on-missing  --fail-on-unused  --json
  extract  Add keys used in code to source    --write  --default-value
  watch    Push (or retype) on source changes --local-only  --poll <seconds>

Global options:
  --config <path>  Config file (default: keytra.config.{ts,mts,js,mjs})
  -h, --help       Show this help
  -v, --version    Show the version`;

const globalOptions = {
  config: { type: "string" },
  help: { type: "boolean", short: "h" },
  version: { type: "boolean", short: "v" },
} as const;

const commandOptions = {
  init: ["force"],
  push: ["prune", "namespace", "dry-run"],
  pull: ["locales", "no-types"],
  status: ["fail-on-incomplete"],
  check: ["fail-on-missing", "no-fail-on-missing", "fail-on-unused", "json"],
  extract: ["write", "default-value"],
  watch: ["local-only", "poll"],
};

async function main(args: string[]): Promise<void> {
  const { values, positionals } = parseArgs({
    args,
    allowPositionals: true,
    options: {
      ...globalOptions,
      force: { type: "boolean" },
      prune: { type: "boolean" },
      namespace: { type: "string" },
      "dry-run": { type: "boolean" },
      locales: { type: "string" },
      "no-types": { type: "boolean" },
      "fail-on-incomplete": { type: "boolean" },
      "fail-on-missing": { type: "boolean" },
      "no-fail-on-missing": { type: "boolean" },
      "fail-on-unused": { type: "boolean" },
      json: { type: "boolean" },
      write: { type: "boolean" },
      "default-value": { type: "boolean" },
      "local-only": { type: "boolean" },
      poll: { type: "string" },
    },
  });
  if (values.version) return console.log(pkg.version);
  const [command, ...rest] = positionals;
  if (values.help || command === undefined) return console.log(HELP);
  if (!Object.hasOwn(commandOptions, command)) {
    throw new Error(`Unknown command "${command}". Run "keytra --help".`);
  }
  const name = command as keyof typeof commandOptions;
  if (rest.length) throw new Error(`Unexpected argument "${rest[0]}".`);
  const allowed = [...Object.keys(globalOptions), ...commandOptions[name]];
  const foreign = Object.keys(values).find((option) => !allowed.includes(option));
  if (foreign) throw new Error(`Option --${foreign} is not valid for "keytra ${name}".`);

  const global = { cwd: process.cwd(), configPath: values.config };
  switch (name) {
    case "init":
      return init({ ...global, force: values.force ?? false });
    case "push":
      return push({
        ...global,
        prune: values.prune ?? false,
        namespace: values.namespace,
        dryRun: values["dry-run"] ?? false,
      });
    case "pull":
      return pull({ ...global, locales: values.locales, types: !values["no-types"] });
    case "status":
      return status({ ...global, failOnIncomplete: values["fail-on-incomplete"] ?? false });
    case "check":
      return check({
        ...global,
        failOnMissing: !values["no-fail-on-missing"],
        failOnUnused: values["fail-on-unused"] ?? false,
        json: values.json ?? false,
      });
    case "extract":
      return extract({
        ...global,
        write: values.write ?? false,
        defaultValue: values["default-value"] ?? false,
      });
    case "watch":
      return watch({ ...global, localOnly: values["local-only"] ?? false, poll: values.poll });
  }
}

try {
  await main(process.argv.slice(2));
} catch (error) {
  // Message only: stacks and causes could carry request headers.
  console.error(`Error: ${redact(error instanceof Error ? error.message : String(error))}`);
  process.exitCode = 1;
}
