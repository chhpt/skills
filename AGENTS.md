1. Always response in Chinese.

# 仓库用途

个人 Agent Skill 合集及其管理界面。远端为 `github.com/chhpt/skills`。

# 目录结构

- `skills/<name>/`：每个 skill 一个目录，入口是 `SKILL.md`（frontmatter 含 `name` 和 `description`，description 是自动触发的依据）。目录可以是符号链接。
- `skills-ui/`：本地 skill 管理 UI（Bun + Vite + React + `server/`），只读浏览、搜索、预览 skill，并支持把 skill 软链接到项目的 `.claude/skills` / `.agents/skills`（见 `server/links.ts`）。
- `skills-ui/skill-groups.json`：skill 功能分类（id 为 kebab-case 英文，label 为简体中文），UI 按它分组。
- `skills-lock.json`：登记从 GitHub 导入的 skill（source / skillPath / computedHash），手动导入新 skill 时应补记。

# 常用命令

在仓库根目录（均转发到 skills-ui）：

- `bun run dev` — 启动开发服务；`bun run build` / `bun run start` — 构建与生产启动。
- `cd skills-ui && bun run classify` — 调用本地 `claude` CLI 对全部 skill **全量重分类**并重写 `skill-groups.json`；只增删少量 skill 时优先手动编辑该文件，避免重排现有分类。
- `cd skills-ui && bun test` — 运行测试（目前为 `server/links.test.ts`）。

# 约定与注意点

- 新增或删除 skill 后，同步维护 `skills-ui/skill-groups.json`（`updatedAt` 字段也要更新）；文件缺失时 UI 中 skill 会归入"未分组"。
- `classify` 脚本读取每个 SKILL.md 的 name + description 作为分类输入，写 SKILL.md frontmatter 时保持这两个字段准确。
- 分类体系保持 5–10 组；新增分组仅在现有组确实不适用时创建。