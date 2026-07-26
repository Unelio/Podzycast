#!/usr/bin/env bash
set -euo pipefail

script_dir="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
app_dir="$(cd "$script_dir" && pwd)"
cache_dir="$app_dir/.cache/electron-builder"
artifact_dir="$cache_dir/appimage/appimage-12.0.1"
artifact_name="appimage-12.0.1"
mirror_url="https://registry.npmmirror.com/-/binary/electron-builder-binaries"

ensure_dependencies() {
	if [[ -x "$app_dir/node_modules/app-builder-bin/linux/x64/app-builder" ]]; then
		return
	fi

	if [[ ! -f "$app_dir/package-lock.json" ]]; then
		echo "Missing dependencies and no package-lock.json found to restore them." >&2
		exit 1
	fi

	echo "node_modules missing, running npm ci before packaging..." >&2
	(cd "$app_dir" && npm ci)
}

mkdir -p "$cache_dir"

ensure_dependencies

if [[ ! -d "$artifact_dir" ]]; then
	ELECTRON_BUILDER_CACHE="$cache_dir" "$app_dir/node_modules/app-builder-bin/linux/x64/app-builder" download-artifact \
		--name "$artifact_name" \
		--url "$mirror_url/$artifact_name/$artifact_name.7z" || true
fi

if [[ ! -d "$artifact_dir" ]]; then
	echo "Unable to seed AppImage cache at $artifact_dir" >&2
	exit 1
fi

cd "$app_dir"

for arch in x64 arm64; do
	echo "Building AppImage for $arch..." >&2
	if [[ "$arch" == "x64" ]]; then
		ARCH_SUFFIX="x86_64"
	else
		ARCH_SUFFIX="arm64"
	fi

	ARCH_SUFFIX="$ARCH_SUFFIX" ELECTRON_BUILDER_CACHE="$cache_dir" npx electron-builder --linux AppImage --$arch
done
