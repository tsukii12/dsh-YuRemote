/**
 * test/manifest.test.mjs — one release number for the plugin, app and relay.
 *
 * The version appears in the package manifest, the host half, the browser half, the
 * app, relay and deploy script. The deploy script
 * pins the mirror it downloads `relay.mjs` from, so a stale number there fetches an
 * older relay without any other symptom.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const read = (rel) => readFileSync(join(root, rel), "utf8");

test("every copy of the version matches package.json", () => {
  execFileSync(process.execPath, [join(root, "tools/sync-version.mjs"), "--check"], { stdio: "pipe" });
});

test("the deploy script pins the mirror to its own version", () => {
  const script = read("tools/deploy-relay.sh");
  assert.match(
    script,
    /cdn\.jsdelivr\.net\/gh\/tsukii12\/dsh-YuRemote@v\$\{SELF_VERSION\}/,
    "jsDelivr caches by ref: an unpinned @master there can serve an older relay.mjs",
  );
  assert.equal(
    /cdn\.jsdelivr\.net\/gh\/[^ ]*@master/.test(script),
    false,
    "the jsDelivr candidate must not track master",
  );
});

test("the install mirrors are all reachable-looking URLs", () => {
  const script = read("tools/deploy-relay.sh");
  const block = script.slice(script.indexOf("RAW_BASES="), script.indexOf("if [ ! -f \"$PORTAL_DIR/relay.mjs\" ]"));
  const urls = block.match(/https:\/\/[^ \n\\]+/g) || [];
  assert.ok(urls.length >= 3, `expected at least three mirrors, found ${urls.length}`);
  for (const url of urls) {
    assert.match(url, /^https:\/\/[a-z0-9.-]+(\/[^\s]*)?$/i, `not a plain https URL: ${url}`);
    assert.equal(url.includes("$"), url.includes("${SELF_VERSION}"), `unexpected interpolation in ${url}`);
  }
});
