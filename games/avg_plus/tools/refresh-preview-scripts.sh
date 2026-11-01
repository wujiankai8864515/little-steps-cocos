#!/bin/sh
# 清「编辑器预览 / 场景播放」用的脚本 bundle（editor + preview），不删 library/。
# 下次在 Cocos 里点预览时会从 assets/**/*.ts 重新打包。
set -e
root="$(cd "$(dirname "$0")/.." && pwd)"
clear_target() {
  target="$1"
  name="$2"
  if [ -d "$target/chunks" ]; then
    rm -rf "$target/chunks"
  fi
  rm -f "$target/import-map.json" "$target/assembly-record.json" "$target/main-record.json" "$target/resolution-detail-map.json" 2>/dev/null || true
  echo "已清除 ${name} 脚本 bundle：$target"
}
clear_target "$root/temp/programming/packer-driver/targets/editor" "editor"
clear_target "$root/temp/programming/packer-driver/targets/preview" "preview"
echo "请在 Cocos 中停止预览后再点一次「播放/预览」。"
