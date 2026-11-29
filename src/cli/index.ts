#!/usr/bin/env node
import { parseArgs } from "node:util";
import pkg from "../../package.json";
import { init } from "./commands/init";
import { pull } from "./commands/pull";
import { push } from "./commands/push";
import { status } from "./commands/status";
import { redact } from "./client";

const HELP = `Usage: keytra <command> [options]

Commands:
  init     Create keytra.config.ts            --force
  push     Upload source keys                 --prune  --namespace <ns>  --dry-run
  pull     Download translations              --locales <de,fr>  --no-types
  status   Show translation progress          --fail-on-incomplete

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
  }
}

try {
  await main(process.argv.slice(2));
} catch (error) {
  // Message only: stacks and causes could carry request headers.
  console.error(`Error: ${redact(error instanceof Error ? error.message : String(error))}`);
  process.exitCode = 1;
}
