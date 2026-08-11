# 铸光音频工作站

基于节点连线的可视化音频工作站,使用本地 **VoxCPM2** 模型实现语音克隆与语音设计,无需联网、无需 API Key。

用户可在 React Flow 画布上将参考音频、语音风格指令、文本提示词和 TTS 节点进行连线,在本地 GPU 上生成克隆语音或设计语音。

## 功能特性

- **本地推理** — 内置 VoxCPM2 模型,完全离线运行,无需云端 API
- **可视化节点编辑器** — 拖拽连线,所见即所得的音频处理流程
- **语音克隆 (Voice Clone)** — 参考音频 + 文本 + 风格,克隆目标音色
- **语音设计 (Voice Design)** — 无需参考音频,通过文字描述生成全新音色
- **终极克隆 (Ultimate Clone)** — 参考音频 + 文本 + 转写稿,完美复刻细节
- **链路执行** — 单击节点只运行其上下游子图
- **音频暂存区** — 保存、管理和回放生成的音频片段
- **多工作区** — 支持创建和管理多个独立工作区

## 节点类型

| 节点 | 说明 |
|---|---|
| 参考音频 (Reference Audio) | 上传参考语音样本 |
| 语音风格 (Voice Style) | 情感/表达方式的导演指令 |
| 提示词 (Prompt) | 待合成的文本内容 |
| 语音克隆 (Voice Clone) | 参考 audio + 风格 + 文本,调用克隆模型 |
| 语音设计 (Voice Design) | 文字描述 + 文本,生成全新音色 |
| 终极克隆 (Ultimate Clone) | 参考 audio + 文本 + 转写稿,完美复刻 |
| 输出 (Artifact) | 播放/下载/暂存生成的音频 |

## 技术栈

- **前端**: React 19 + TypeScript + Vite + @xyflow/react (React Flow) + Lucide Icons
- **后端**: Python ≥ 3.10 + FastAPI + Uvicorn
- **TTS 引擎**: [VoxCPM2](https://github.com/OpenBMB/VoxCPM) 本地模型(需要 NVIDIA GPU,约 8GB VRAM)
- **深度学习**: PyTorch + voxcpm 包

## 环境要求

- **Node.js** ≥ 22(用于前端)
- **Python** ≥ 3.10 且 < 3.13(用于后端)
- **NVIDIA GPU**,显存 ≥ 8GB,已安装 NVIDIA 驱动和 CUDA Toolkit
- Windows / Linux 均可(项目主要在 Windows 上开发)

## 安装

```bash
git clone <repo-url>
cd TTStemplate
```

### 后端依赖

建议在虚拟环境中安装:

```bash
python -m venv .venv

# Windows
.venv\Scripts\activate
# Linux/macOS
# source .venv/bin/activate

pip install -e .
```

PyTorch 需要根据本机 CUDA 版本单独安装,例如:

```bash
pip install torch --index-url https://download.pytorch.org/whl/cu121
```

### 前端依赖

```bash
npm install
```

## 配置

所有配置集中在项目根目录的 `config.yaml`:

```yaml
server:
  host: "127.0.0.1"
  port: 8808

models:
  default: "voxcpm2"
  cache_size: 1              # 同时驻留显存的模型数量(LRU 缓存)
  vram_buffer_gb: 1.0        # 保留给系统的显存缓冲
  model_path: "./pretrained_models/VoxCPM2"

paths:
  data_dir: "data"
  audio_dir: "data/audio"            # 生成的音频文件
  workspaces_dir: "data/workspaces"  # 工作区 JSON

llm:
  enabled: false             # LLM 辅助功能(预留)
```

VoxCPM2 预训练权重默认放在 `pretrained_models/VoxCPM2/`。如果留空,会尝试从 HuggingFace `openbmb/VoxCPM2` 拉取(需要联网,仅首次)。

## 启动开发环境

一行命令同时启动前后端:

```bash
npm run dev
```

该命令会并行执行:

- **前端**: `vite --host 0.0.0.0`,监听 http://localhost:5173
- **后端**: `.venv\Scripts\python.exe run.py --dev`,监听 http://localhost:8808(支持热重载)

前端的 `/api` 请求会被 Vite 代理到后端 `:8808`(见 `vite.config.ts`)。

### 单独启动

```bash
npm run dev:client   # 仅前端 (Vite)
npm run dev:backend  # 仅后端 (FastAPI + Uvicorn,热重载)
```

后端也可直接用 Python 启动:

```bash
python run.py                    # 生产模式
python run.py --dev              # 开发模式(热重载)
python run.py --host 0.0.0.0 --port 9000   # 自定义地址
```

## 生产构建

```bash
npm run build    # tsc -b && vite build,前端产物输出到 dist/
```

生产模式下,如果存在 `frontend/dist/` 目录,后端会自动把它挂载到根路径,作为静态站点服务。因此可以只跑一个 Python 进程同时提供 API 和前端页面。

## 项目结构

```
TTStemplate/
├── config.yaml                # 全局配置(服务/模型/路径/LLM)
├── run.py                     # Python 入口 → backend.main.cli_entry
├── pyproject.toml             # Python 依赖与打包元数据
├── backend/                   # FastAPI 后端
│   ├── main.py                # create_app + 步骤执行器 + CLI
│   ├── config.py              # AppConfig 配置加载
│   ├── gpu_detect.py          # 启动时 GPU 检测
│   ├── api/                   # 路由层
│   │   ├── tasks.py           # 任务提交/查询/取消/SSE 流
│   │   ├── audio.py           # 音频文件读写
│   │   ├── workspaces.py      # 工作区 CRUD
│   │   ├── models.py          # 模型列表/状态/能力
│   │   ├── templates.py       # 语音风格模板
│   │   └── system.py          # GPU/系统状态
│   ├── engine/                # 核心引擎
│   │   ├── task_scheduler.py  # DAG 任务调度(拓扑排序 + 后台线程)
│   │   ├── model_manager.py   # 模型加载 / LRU 缓存 / VRAM 管理
│   │   └── audio_store.py     # 音频文件持久化
│   ├── models/                # TTS 模型插件
│   │   ├── base.py            # TTSModel 抽象基类
│   │   ├── registry.py        # 模型注册表(装饰器风格)
│   │   └── voxcpm2.py         # VoxCPM2 实现(克隆/设计/终极克隆/流式)
│   ├── services/
│   │   └── workspace_service.py
│   ├── templates/
│   │   └── voice_styles.json  # 内置语音风格预设
│   └── static/                # Swagger UI 资源
├── src/                       # React 前端
│   ├── App.tsx                # 主画布 + 工作区 + 暂存区
│   ├── main.tsx               # React 入口
│   ├── styles.css             # 全局样式
│   ├── api/client.ts          # API 客户端 + SSE 订阅
│   ├── nodes/                 # 7 种节点组件
│   ├── components/            # AudioPlayer / ContextMenu / ModelSelector / StreamingPlayer
│   ├── hooks/                 # useWorkspace + RunContext
│   └── types/index.ts
├── pretrained_models/VoxCPM2/ # 预训练模型权重
├── data/                      # 运行时数据(gitignored)
│   ├── audio/                 # 生成的音频文件
│   └── workspaces/            # 工作区 JSON
└── vite.config.ts             # :5173,/api 代理到 :8808
```

## 工作原理

整个系统把**节点图当作 DAG 任务**在后端执行:

1. **前端** 用 React Flow 连出 `nodes` + `edges`,提交到 `POST /api/tasks`
2. **后端调度器** 对节点做 Kahn **拓扑排序**(`task_scheduler.py`),自动检测环
3. **后台 worker 线程** 按顺序执行每个节点:
   - `referenceAudio` / `voiceStyle` / `prompt` → 提取上游数据
   - `voiceClone` / `voiceDesign` / `ultimateClone` → 调用 VoxCPM2 推理,产出 `audio_id`
   - `artifact` → 收集上游音频作为最终输出
4. 前端通过 **SSE**(`GET /api/tasks/{id}/stream`,0.3s 轮询)实时拿到进度,完成后把 `audio_id` 回写到 artifact 节点
5. 支持**链路执行**:只跑某个节点的上游 + 下游子图

**模型懒加载**:`ModelManager` 在首次推理时才把 VoxCPM2 载入显存,之后按 LRU 策略缓存(`cache_size: 1` 默认只驻留一个模型)。

## 关键推理参数

VoxCPM2 暴露两个可调参数(在各 TTS 节点上设置):

| 参数 | 范围 | 默认 | 说明 |
|---|---|---|---|
| `cfg_value` | 1.0 – 5.0 | 3.0 | 控制生成音频与参考/描述的匹配度。值越大越贴合,但过高可能不自然 |
| `inference_timesteps` | 5 – 30 | 15 | 扩散去噪步数。步数越多音质越好,但生成越慢 |

## API 接口

后端启动后访问 http://localhost:8808/docs 查看完整的交互式 Swagger 文档。

| 方法 | 路径 | 说明 |
|---|---|---|
| POST | `/api/tasks` | 提交节点图任务 |
| GET | `/api/tasks/{id}` | 查询任务状态 |
| DELETE | `/api/tasks/{id}` | 取消任务 |
| GET | `/api/tasks/{id}/stream` | 任务进度 SSE 流 |
| GET | `/api/audio/{id}` | 获取音频文件 (WAV) |
| GET | `/api/models` | 列出可用模型 |
| GET | `/api/models/{id}/capabilities` | 查询模型能力与参数范围 |
| GET | `/api/workspaces` | 列出所有工作区 |
| POST | `/api/workspaces` | 创建工作区 |
| GET | `/api/workspaces/{id}` | 获取工作区数据 |
| PUT | `/api/workspaces/{id}` | 更新工作区 |
| DELETE | `/api/workspaces/{id}` | 删除工作区 |
| GET | `/api/templates/voice-styles` | 获取内置语音风格模板 |
| GET | `/api/system/gpu` | 查询 GPU 信息 |
| GET | `/api/system/status` | 系统综合状态 |

## License

本项目基于开源项目https://github.com/Chentx1243/mimo-tts-studio修改而来,核心能力来自 [OpenBMB/VoxCPM](https://github.com/OpenBMB/VoxCPM)。
