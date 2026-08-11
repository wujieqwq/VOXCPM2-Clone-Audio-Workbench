// Electron 主进程（CommonJS，避免 ESM 与 child_process 的坑）
// 职责：启动后端(FastAPI) -> 轮询就绪 -> 打开窗口加载后端地址 -> 退出时清理后端。
const { app, BrowserWindow, dialog } = require("electron");
const { spawn } = require("child_process");
const path = require("path");
const fs = require("fs");
const http = require("http");

const isDev = !app.isPackaged;
const BACKEND_HOST = "127.0.0.1";
const BACKEND_PORT = 8808;

// 项目根（开发态）/ 安装根（打包态，exe 同级）
const projectRoot = path.join(__dirname, "..");
function getAppRoot() {
  return isDev ? projectRoot : path.dirname(app.getPath("exe"));
}

function getConfigPath(root) {
  return path.join(root, "config.yaml");
}

// 定位后端可执行文件
function resolveBackendCommand(root) {
  if (!isDev) {
    const exe = path.join(process.resourcesPath, "backend", "backend.exe");
    return { cmd: exe, args: ["--config", getConfigPath(root)] };
  }
  // 开发态：用仓库内 .venv 的 python 跑 run.py（便于本地联调，无需先打几 GB 的 exe）
  const python = path.join(projectRoot, ".venv", "Scripts", "python.exe");
  return { cmd: python, args: ["run.py", "--config", getConfigPath(root)] };
}

let backendProc = null;

function ensureConfig(root) {
  const cfg = getConfigPath(root);
  if (fs.existsSync(cfg)) return cfg;
  // 兜底：若没有 config.yaml（理论上不会，已通过 extraFiles 随包），写入最小可用配置
  const fallback = `server:\n  host: ${BACKEND_HOST}\n  port: ${BACKEND_PORT}\nmodels:\n  default: voxcpm2\n  models_dir: models\npaths:\n  data_dir: data\n  audio_dir: data/audio\n  workspaces_dir: data/workspaces\n`;
  fs.writeFileSync(cfg, fallback, "utf-8");
  return cfg;
}

function startLogPath(root) {
  const dir = path.join(root, "data");
  fs.mkdirSync(dir, { recursive: true });
  return path.join(dir, "backend.log");
}

function spawnBackend(root) {
  const { cmd, args } = resolveBackendCommand(root);
  const logPath = startLogPath(root);
  const logStream = fs.openSync(logPath, "a");
  console.log(`[electron] spawn backend: ${cmd} ${args.join(" ")}`);

  backendProc = spawn(cmd, args, {
    cwd: root,
    windowsHide: false,
    stdio: ["ignore", logStream, logStream],
  });

  backendProc.on("error", (err) => {
    console.error("[electron] backend spawn error:", err);
  });
  backendProc.on("exit", (code) => {
    console.log(`[electron] backend exited with code ${code}`);
  });
  return backendProc;
}

function pollBackendReady(timeoutMs) {
  const url = `http://${BACKEND_HOST}:${BACKEND_PORT}/api/models/available`;
  const deadline = Date.now() + timeoutMs;
  return new Promise((resolve) => {
    const tick = () => {
      const req = http.get(url, (res) => {
        res.resume();
        if (res.statusCode === 200) return resolve(true);
        retry();
      });
      req.on("error", retry);
      req.setTimeout(2000, () => {
        req.destroy();
        retry();
      });
    };
    const retry = () => {
      if (Date.now() > deadline) return resolve(false);
      setTimeout(tick, 500);
    };
    tick();
  });
}

function killBackend() {
  if (!backendProc) return;
  const pid = backendProc.pid;
  try {
    // Windows 下用 taskkill 杀掉进程树（uvicorn 会 fork 子进程）
    if (process.platform === "win32" && pid) {
      spawn("taskkill", ["/pid", String(pid), "/T", "/F"], { stdio: "ignore" });
    } else {
      backendProc.kill("SIGTERM");
    }
  } catch (e) {
    console.error("[electron] kill backend failed:", e);
  }
  backendProc = null;
}

function createWindow(root) {
  const win = new BrowserWindow({
    width: 1280,
    height: 800,
    minWidth: 960,
    minHeight: 640,
    backgroundColor: "#0c0b09",
    icon: path.join(__dirname, "icon.ico"),
    webPreferences: {
      nodeIntegration: false,
      contextIsolation: true,
    },
  });

  win.loadURL(`http://${BACKEND_HOST}:${BACKEND_PORT}`);
  win.on("closed", () => {
    // 窗口关闭即视为退出应用
    app.quit();
  });
  return win;
}

async function bootstrap() {
  const root = getAppRoot();
  ensureConfig(root);
  spawnBackend(root);

  const ready = await pollBackendReady(180000);
  if (!ready) {
    dialog.showErrorBox(
      "后端启动失败",
      `无法在 180 秒内连接到语音引擎(${BACKEND_HOST}:${BACKEND_PORT})。\n请查看 ${path.join(root, "data", "backend.log")} 排查原因。`
    );
    killBackend();
    app.quit();
    return;
  }
  createWindow(root);
}

app.whenReady().then(bootstrap);

app.on("before-quit", () => {
  killBackend();
});

app.on("window-all-closed", () => {
  // Windows/Linux 上由 before-quit 统一清理；mac 也直接退出
  app.quit();
});
