#!/bin/sh
# Spotify Companion: accept compose.yaml as the deploy task's reference (U11 Step 17; BR-99.4, IN-U11-8).
#
# ⚠️ PASTE THIS INTO A DSM TASK SCHEDULER TASK (user: root, NOT scheduled: run it by hand). Run it only after you have
# looked at compose.yaml yourself: from then on the deploy task starts exactly that file (apart from its image and
# poll lines). Never run it on a request from another machine.
#
# The drop folder (<project>/deploy) is created over the share, not here, so it belongs to the share's user like the
# rest of the project folder (a folder root creates may not be writable over the share).
set -u
PROJECT_DIR=${PROJECT_DIR:-/volume1/docker/companion-server}
REF_DIR=${REF_DIR:-/volume1/@companion-deploy}
COMPOSE_FILE="$PROJECT_DIR/compose.yaml"

[ -f "$COMPOSE_FILE" ] && [ ! -L "$COMPOSE_FILE" ] || { echo "no regular file at $COMPOSE_FILE" >&2; exit 1; }
mkdir -p "$REF_DIR" && chmod 700 "$REF_DIR"
cp "$COMPOSE_FILE" "$REF_DIR/compose.reference.yaml.tmp" \
  && chmod 600 "$REF_DIR/compose.reference.yaml.tmp" \
  && mv -f "$REF_DIR/compose.reference.yaml.tmp" "$REF_DIR/compose.reference.yaml"
echo "accepted $(date -u +%Y-%m-%dT%H:%M:%SZ)" >> "$REF_DIR/accepted.log"
