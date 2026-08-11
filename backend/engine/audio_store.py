from __future__ import annotations

import logging
import os
import uuid
from io import BytesIO
from typing import Optional

import numpy as np

logger = logging.getLogger(__name__)


class AudioStore:
    def __init__(self, audio_dir: str):
        self._audio_dir = audio_dir
        self._buffers: dict[str, BytesIO] = {}
        os.makedirs(audio_dir, exist_ok=True)

    def start_stream(self) -> str:
        audio_id = self._new_id()
        self._buffers[audio_id] = BytesIO()
        logger.debug("Started stream buffer: %s", audio_id)
        return audio_id

    def append_chunk(self, audio_id: str, chunk: np.ndarray, sample_rate: int) -> None:
        if audio_id not in self._buffers:
            self._buffers[audio_id] = BytesIO()
        buf = self._buffers[audio_id]
        import soundfile as sf

        sf.write(buf, chunk, sample_rate, format="WAV")
        buf.seek(0, os.SEEK_END)

    def finalize_stream(self, audio_id: str, sample_rate: int) -> str:
        if audio_id not in self._buffers:
            raise ValueError(f"No stream buffer for {audio_id}")
        buf = self._buffers.pop(audio_id)
        buf.seek(0)
        file_path = self._get_path(audio_id)
        with open(file_path, "wb") as f:
            f.write(buf.read())
        logger.info("Stream finalized: %s -> %s", audio_id, file_path)
        return file_path

    def save(self, wav: np.ndarray, sample_rate: int, audio_id: Optional[str] = None) -> str:
        audio_id = audio_id or self._new_id()
        file_path = self._get_path(audio_id)
        import soundfile as sf

        sf.write(file_path, wav, sample_rate)
        logger.info("Audio saved: %s (%dHz, %d samples)", audio_id, sample_rate, len(wav))
        return audio_id

    def get_path(self, audio_id: str) -> Optional[str]:
        path = self._get_path(audio_id)
        if os.path.isfile(path):
            return path
        return None

    def load(self, audio_id: str) -> Optional[tuple]:
        """读取音频文件为 (wav: np.ndarray, sample_rate: int)。文件不存在返回 None。"""
        path = self.get_path(audio_id)
        if not path:
            return None
        import soundfile as sf

        wav, sr = sf.read(path, dtype="float32")
        # soundfile 对单声道返回 1D,对多声道返回 2D;time_stretch 要求 1D
        if wav.ndim > 1:
            wav = wav.mean(axis=1)
        return wav, sr

    def get_stream_buffer_chunks(self, audio_id: str) -> Optional[bytes]:
        if audio_id not in self._buffers:
            return None
        buf = self._buffers[audio_id]
        pos = buf.tell()
        buf.seek(0)
        data = buf.read()
        buf.seek(pos)
        return data

    def delete(self, audio_id: str) -> bool:
        path = self._get_path(audio_id)
        if path and os.path.isfile(path):
            os.remove(path)
            logger.info("Audio deleted: %s", audio_id)
            return True
        if audio_id in self._buffers:
            del self._buffers[audio_id]
            return True
        return False

    def _get_path(self, audio_id: str) -> str:
        return os.path.join(self._audio_dir, f"{audio_id}.wav")

    @staticmethod
    def _new_id() -> str:
        return uuid.uuid4().hex[:12]
