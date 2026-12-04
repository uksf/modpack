#!/bin/sh
set -eu

if [ $# -lt 1 ] || [ $# -gt 2 ]; then
    echo "usage: $0 <cache-dir> [dest]" >&2
    exit 2
fi

model=ggml-base.en.bin
pointer_url=https://huggingface.co/ggerganov/whisper.cpp/raw/main/$model
blob_url=https://huggingface.co/ggerganov/whisper.cpp/resolve/main/$model
cache_dir=$1
dest=${2:-$(CDPATH= cd -- "$(dirname -- "$0")/.." && pwd)/$model}
cache_path=$cache_dir/$model

sha256_of() {
    if [ -f "$1" ]; then sha256sum "$1" | cut -d' ' -f1; fi
}

oid=$(curl -fsSL --retry 3 "$pointer_url" | sed -n 's/^oid sha256:\([0-9a-f]\{64\}\)$/\1/p')
if [ -z "$oid" ]; then
    echo "[whisper-model] could not parse LFS pointer oid from $pointer_url" >&2
    exit 1
fi
echo "[whisper-model] upstream oid: $oid"

if [ "$(sha256_of "$dest")" = "$oid" ]; then
    echo "[whisper-model] dest already up to date: $dest"
    exit 0
fi

mkdir -p "$cache_dir"
if [ "$(sha256_of "$cache_path")" = "$oid" ]; then
    echo "[whisper-model] cache hit: $cache_path"
else
    echo "[whisper-model] downloading $blob_url ..."
    tmp=$cache_path.tmp
    curl -fsSL --retry 3 -o "$tmp" "$blob_url"
    downloaded=$(sha256_of "$tmp")
    if [ "$downloaded" != "$oid" ]; then
        rm -f "$tmp"
        echo "[whisper-model] downloaded sha $downloaded != upstream $oid" >&2
        exit 1
    fi
    mv -f "$tmp" "$cache_path"
    echo "[whisper-model] cached: $cache_path"
fi

cp -f "$cache_path" "$dest"
echo "[whisper-model] provisioned -> $dest"
