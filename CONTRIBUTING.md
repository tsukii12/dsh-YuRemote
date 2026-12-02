# Contributing · 参与贡献

- **English:** see [Development and testing](docs/TESTING.md) and the [repository map](ARCHITECTURE.md#4-repository-map). Keep each pull request focused and include the checks you ran. Report vulnerabilities [privately](SECURITY.md).
- **简体中文：** 请查阅[开发与测试](docs/TESTING.zh-CN.md)和[仓库结构](docs/ARCHITECTURE.zh-CN.md#4-仓库结构)。每个 PR 聚焦一项改动，并注明运行过的检查。漏洞请[私下报告](SECURITY.md#漏洞报告)。

## YuRemote component versions · 组件版本

The computer's DSH plugin (`package.json`), phone App (`app/pubspec.yaml`) and server relay (`RELAY_VERSION` in `tools/relay.mjs`) have independent versions. For a new release:

1. Bump only components that changed. Keep each component's own version copies in sync (see `test/manifest.test.mjs`).
2. Run `npm run --silent release:manifest > yuremote-release.json` and commit the file before creating the release tag. It records all three versions, for example `{"plugin":"0.6.3","app":"0.8.2","relay":"0.6.2"}`, without a `v` prefix or mobile build suffix. An updater reads only its own field.
3. Move the shipped entries from **Unreleased** in [CHANGELOG.md](CHANGELOG.md) to the release heading, and publish the GitHub release on the tagged commit. Use a unique `v<major.minor.patch>` tag for the overall release. Until the App reads the manifest, do not mark a plugin- or relay-only GitHub release as **Latest**; the installed App still checks GitHub's Latest release tag.

电脑上的 DSH 插件（`package.json`）、手机 App（`app/pubspec.yaml`）和服务器中继（`tools/relay.mjs` 的 `RELAY_VERSION`）各自维护版本号。发布时：

1. 仅提升有变化的组件版本，保持同一组件的各处版本一致（参见 `test/manifest.test.mjs`）。
2. 运行 `npm run --silent release:manifest > yuremote-release.json`，在打标签前提交此文件。它记录三个版本，如 `{"plugin":"0.6.3","app":"0.8.2","relay":"0.6.2"}`，不含 `v` 前缀或移动端构建号。更新器只读取对应字段。
3. 将 [CHANGELOG.md](CHANGELOG.md) 中本次发布的 **Unreleased** 条目移到发布标题下，用唯一的 `v<major.minor.patch>` 标签发布 GitHub Release。在 App 支持清单之前，仅更新插件或中继的发布不要标记为 **Latest**，因为已安装的 App 仍检查 GitHub 的 Latest 发布标签。
