# resonance · 共鸣

> 和朋友们一起，把每天的照片、视频和碎碎念，拼成一页属于大家的日记。

- 团队：**ai在此刻**
- 在线体验：<https://resonance.poteto.best>
- 访问方式：手机扫码、现场 NFC 贴纸碰一碰，或电脑浏览器直接打开

---

## 项目简介

resonance 是一个面向宿舍、社团、家庭和小团队的共同日记 Web 应用。成员在同一个小组里上传当天的照片、视频并写下一句话，系统按北京时间归入当天，自动拼成可回看的共同日记。

无需下载 App，注册一个账号就能建组、邀请朋友；同一账号换设备登录会自动回到原来的小组。作品希望降低共同记录的门槛，让日常碎片不再散落在聊天记录里，而是变成一本大家共同拥有的日记。

---

## 主要功能

- **账号系统**：注册、登录、找回密码；用户名不区分大小写查重；密码使用 PBKDF2 加盐哈希保存
- **小组与邀请**：创建小组、生成邀请链接/邀请码；成员昵称、头像；创建者可以移出成员；组员可自行退出小组（组长没有退出按钮）
- **跨设备同步**：新设备登录自动进入最近活跃的小组；照片、视频、配文、历史记录在多端同步
- **每日记录**：上传照片或视频并填写配文，按北京时间归入当天；支持当天记录的清空与撤回
- **共同日记模板**：生活拼贴、时间流、成员分栏、明信片、幻灯片、秋日手帐、胶片旅行、四季拼贴，共 8 种
- **主题手帐与装饰**：四种手帐主题有独立配色与相框，并在空白处绘制相机、胶片、枫叶、四季元素、书本、咖啡等 Canvas 插画
- **Plog 制作**：一键生成共同日记长图，支持导出 PNG；页面预览、Plog 成片和历史记录复用同一套 Canvas 渲染器
- **竖屏视频**：把当天素材合成为竖屏小视频（每段 2 秒），统一导出 MP4（不支持直录 MP4 的浏览器会自动上传到本服务转换）；每个素材上方显示作者昵称，下方显示上传配文（无配文则不显示）
- **生活拼贴**：提供多种排版风格，最多 4 张照片，支持裁剪、方向适配与导出
- **历史与回收站**：制作 Plog/视频后自动留档；历史记录可查看、导出 PNG，删除后可在回收站恢复
- **体验适配**：响应式布局适配手机与桌面；PWA 清单与 Service Worker；通过 legacy 构建兼容较旧 Chromium/Safari 浏览器
- **数据持久化**：生产环境使用挂载在 `/data` 的持久文件卷保存数据库与上传文件

---

## 技术栈

| 层 | 技术 |
| --- | --- |
| 前端 | React 19、TypeScript、Vite 8、原生 CSS |
| 绘图与导出 | Canvas 2D、MediaRecorder、服务端 ffmpeg（WebM→MP4 兜底转换） |
| 后端 | FastAPI、Uvicorn、SQLAlchemy |
| 存储 | SQLite（`plog.db`）+ 本地上传目录 `uploads/` |
| 图片处理 | Pillow、pillow-heif（HEIC/HEIF 转 JPEG） |
| 兼容构建 | `@vitejs/plugin-legacy`、core-js、SystemJS |
| 其他 | PWA（manifest + Service Worker） |

---

## 目录结构

```text
.
├─ src/                 前端源码（页面、手帐、Plog、视频、拼贴）
│  ├─ plog/             Plog 编辑器与 Canvas 手帐渲染
│  └─ collage/          生活拼贴模板与渲染
├─ backend/             FastAPI 服务、SQLite 数据与上传处理
├─ public/              静态资源、PWA 清单、Service Worker、拼贴素材
├─ tests/               时间归日、模板分页等回归检查
├─ Dockerfile           生产镜像构建（前端构建 + 后端运行）
├─ start-local.ps1      Windows 本地一键启动脚本
├─ 启动.cmd             Windows 双击启动入口
├─ package.json / package-lock.json
├─ vite.config.ts / tsconfig.json
└─ README.md
```

---

## 本地运行

环境要求：

- Node.js 20.19+ 或 22.12+（Vite 8 要求）
- Python 3.11+（Docker 镜像使用 Python 3.12）

### 1. 启动后端

```powershell
cd backend
python -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r requirements.txt
.\.venv\Scripts\python.exe -m uvicorn main:app --host 0.0.0.0 --port 8000
```

macOS / Linux 对应命令：

```bash
cd backend
python3 -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt
uvicorn main:app --host 0.0.0.0 --port 8000
```

运行时数据（`plog.db`、`uploads/`）默认保存在 `backend/` 下，可用环境变量 `PLOG_DATA_DIR` 指定其他目录。

### 2. 启动前端开发服务

在项目根目录执行：

```bash
npm ci
npm run dev
```

打开 <http://localhost:3002>。开发服务会把 `/api` 和 `/uploads` 代理到 `http://127.0.0.1:8000`。

### 3. 生产构建

```bash
npm run build
```

构建产物位于 `dist/`，由后端在根路径直接托管；构建后启动后端即可访问 <http://localhost:8000>。

Windows 也可以直接双击 **启动.cmd**，脚本会按需安装依赖、执行构建并打开本地预览地址（默认 8010）。

---

## 测试

在项目根目录执行：

```powershell
.\backend\.venv\Scripts\python.exe tests\test_upload_time.py
node tests\time-and-templates.cjs
```

当前回归测试覆盖：上传时间解析、北京时间跨日归日、四种手帐模板分页、视频与空状态、配文转义等。

---

## Docker 部署

仓库提供多阶段 `Dockerfile`：Node 阶段执行前端构建，Python 阶段只安装运行依赖。

```bash
docker build -t resonance .
docker run --rm -p 8000:8000 -v resonance-data:/data resonance
```

- 容器内数据目录为 `/data`（`PLOG_DATA_DIR=/data`），请挂载持久卷以保留账号、照片、视频与历史记录
- 应用默认监听 8000 端口，可通过环境变量 `PORT` 覆盖
- 线上版本部署于 Poteto，使用同一 `Dockerfile`，并绑定 `/data` 的 1 GiB 持久卷
- 固定访问地址：<https://resonance.poteto.best>

---

## 可选配置

`backend/collage_api.py` 提供可选的拼贴 AI 生成接口 `/api/collage/generate`，需要配置 `COLLAGE_AI_API_KEY` 等环境变量（示例见 `.env.example`）。未配置时不影响应用使用，生活拼贴默认使用前端本地 Canvas 排版。

---

## 数据与隐私

- 运行时生成的数据库、上传照片/视频、个人测试数据均不包含在源码包中
- 仓库 `.gitignore` 已排除 `plog.db`、`uploads/`、`.venv/`、`node_modules/`、`dist/`、日志等
- 部署凭据、token 与生产环境密钥不会写入源码，请通过部署平台的环境变量或密钥管理配置
- 测试脚本使用临时目录，不会访问已有日记数据

---

## 已知限制

- 暂未实现原生 App、站内评论/聊天、推送通知和公开内容广场
- 视频合成依赖浏览器 `MediaRecorder`；不支持直录 MP4 的浏览器会把短视频上传到本服务用 ffmpeg 转成 MP4（临时文件自动清理）；转换速度取决于服务器与视频长度，生成过程需要数秒且需保持页面在前台
- 数据存储在单机 SQLite 与本地文件卷中，当前生产卷容量为 1 GiB，未接入对象存储
- 多端同步目前使用轮询（秒级），尚未改为 WebSocket
- 很旧的浏览器或部分 App 内置浏览器仍可能存在兼容差异；已提供 legacy 包和响应式适配

---

## 开发与 AI 使用

需求、交互设计、测试与验收由团队完成。开发过程中使用 AI 编程助手辅助搭建工程、编写 Canvas 渲染与视频合成、排查兼容性与数据持久化问题。

AI 输出会经过真机/多浏览器测试、截图比对与代码审查后再决定接受、修改或否定。例如：长截图溢出、模板预览与成片不一致、旧浏览器打不开、同步卡住、账号数据丢失、视频作者与配文标注等问题，均经过实际验证后修正；生产环境的数据持久化通过独立持久卷落地。

---

## 更新记录

| 日期 | 内容 |
| --- | --- |
| 2026-12-21 | 最终提交整理：补充视频作者/配文标注、历史视图统一与 PNG 导出、持久卷部署、完整 README |
| 2026-12-15 | 正式版发布至 <https://resonance.poteto.best>，设置固定地址；新增账号注册/找回、持久化存储 |
| 2026-12-14 | 修复同步加载卡住、用户名查重、旧浏览器兼容；加入模板插画 |
| 2026-12-11 | 完成 Plog 长图、视频合成、历史记录、响应式与模板配色等核心功能 |

---

## 参考

- 在线体验：<https://resonance.poteto.best>
- 团队：ai在此刻
