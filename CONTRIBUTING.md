# Contributing · 参与贡献

- **English:** see [Development and testing](docs/TESTING.md) and the [repository map](ARCHITECTURE.md#4-repository-map). Keep each pull request focused and include the checks you ran. Report vulnerabilities [privately](SECURITY.md).
- **简体中文：** 请查阅[开发与测试](docs/TESTING.zh-CN.md)和[仓库结构](docs/ARCHITECTURE.zh-CN.md#4-仓库结构)。每个 PR 聚焦一项改动，并注明运行过的检查。漏洞请[私下报告](SECURITY.md#漏洞报告)。

## YuRemote component versions · 组件版本

| Component / 部件 | Version source / 版本来源 | GitHub release tag / 发布标签 | Mark Latest / 标记为 Latest |
| --- | --- | --- | --- |
| DSH plugin / 插件 | `package.json` | `plugin-v<major.minor.patch>` | No / 否 |
| Mobile App / 手机 App | `app/pubspec.yaml` | `v<major.minor.patch>` (no build suffix / 不含构建号) | Yes / 是 |
| Relay server / 中继 | `RELAY_VERSION` in `tools/relay.mjs` | `relay-v<major.minor.patch>` | No / 否 |

Bump only components that changed and keep each component's own version copies in sync (see `test/manifest.test.mjs`). Move shipped entries out of **Unreleased** in [CHANGELOG.md](CHANGELOG.md), then publish one GitHub release per changed component using its tag. The plugin and relay update checks only consider their own stable tag prefixes. The unchanged App reads GitHub's **Latest** release, so **only mark App releases as Latest**. Publish stable plugin and relay releases without selecting **Set as the latest release**; do not mark them as prereleases just to keep them off Latest.

只提升有变化的部件版本，保持同一部件的各处版本一致（参见 `test/manifest.test.mjs`）。将 [CHANGELOG.md](CHANGELOG.md) 中已发布的条目移出 **Unreleased**，再按上表为每个有变化的部件分别创建 GitHub Release。插件和中继只检查使用各自标签前缀的稳定发布。App 未改动，仍读取 GitHub 的 **Latest** 发布，因此**只有 App 发布才标记为 Latest**。发布插件和中继的稳定版时，不要勾选 **Set as the latest release**，也不要为了避开 Latest 而将其设为预发布。
