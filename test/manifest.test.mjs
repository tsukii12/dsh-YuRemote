/**
 * test/manifest.test.mjs — check each component's copies independently.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import { RELAY_VERSION } from "../tools/relay.mjs";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const read = (rel) => readFileSync(join(root, rel), "utf8");

const pluginVersion = JSON.parse(read("package.json")).version;
const appVersion = /^version:\s*(\S+)/m.exec(read("app/pubspec.yaml"))?.[1];

test("DSH plugin listings use YuRemote branding in both locales", () => {
  const en = JSON.parse(read("locale/en.json")).meta;
  const zh = JSON.parse(read("locale/zh.json")).meta;
  assert.equal(en.title, "YuRemote");
  assert.equal(zh.title, "YuRemote");
  assert.match(en.description, /DeepSeek Harness \(DSH\).*YuRemote app.*browser.*relay/);
  assert.match(zh.description, /鱼鱼远程 App.*浏览器.*DeepSeek Harness（DSH）.*中继/);
});

test("the plugin host, client and agent versions match package.json", () => {
  for (const [path, pattern] of [
    ["index.js", /PLUGIN_VERSION\s*=\s*"([^"]+)"/],
    ["client.js", /CLIENT_VERSION\s*=\s*"([^"]+)"/],
    ["lib/tunnel.mjs", /version:\s*"([^"]+)"/],
  ]) {
    assert.equal(pattern.exec(read(path))?.[1], pluginVersion, path);
  }
});

test("the installer and app version copies match their own component", () => {
  assert.equal(/SELF_VERSION="([^"]+)"/.exec(read("tools/deploy-relay.sh"))?.[1], RELAY_VERSION);
  assert.ok(appVersion, "app/pubspec.yaml has no version");
  assert.equal(/DSH_APP_VERSION', defaultValue: '([^']+)'/.exec(read("app/lib/state/app_info.dart"))?.[1], appVersion);
});

test("the deploy script pins the mirror to its own version", () => {
  const script = read("tools/deploy-relay.sh");
  assert.match(
    script,
    /cdn\.jsdelivr\.net\/gh\/tsukii12\/dsh-YuRemote@relay-v\$\{SELF_VERSION\}/,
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
