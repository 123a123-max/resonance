# resonance · 共同日记

和几个人一起，把每天的照片、视频和碎碎念，拼成一页属于自己的日记。

- 前端：React 19 + Vite 8 + TypeScript
- 后端：FastAPI + SQLAlchemy + SQLite
- 纯本机/局域网即可运行，不依赖云服务

> 本 README 对应分支 **`merge_all_1.0`**：该分支合并了仓库中所有功能分支（图片导出、视频生成、生活拼贴、视频片段、数据库会话改进等）。

---

## 功能

### 共同日记

- 建组、邀请链接/二维码、成员昵称与头像
- 每天上传照片/视频，按时间线展示
- 每日定时把当天素材生成一页「共同日记」
- 归档保留 30 天，删除后进回收站保留 3 天
- 组长可移出成员、清空当天记录、清空历史

### 制作 Plog

- **只使用照片**，当天有视频会自动排除并提示
- 用 Canvas 自绘手帐页：纸张、胶带、拍立得相框、标题、日期、页码、底部文案
- 照片**保持原始宽高比**，只缩放不裁剪
- 导出 PNG（1200px 宽），高 DPI/系统缩放下自动补偿，不会出现右侧被裁或留白

### 制作视频

- 黑色背景、**竖向 960×1920**（长边:短边 = 2:1）
- 按“有素材的成员数”分格，2/3/4/5 人按错落版式同屏呈现
- 图片以幻灯片播放，每张 **2 秒**；视频由用户拖动滑块截取 **2 秒**，在格内播放
- 顶部标题、右下角文案：可手填，也可从本地生成的候选中选择（不联网）
- 4 种字体、5 种文字颜色
- 标题/文案各占独立区域，与素材互不遮挡
- 导出优先 **MP4**，浏览器不支持时退 **WebM**；导出**静音**
- 生成是实时录制，录制期间请保持页面在前台

### 生活拼贴

- 14 种拼贴风格，右侧实时模板预览
- 成品**最多 4 张照片**；超过 4 张时弹出选择器，默认按成员平均预选，可手动调整
- 照片**自动识别横竖并优先放入同方向空位**，始终正向、等比完整显示，不裁剪
- 生成 JPG 可下载
- 可选接入 OpenAI 兼容的图片接口（`/api/collage`）；未配置 Key 时自动使用本地 Canvas

### 其他

- 上传时间、日记分日统一按**北京时间**计算，接口返回带 `Z` 的 UTC 时间
- iPhone HEIC/HEIF 照片自动转 JPEG（最长边 1600px、质量 82）
- 局域网邀请地址探测（`/api/lan-invite-origin`，可用 `PLOG_INVITE_ORIGIN` 覆盖）
- PWA：可添加到手机桌面

---

## 目录结构

```
resonance/
├─ index.html
├─ package.json / package-lock.json
├─ vite.config.ts
├─ tsconfig.json
├─ public/                  # manifest、service worker
├─ src/
│  ├─ main.tsx              # 前端入口
│  ├─ App.tsx               # 主界面与业务逻辑
│  ├─ time.ts               # 时区/上传时间工具
│  ├─ imageProcessing.ts    # 照片压缩
│  ├─ ScrapbookDiary.tsx    # 手帐视图
│  ├─ scrapbook.css
│  ├─ styles.css
│  ├─ plogRender.ts         # 视频排版 + Canvas 绘制 + MediaRecorder
│  ├─ PlogVideo.tsx          # 制作视频面板
│  ├─ plog/                 # 制作 Plog（仅照片，PNG 导出）
│  └─ collage/              # 生活拼贴（模板、渲染、选择器）
├─ backend/
│  ├─ main.py               # FastAPI 全部接口
│  ├─ collage_api.py        # 生活拼贴可选 AI 接口
│  ├─ requirements.txt
│  └─ Dockerfile
└─ tests/                   # 时间/模板/上传回归测试
```

---

## 本地运行

### 环境要求

- Node.js **20.19+** 或 **22.12+**
- Python **3.10+**（推荐 3.11/3.12）
- 现代浏览器（Chrome/Edge/Safari；导出视频建议 Chromium 内核）

### 安装与启动

```powershell
npm ci

python -m venv backend/.venv
backend\.venv\Scripts\activate
pip install -r backend/requirements.txt

npm run build
python -m uvicorn main:app --app-dir backend --host 0.0.0.0 --port 8000
```

打开 <http://localhost:8000/>。后端会同时提供网页、接口与上传文件，不需要再单独启动 Vite。

开发模式（前端热更新）：

```powershell
# 终端 1
python -m uvicorn main:app --app-dir backend --host 0.0.0.0 --port 8000
# 终端 2
npm run dev
```

前端地址为 <http://localhost:3002/>，`/api` 与 `/uploads` 会代理到 8000。

---

## 配置

本地运行**不需要** `.env`，以下环境变量均为可选：

| 变量 | 作用 |
|---|---|
| `PLOG_DATA_DIR` | 数据库与上传目录，默认 `backend/` |
| `PLOG_INVITE_ORIGIN` | 邀请链接使用的对外地址（如隧道域名） |
| `VITE_API_BASE_URL` | 前后端分离部署时的 API 地址 |
| `COLLAGE_AI_BASE_URL` | 拼贴 AI 接口地址，默认 OpenAI 兼容 `/v1` |
| `COLLAGE_AI_API_KEY` | 拼贴 AI 密钥；不配置则只用本地 Canvas |
| `COLLAGE_AI_MODEL` | 拼贴 AI 模型名 |
| `COLLAGE_AI_TIMEOUT` | 拼贴 AI 超时秒数 |

数据默认位于 `backend/plog.db`（SQLite）与 `backend/uploads/`（照片、视频）。**备份 = 复制这两个位置。**

---

## 主要接口

| 方法 | 路径 | 说明 |
|---|---|---|
| GET | `/api/health` | 健康检查 |
| POST | `/api/groups` | 建组 |
| GET | `/api/groups/by-invite/{code}` | 按邀请码找组 |
| GET | `/api/groups/{id}` | 小组与成员 |
| POST | `/api/groups/{id}/members` | 加入/恢复成员 |
| POST | `/api/groups/{id}/moments` | 上传照片/视频 |
| GET | `/api/groups/{id}/moments` | 当天素材 |
| POST | `/api/groups/{id}/archives` | 保存共同日记 |
| DELETE | `/api/archives/{id}` | 软删除（回收站） |
| POST | `/api/collage/*` | 生活拼贴可选 AI 接口 |

---

## 测试

```powershell
node tests/time-and-templates.cjs
python tests/test_upload_time.py
npm run build
```

- 前端测试覆盖 UTC/北京时间、模板分页、空状态、文字转义；
- 后端测试使用临时数据库，覆盖时区、上传与 HEIC 转换。

---

## 部署

- `backend/Dockerfile`：Python 3.12 + Uvicorn，数据目录 `/data`
- `render.yaml`：Render 上的 API + 静态站示例
- 也可直接在本机运行，通过 `cloudflared tunnel --url http://127.0.0.1:8000` 临时对外测试

---

## 已知限制

- 管理接口仍以成员 ID 校验，**没有完整登录令牌鉴权**，仅适合自己人受控使用，不建议直接公开到公网；
- 后端 CORS 为 `allow_origins=['*']`；
- 视频导出依赖浏览器 `MediaRecorder`，建议 Chrome/Edge；录制期间切后台可能导致帧丢失；
- 视频总时长 = 素材最多的成员 × 2 秒，素材越多录制越久；
- 成员身份保存在浏览器 localStorage，换浏览器打开邀请链接会新建成员，请保留昵称/识别码以便区分。
