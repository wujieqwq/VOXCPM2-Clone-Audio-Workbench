# 模型说明

> 本项目使用本地 **VoxCPM2** 模型实现语音克隆 / 语音设计，完全离线运行。
> 模型权重体积约 **4.7 GB**，**不随 Git 仓库分发**，需自行下载并放到 `models/` 目录下。

---

## 一、模型简介

VoxCPM2 是 OpenBMB 开源的 tokenizer-free 扩散自回归 TTS 模型：

| 属性 | 值 |
|---|---|
| 架构 | Tokenizer-free Diffusion Autoregressive（LocEnc → TSLM → RALM → LocDiT） |
| 参数量 | 2B |
| 支持语言 | 30 种（中、英、日、韩、法、德、俄……）+ 中文方言 |
| 音频输出 | 48 kHz（参考音频 16 kHz 即可，内置 AudioVAE V2 超分） |
| 显存需求 | ~8 GB VRAM |
| dtype | bfloat16 |
| 许可证 | Apache-2.0（可商用） |

- GitHub：https://github.com/OpenBMB/VoxCPM
- HuggingFace：https://huggingface.co/openbmb/VoxCPM2
- 文档：https://voxcpm.readthedocs.io/

---

## 二、为什么 `models/` 不在仓库里

`models/` 已在 `.gitignore` 中忽略，原因：

1. 单个权重文件 4.3 GB，**远超 GitHub 单文件 100 MB 限制**；
2. 模型会更新版本，外置存放便于在软件内切换；
3. 避免仓库体积膨胀。

clone 仓库后 `models/` 目录为空（或不存在），请按下面的步骤下载权重。

---

## 三、获取模型权重

`models/VoxCPM2/` 目录需要包含以下文件（来自 HuggingFace `openbmb/VoxCPM2`）：

| 文件 | 大小 | 必需 | 说明 |
|---|---|---|---|
| `config.json` | ~4 KB | ✅ | 模型配置，有效模型判定必需 |
| `model.safetensors` | 4.3 GB | ✅ | 主权重 |
| `audiovae.pth` | 360 MB | ✅ | AudioVAE V2 权重 |
| `tokenizer.json` | 3.6 MB | — | 分词器 |
| `tokenizer_config.json` | ~5 KB | — | 分词器配置 |
| `special_tokens_map.json` | ~1.6 KB | — | 特殊 token |
| `tokenization_voxcpm2.py` | ~2.9 KB | — | 自定义分词逻辑 |
| `README.md` | ~7.6 KB | — | 模型卡（可选） |

### 方式一：huggingface-cli（推荐）

```bash
# 安装工具（若未装）
pip install -U "huggingface_hub[cli]"

# 下载到项目 models/VoxCPM2 目录
huggingface-cli download openbmb/VoxCPM2 \
    --local-dir models/VoxCPM2 \
    --local-dir-use-symlinks False
```

### 方式二：git lfs

```bash
git lfs install
git clone https://huggingface.co/openbmb/VoxCPM2 models/VoxCPM2
```

### 方式三：国内镜像（访问 HuggingFace 慢时）

```bash
HF_ENDPOINT=https://hf-mirror.com huggingface-cli download openbmb/VoxCPM2 \
    --local-dir models/VoxCPM2 \
    --local-dir-use-symlinks False
```

下载完成后，`models/VoxCPM2/` 应包含上表所有文件。

---

## 四、有效模型判定

后端 `backend/services/model_library.py` 扫描 `models/` 下的每个子目录，按以下标准判定**有效模型版本**：

1. 是目录（文件忽略）；
2. 目录名不以 `.` 或 `__` 开头；
3. **含 `config.json`**；
4. **含至少一个权重文件**（扩展名 `.safetensors` / `.pth` / `.pt` / `.bin` / `.gguf`）。

缺 `config.json` 会在面板里提示"缺少 config.json"；缺权重提示"缺少权重文件"。

软件左下角"模型库"面板会列出所有版本及其有效性、体积、类型。

---

## 五、切换模型版本

软件界面**左下角"模型库"面板**：

- 自动列出 `models/` 下所有子目录（版本）；
- 点击某个版本即切换为激活版本；
- 切换是**懒加载**：卸载旧实例 → 指向新目录 → 下次推理时才真正载入显存；
- 选择会写回 `config.yaml` 的 `active_model` 字段，重启后保持。

---

## 六、新增模型版本

当 VoxCPM 发布新版本（例如 `VoxCPM2-v2`）时：

1. 在 `models/` 下新建子目录，例如 `models/VoxCPM2-v2/`；
2. 把新版本的 `config.json` + 权重文件放进去；
3. 打开软件，左下角"模型库"面板会自动识别新版本；
4. 点击切换即可使用，无需改代码或重新打包。

> 版本名（子目录名）任意，但不能含 `/`、`\`、`..`（防路径穿越）。

---

## 七、配置说明

`config.yaml` 中的模型相关字段：

```yaml
models:
  default: voxcpm2          # 算法族（注册表 key，目前仅 voxcpm2）
  cache_size: 1              # 同时驻留显存的模型数量（LRU 缓存）
  vram_buffer_gb: 1.0        # 保留给系统的显存缓冲
  models_dir: ./models       # 模型库根目录（相对运行目录）
  active_model: VoxCPM2      # 当前激活版本（对应 models/ 下子目录名）
```

- `models_dir`：模型库根目录，软件启动时扫描它下面的子目录；
- `active_model`：激活版本名，**与子目录名一致**；切换模型时自动写回此字段；
- `default`：算法族注册 key，由代码决定，不是版本名，一般不动。

---

## 八、推理参数

VoxCPM2 暴露两个可调参数（在各 TTS 节点上设置）：

| 参数 | 范围 | 默认 | 说明 |
|---|---|---|---|
| `cfg_value` | 1.0 – 5.0 | 3.0 | 生成音频与参考/描述的匹配度。值越大越贴合，过高可能不自然 |
| `inference_timesteps` | 5 – 30 | 15 | 扩散去噪步数。步数越多音质越好，但生成越慢 |

---

## 九、使用限制

VoxCPM2 官方明确要求：

- **严禁**用于冒充他人、欺诈、造谣；
- AI 生成的语音内容应**明确标注**为合成语音；
- 语音设计 / 风格控制的结果在不同次运行间可能有差异，建议生成 1–3 次取最佳；
- 极长或高表现力的输入可能出现不稳定。

详见 https://huggingface.co/openbmb/VoxCPM2 的 License 与 Limitations 章节。
