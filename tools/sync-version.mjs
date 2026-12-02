import { readFileSync, writeFileSync } from "node:fs";

const root = new URL("../", import.meta.url);
const releasePattern = /^(?:0|[1-9][0-9]*)\.(?:0|[1-9][0-9]*)\.(?:0|[1-9][0-9]*)$/;
const buildPattern = /^[1-9][0-9]*$/;
const fields = [
  ["package.json", /(^  "version": ")([^"]+)(?=")/m],
  ["index.js", /(^const PLUGIN_VERSION = ")([^"]+)(?=")/m],
  ["client.js", /(^  var CLIENT_VERSION = ")([^"]+)(?=")/m],
  ["lib/tunnel.mjs", /(^        version: ")([^"]+)(?=")/m],
  ["tools/relay.mjs", /(^const RELAY_VERSION = ")([^"]+)(?=")/m],
  ["tools/deploy-relay.sh", /(^SELF_VERSION=")([^"]+)(?=")/m],
  ["app/pubspec.yaml", /(^version: )(\S+)/m, true],
  ["app/lib/state/app_info.dart", /(^  static const version = String\.fromEnvironment\('DSH_APP_VERSION', defaultValue: ')([^']+)(?=')/m, true],
];

function main(args) {
  const check = args[0] === "--check";
  if (args.length > 2 || (check && args.length !== 1) ||
      (!check && args.length && !releasePattern.test(args[0])) ||
      (args.length === 2 && !buildPattern.test(args[1]))) {
    throw new Error("Usage: npm run version:sync -- [--check | <major.minor.patch> [build-number]]");
  }

  const read = (path) => readFileSync(new URL(path, root), "utf8");
  const version = !check && args.length ? args[0] : JSON.parse(read("package.json")).version;
  if (typeof version !== "string" || !releasePattern.test(version)) {
    throw new Error("package.json version must be major.minor.patch");
  }
  const contents = fields.map(([path, pattern, app]) => {
    const source = read(path);
    const match = source.match(pattern);
    if (!match) throw new Error(`${path}: version field not found`);
    return { path, pattern, app, source, current: match[2] };
  });
  const pubspec = contents.find(({ path }) => path === "app/pubspec.yaml");
  const build = args[1] ?? pubspec.current.split("+")[1];
  if (!build || !buildPattern.test(build)) {
    throw new Error("app/pubspec.yaml needs a positive build number; pass one to version:sync");
  }
  const appVersion = `${version}+${build}`;
  for (const { path, pattern, app, source, current } of contents) {
    const expected = app ? appVersion : version;
    if (current === expected) continue;
    if (check) {
      console.error(`${path}: expected ${expected}, found ${current}`);
      process.exitCode = 1;
    } else {
      const updated = source.replace(pattern, (_, prefix) => prefix + expected);
      writeFileSync(new URL(path, root), updated);
    }
  }
  if (!process.exitCode) console.log(`YuRemote ${version} (app build ${build})`);
}

try {
  main(process.argv.slice(2));
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}
