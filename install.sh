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
REF="${BOOK7_REF:-}"
INSTALL_DIR="${BOOK7_INSTALL_DIR:-${HOME}/.local/bin}"
INSTALL_ROOT="${BOOK7_INSTALL_ROOT:-${HOME}/.local/share/book7}"
ARTIFACT_NAME="book7-package.tar.gz"
CHECKSUM_NAME="book7-checksums.txt"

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
  if [ -z "$REF" ]; then
    echo "Fetching latest release..."
    REF=$(curl -fsSL "https://api.github.com/repos/${REPO}/releases/latest" | sed -n 's/.*"tag_name": *"\([^"]*\)".*/\1/p' | head -n 1)
  fi

  if [ -z "$REF" ]; then
    echo "Error: could not determine release tag for ${REPO}" >&2
    exit 1
  fi

  ARCHIVE_URL="https://github.com/${REPO}/releases/download/${REF}/${ARTIFACT_NAME}"
  CHECKSUM_URL="https://github.com/${REPO}/releases/download/${REF}/${CHECKSUM_NAME}"
  ARCHIVE_PATH="$TMPDIR/${ARTIFACT_NAME}"

  echo "Downloading book7 ${REF} from ${REPO}"
  curl -fsSL "$ARCHIVE_URL" -o "$ARCHIVE_PATH"

  if curl -fsSL "$CHECKSUM_URL" -o "$TMPDIR/${CHECKSUM_NAME}" 2>/dev/null; then
    EXPECTED_SHA="$(grep " ${ARTIFACT_NAME}\$" "$TMPDIR/${CHECKSUM_NAME}" | awk '{print $1}')"
    if [ -n "$EXPECTED_SHA" ]; then
      if command -v sha256sum >/dev/null 2>&1; then
        ACTUAL_SHA="$(sha256sum "$ARCHIVE_PATH" | awk '{print $1}')"
      elif command -v shasum >/dev/null 2>&1; then
        ACTUAL_SHA="$(shasum -a 256 "$ARCHIVE_PATH" | awk '{print $1}')"
      else
        ACTUAL_SHA=""
      fi

      if [ -n "$ACTUAL_SHA" ] && [ "$EXPECTED_SHA" != "$ACTUAL_SHA" ]; then
        echo "Error: checksum verification failed for ${ARTIFACT_NAME}" >&2
        exit 1
      fi
      echo "Checksum verified."
    fi
  else
    echo "Checksums not available for this release, skipping verification."
  fi

  PACKAGE_DIR="$TMPDIR/package"
  mkdir -p "$PACKAGE_DIR"
  tar -xzf "$ARCHIVE_PATH" -C "$PACKAGE_DIR"
fi

if [ ! -f "$PACKAGE_DIR/package.json" ] || [ ! -d "$PACKAGE_DIR/dist" ]; then
  echo "Error: invalid book7 package contents" >&2
  exit 1
fi

echo "Installing runtime dependencies ..."
rm -rf "$INSTALL_ROOT"
mkdir -p "$INSTALL_ROOT"
cp -R "$PACKAGE_DIR/dist" "$INSTALL_ROOT/dist"
cp "$PACKAGE_DIR/package.json" "$INSTALL_ROOT/package.json"
if [ -f "$PACKAGE_DIR/package-lock.json" ]; then
  cp "$PACKAGE_DIR/package-lock.json" "$INSTALL_ROOT/package-lock.json"
fi
(cd "$INSTALL_ROOT" && npm install --omit=dev --ignore-scripts)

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
