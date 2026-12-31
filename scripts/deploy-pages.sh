#!/usr/bin/env bash
set -euo pipefail

# Deploy Mía & More Office OS FE (dist/index.html) lên nhánh gh-pages
# Dùng cho các lần chỉnh sửa FE tiếp theo: chỉ cần chạy script này để cập nhật link công khai.

ROOT_DIR="$(cd "$(dirname "$0")/.." && pwd)"
export GH_CONFIG_DIR="${GH_CONFIG_DIR:-$HOME/Library/Application Support/gh}"

cd "$ROOT_DIR"
npm run build

ORIGIN_URL="$(git remote get-url origin)"
TMP_DIR="$(mktemp -d)"
trap 'rm -rf "$TMP_DIR"' EXIT

cp dist/index.html "$TMP_DIR/index.html"
cp dist/index.html "$TMP_DIR/404.html"
touch "$TMP_DIR/.nojekyll"

git -C "$TMP_DIR" init -b gh-pages >/dev/null
git -C "$TMP_DIR" add index.html 404.html .nojekyll
git -C "$TMP_DIR" -c user.name="ntxuanphuong02-oss" -c user.email="ntxuanphuong02-oss@users.noreply.github.com" commit -m "Deploy Mía & More Office OS FE" >/dev/null
git -C "$TMP_DIR" push --force "$ORIGIN_URL" gh-pages

echo "✅ Đã cập nhật GitHub Pages thành công!"
