"""AES-256-GCM 加密/解密 API Key，密钥来自 auth.secret_key。"""

from __future__ import annotations

import base64
import hashlib
import os

from cryptography.hazmat.primitives.ciphers.aead import AESGCM


def _derive_key(secret: str) -> bytes:
    """从 secret_key 派生 32 字节 AES-256 密钥。"""
    return hashlib.sha256(secret.encode()).digest()


def encrypt_api_key(plaintext: str, secret: str) -> str:
    """加密 API Key，返回 base64 编码的 nonce + ciphertext。"""
    key = _derive_key(secret)
    aesgcm = AESGCM(key)
    nonce = os.urandom(12)  # 96-bit nonce
    ciphertext = aesgcm.encrypt(nonce, plaintext.encode(), None)
    return base64.b64encode(nonce + ciphertext).decode()


def decrypt_api_key(encrypted: str, secret: str) -> str:
    """解密 base64 编码的 API Key。"""
    key = _derive_key(secret)
    raw = base64.b64decode(encrypted)
    nonce = raw[:12]
    ciphertext = raw[12:]
    aesgcm = AESGCM(key)
    return aesgcm.decrypt(nonce, ciphertext, None).decode()


def mask_api_key(key: str) -> str:
    """脱敏显示 API Key：前 4 + 后 4 位，中间用 **** 替代。"""
    if len(key) <= 8:
        return "****"
    return f"{key[:4]}****{key[-4:]}"
