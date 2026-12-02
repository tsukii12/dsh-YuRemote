# Contributing · 参与贡献

- **English:** see [Development and testing](docs/TESTING.md) and the [repository map](ARCHITECTURE.md#4-repository-map). Keep each pull request focused and include the checks you ran. Report vulnerabilities [privately](SECURITY.md).
- **简体中文：** 请查阅[开发与测试](docs/TESTING.zh-CN.md)和[仓库结构](docs/ARCHITECTURE.zh-CN.md#4-仓库结构)。每个 PR 聚焦一项改动，并注明运行过的检查。漏洞请[私下报告](SECURITY.md#漏洞报告)。

## YuRemote release version · 发布版本

The plugin, mobile app and relay share the release version in the root `package.json`. Run `npm run version:sync -- <major.minor.patch> <build-number>` to prepare a new release, and `npm run version:sync -- --check` to check for drift. The mobile build number is separate from the shared release version: increase it for a new app release. Record changes under **Unreleased** in [CHANGELOG.md](CHANGELOG.md), then move them under the release version when publishing the matching `v<major.minor.patch>` tag.

插件、移动应用和中继共用根目录 `package.json` 中的发布版本。准备新版本时运行 `npm run version:sync -- <major.minor.patch> <build-number>`，检查是否一致时运行 `npm run version:sync -- --check`。移动应用构建号独立于发布版本，每次发布新应用版本时需递增。变更先记在 [CHANGELOG.md](CHANGELOG.md) 的 **Unreleased** 下，发布对应的 `v<major.minor.patch>` 标签时再移到该版本下。
