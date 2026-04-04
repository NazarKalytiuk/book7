#!/bin/sh
# book7 installer
set -eu

if ! command -v node >/dev/null 2>&1; then
  echo "Error: node is required to install book7" >&2
  exit 1
fi

if ! command -v npm >/dev/null 2>&1; then
  echo "Error: npm is required to install book7" >&2
  exit 1
fi

if ! command -v curl >/dev/null 2>&1; then
  echo "Error: curl is required to install book7" >&2
  exit 1
fi

if ! command -v tar >/dev/null 2>&1; then
  echo "Error: tar is required to install book7" >&2
  exit 1
fi

REPO="${BOOK7_REPO:-NazarKalytiuk/book7}"
REF="${BOOK7_REF:-main}"
INSTALL_DIR="${BOOK7_INSTALL_DIR:-${HOME}/.local/bin}"
INSTALL_ROOT="${BOOK7_INSTALL_ROOT:-${HOME}/.local/share/book7}"

TMPDIR=$(mktemp -d)
cleanup() {
  rm -rf "$TMPDIR"
}
trap cleanup EXIT INT TERM

mkdir -p "$INSTALL_DIR"
mkdir -p "$INSTALL_ROOT"

PACKAGE_DIR=""

if [ -f "./package.json" ] && [ -d "./src" ]; then
  PACKAGE_DIR="$(pwd)"
  echo "Installing book7 from local checkout: $PACKAGE_DIR"
else
  ARCHIVE_URL="https://codeload.github.com/${REPO}/tar.gz/refs/heads/${REF}"
  ARCHIVE_PATH="$TMPDIR/book7.tar.gz"

  echo "Downloading book7 from ${REPO}@${REF}"
  curl -fsSL "$ARCHIVE_URL" -o "$ARCHIVE_PATH"
  tar -xzf "$ARCHIVE_PATH" -C "$TMPDIR"

  EXTRACTED_DIR=$(find "$TMPDIR" -mindepth 1 -maxdepth 1 -type d | head -n 1)
  if [ -z "$EXTRACTED_DIR" ]; then
    echo "Error: could not unpack repository archive" >&2
    exit 1
  fi
  PACKAGE_DIR="$EXTRACTED_DIR"
fi

BUILD_DIR="$TMPDIR/build"
mkdir -p "$BUILD_DIR"

cp "$PACKAGE_DIR/package.json" "$BUILD_DIR/package.json"
if [ -f "$PACKAGE_DIR/package-lock.json" ]; then
  cp "$PACKAGE_DIR/package-lock.json" "$BUILD_DIR/package-lock.json"
fi
cp -R "$PACKAGE_DIR/src" "$BUILD_DIR/src"
if [ -f "$PACKAGE_DIR/tsconfig.json" ]; then
  cp "$PACKAGE_DIR/tsconfig.json" "$BUILD_DIR/tsconfig.json"
fi

echo "Building book7 ..."
(cd "$BUILD_DIR" && npm install && npm run build && npm prune --omit=dev)

rm -rf "$INSTALL_ROOT/dist" "$INSTALL_ROOT/node_modules" "$INSTALL_ROOT/package.json"
cp -R "$BUILD_DIR/dist" "$INSTALL_ROOT/dist"
cp -R "$BUILD_DIR/node_modules" "$INSTALL_ROOT/node_modules"
cp "$BUILD_DIR/package.json" "$INSTALL_ROOT/package.json"

cat > "$INSTALL_DIR/book7" <<EOF
#!/bin/sh
exec node "$INSTALL_ROOT/dist/index.js" "\$@"
EOF

cat > "$INSTALL_DIR/book7-mcp" <<EOF
#!/bin/sh
exec node "$INSTALL_ROOT/dist/mcp-stdio.js" "\$@"
EOF

chmod +x "$INSTALL_DIR/book7" "$INSTALL_DIR/book7-mcp"

echo ""
echo "Installed:"
echo "  $INSTALL_DIR/book7"
echo "  $INSTALL_DIR/book7-mcp"
echo ""
echo "If needed, add this to your shell profile:"
echo "  export PATH=\"$INSTALL_DIR:\$PATH\""
