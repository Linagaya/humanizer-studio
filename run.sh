#!/usr/bin/env sh
set -eu

cd "$(dirname "$0")"
: "${SGLANG_BASE_URL:=http://127.0.0.1:30000/v1}"
: "${SGLANG_MODEL:=Qwen/Qwen2.5-7B-Instruct}"
: "${HUMANIZER_PORT:=8765}"
export SGLANG_BASE_URL SGLANG_MODEL HUMANIZER_PORT

printf 'Humanizer Studio: http://127.0.0.1:%s\n' "$HUMANIZER_PORT"
printf 'SGLang: %s (model: %s)\n' "$SGLANG_BASE_URL" "$SGLANG_MODEL"
exec python server.py
