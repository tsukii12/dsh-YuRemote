import { readFileSync } from "node:fs";
import { RELAY_VERSION } from "./relay.mjs";

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");
const plugin = JSON.parse(read("package.json")).version;
const app = /^version:\s*([^\s+]+)/m.exec(read("app/pubspec.yaml"))?.[1];
const versions = { plugin, app, relay: RELAY_VERSION };

for (const [component, version] of Object.entries(versions)) {
  if (typeof version !== "string" || !/^(?:0|[1-9]\d*)\.(?:0|[1-9]\d*)\.(?:0|[1-9]\d*)$/.test(version)) {
    throw new Error(`${component} version must be major.minor.patch`);
  }
}
console.log(JSON.stringify(versions, null, 2));
