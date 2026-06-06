# VibeStock

VibeStock 是一个本地运行的轻量级看股工作台，面向个人研究、复盘和 AI 辅助分析。它把自选股、股票搜索、K 线/分时图、成交量、MA 指标、行情快照和本地 DeepSeek/Vibe-Trading 分析放在一个桌面浏览器界面里。

> 免责声明：本项目仅用于个人学习、研究和产品原型验证，不构成任何投资建议。股票市场有风险，请独立判断并自担风险。

## 功能亮点

- A 股、港股、美股搜索与行情展示，支持中文名、代码和部分常用别名。
- 自选股本地保存，支持添加、删除、点击切换和预加载。
- 5 日分时图，其他周期使用 K 线图，并展示成交量、MA5、MA10、MA20。
- 图表布局参考主流看盘软件，尽量保持大画布、低遮挡和快速切换。
- AI 分析面板支持用户在本机配置 DeepSeek API key。
- 可接入香港大学开源 AI 项目 Vibe-Trading，也可在没有模型 key 时使用本地结构化分析兜底。
- 前端使用 React、Vite、GSAP、lightweight-charts；后端使用 FastAPI。

## 项目结构

```text
vibe-stock/
├── backend/
│   ├── main.py
│   ├── requirements.txt
│   ├── providers/
│   ├── services/
│   └── prompts/
├── frontend/
│   ├── package.json
│   ├── vite.config.ts
│   └── src/
├── .env.example
├── .gitignore
└── README.md
```

## 下载方式

当前版本是源码运行版，还不是双击安装的 Windows `.exe` 或 macOS `.dmg` 安装包。Windows 和 macOS 都可以通过下面两种方式下载。

### Windows 下载

方式一：下载 ZIP

1. 打开本项目的 GitHub 仓库页面。
2. 点击绿色 `Code` 按钮。
3. 选择 `Download ZIP`。
4. 下载完成后右键压缩包，选择“全部解压”。
5. 进入解压后的 `vibe-stock` 文件夹。

方式二：使用 Git 克隆

```powershell
git clone https://github.com/LeslieEmB/vibe-stock.git
cd vibe-stock
```

如果你的仓库名不是 `vibe-stock`，把上面的地址替换成 GitHub 页面里 `Code -> HTTPS` 复制到的地址。

### macOS 下载

方式一：下载 ZIP

1. 打开本项目的 GitHub 仓库页面。
2. 点击绿色 `Code` 按钮。
3. 选择 `Download ZIP`。
4. 双击解压。
5. 在终端进入解压后的目录，例如：

```bash
cd ~/Downloads/vibe-stock-main
```

方式二：使用 Git 克隆

```bash
git clone https://github.com/LeslieEmB/vibe-stock.git
cd vibe-stock
```

如果你的仓库名不是 `vibe-stock`，把上面的地址替换成 GitHub 页面里 `Code -> HTTPS` 复制到的地址。

## 运行环境

建议环境：

- Python 3.10 或更高版本
- Node.js 18 或更高版本
- npm
- Git，可选，但推荐安装

Windows 用户如果遇到 PowerShell 执行脚本限制，可以用管理员 PowerShell 执行：

```powershell
Set-ExecutionPolicy RemoteSigned
```

或者每次只在当前窗口临时允许：

```powershell
Set-ExecutionPolicy -Scope Process -ExecutionPolicy Bypass
```

## macOS 启动方式

### 1. 安装后端依赖

```bash
cd vibe-stock
python3 -m venv .venv
source .venv/bin/activate
python -m pip install --upgrade pip
pip install -r backend/requirements.txt
```

### 2. 安装前端依赖

```bash
cd frontend
npm install
cd ..
```

### 3. 启动后端

打开一个终端窗口：

```bash
cd vibe-stock/backend
source ../.venv/bin/activate
python -m uvicorn main:app --reload --host 127.0.0.1 --port 8002
```

后端健康检查地址：

```text
http://127.0.0.1:8002/api/health
```

### 4. 启动前端

再打开一个终端窗口：

```bash
cd vibe-stock/frontend
npm run dev
```

浏览器访问：

```text
http://localhost:5173
```

## Windows 启动方式

以下命令建议在 PowerShell 中执行。

### 1. 安装后端依赖

```powershell
cd vibe-stock
py -3 -m venv .venv
.\.venv\Scripts\Activate.ps1
python -m pip install --upgrade pip
pip install -r backend\requirements.txt
```

### 2. 安装前端依赖

```powershell
cd frontend
npm install
cd ..
```

### 3. 启动后端

打开一个新的 PowerShell 窗口：

```powershell
cd vibe-stock\backend
..\.venv\Scripts\Activate.ps1
python -m uvicorn main:app --reload --host 127.0.0.1 --port 8002
```

后端健康检查地址：

```text
http://127.0.0.1:8002/api/health
```

### 4. 启动前端

再打开一个新的 PowerShell 窗口：

```powershell
cd vibe-stock\frontend
npm run dev
```

浏览器访问：

```text
http://localhost:5173
```

## 配置 DeepSeek API Key

VibeStock 不要求把 API key 写进代码。推荐在界面里配置：

1. 启动前端和后端。
2. 打开 `http://localhost:5173`。
3. 在右侧 AI 分析区域找到“本地 Vibe-Trading / DeepSeek”配置区。
4. 填入自己的 DeepSeek API key。
5. 保存后即可让 AI 使用本机配置生成分析。

配置会写入本机文件：

```text
backend/.env.local
```

该文件已被 `.gitignore` 忽略，不会上传到 GitHub。请不要把真实 key 写入 README、前端代码或公开 issue。

也可以参考 `.env.example` 手动设置环境变量。常用项：

```text
DEEPSEEK_API_KEY=
DEEPSEEK_BASE_URL=https://api.deepseek.com/v1
LANGCHAIN_MODEL_NAME=deepseek-v4-pro
VIBE_TRADING_PATH=~/Desktop/github/Vibe-trading
VIBE_TRADING_TIMEOUT_SECONDS=8
VITE_API_BASE_URL=http://127.0.0.1:8002
```

## Vibe-Trading 接入

VibeStock 可以调用本机的 Vibe-Trading 项目作为 AI 分析引擎。默认路径是：

```text
~/Desktop/github/Vibe-trading
```

如果你的 Vibe-Trading 放在其他路径，可以在右侧 AI 设置区修改。推荐调用方式：

```text
VibeStock 前端
  -> VibeStock FastAPI 后端
  -> 本机 Vibe-Trading CLI 或源码入口
  -> DeepSeek API
```

如果 Vibe-Trading 不可用，VibeStock 会自动退回本地结构化分析，页面不会因此崩溃。

## 行情数据源

默认使用 `auto` 模式：

```text
TencentProvider -> EastmoneyProvider -> AkshareProvider -> YahooProvider -> MockProvider
```

说明：

- A 股优先使用腾讯、东方财富、AkShare。
- 港股和美股优先通过 YahooProvider 获取。
- 外部数据源失败时会使用缓存或 MockProvider 兜底，保证界面可用。
- 行情数据仅供学习和展示，不保证实时性、完整性或绝对准确性。

可选环境变量：

```text
MARKET_DATA_PROVIDER=auto
TENCENT_ENABLE=true
EASTMONEY_ENABLE=true
AKSHARE_ENABLE=true
YAHOO_ENABLE=true
CACHE_TTL_SECONDS=5
```

## 常用开发命令

前端构建：

```bash
cd frontend
npm run build
```

前端预览：

```bash
cd frontend
npm run preview
```

后端语法检查：

```bash
python -m compileall backend
```

## 生产部署提示

当前项目默认按本机开发环境运行：

- 前端：`http://localhost:5173`
- 后端：`http://127.0.0.1:8002`

如果要部署到服务器，需要修改：

- `frontend` 的 `VITE_API_BASE_URL`
- `backend/main.py` 中的 CORS 允许来源
- API key、缓存路径、数据源开关等环境变量

## 常见问题

### 1. 前端页面打不开

确认前端服务是否启动：

```bash
cd frontend
npm run dev
```

然后访问 `http://localhost:5173`。

### 2. 页面打开了但没有行情

确认后端是否启动：

```text
http://127.0.0.1:8002/api/health
```

如果健康检查失败，重新启动后端。

### 3. AI 没有回答或回答很慢

检查：

- DeepSeek API key 是否已配置。
- 本机网络是否可访问 DeepSeek API。
- Vibe-Trading 路径是否正确。
- 后端终端是否有报错。

即使 AI 模型不可用，VibeStock 也会尽量返回本地分析兜底结果。

### 4. Windows 提示无法运行 `Activate.ps1`

在 PowerShell 中执行：

```powershell
Set-ExecutionPolicy -Scope Process -ExecutionPolicy Bypass
```

然后重新执行：

```powershell
.\.venv\Scripts\Activate.ps1
```

### 5. 想做真正的安装包

当前仓库还没有提供 `.exe` 或 `.dmg`。如果要面向普通用户分发，推荐后续增加：

- Electron 或 Tauri 桌面壳
- GitHub Releases
- Windows `.exe` 安装包
- macOS `.dmg` 或 `.zip` 应用包
- 自动更新和本地配置迁移

## GitHub 上传建议

上传前确认不要提交这些文件：

```text
.env
backend/.env.local
backend/.market-cache/
backend/.vibe-trading-home/
frontend/node_modules/
frontend/dist/
*.tsbuildinfo
__pycache__/
```

这些规则已经写入 `.gitignore`。

## License

当前仓库尚未附带开源许可证。公开发布前建议补充 `LICENSE` 文件，并确认 Vibe-Trading、lightweight-charts、GSAP 等依赖的许可证要求。
