#!/bin/bash
# Install as root in the arm64 Trixie image chroot.
set -euo pipefail

SRC="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
DEST=/opt/piplayer/control

export DEBIAN_FRONTEND=noninteractive
apt-get update
apt-get install -y --no-install-recommends python3 systemd

install -d -m 0755 "$DEST/bin"
install -m 0755 "$SRC/bin/piplayer-control" "$DEST/bin/"
install -m 0644 "$SRC/capabilities.json" "$DEST/"
apt-get clean
