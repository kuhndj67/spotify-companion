#!/bin/sh
# Spotify Companion deploy task (U11 Step 17; BR-99, IN-U11-8; docs/INSTALL-SERVER.md N8).
# PASTE INTO A DSM TASK (user root, every minute). Never run it from a file on a share: a root task running a
# file others can write gives them root. Requests: <id> status|logs|stop|start|recreate|deploy <version>
# Answer: result.<id> (one name, polled over SMB, read stale), or result if no id.
# DSM limits this box to 8192 characters: test/deployTask.test.ts keeps the file under 7800.

set -u
umask 022

PROJECT_DIR=${PROJECT_DIR:-/volume1/docker/companion-server}
REF_DIR=${REF_DIR:-/volume1/@companion-deploy}
COMPOSE_PROJECT=spotify-companion
CONTAINER=spotify-companion
IMAGE_REPO=ghcr.io/kuhndj67/spotify-companion
HEALTH_WAIT_S=${HEALTH_WAIT_S:-180}
MAX_REQUEST_BYTES=200

DROP="$PROJECT_DIR/deploy"
COMPOSE_FILE="$PROJECT_DIR/compose.yaml"
REF="$REF_DIR/compose.reference.yaml"
LOCK="$REF_DIR/lock"

VERSION_RE='^[0-9]+\.[0-9]+\.[0-9]+(-[0-9A-Za-z.]+)?$'

parse_request() {
  REQ_ID=''; REQ_VERB=''; REQ_VERSION=''
  _line=$1
  [ -n "$_line" ] || return 2
  [ "${#_line}" -le "$MAX_REQUEST_BYTES" ] || return 2
  case $_line in *[!0-9A-Za-z.\ -]*) return 2 ;; esac
  case $_line in ' '*|*' '|*'  '*) return 2 ;; esac
  set -f
  set -- $_line
  set +f
  [ $# -ge 2 ] || return 2
  _id=$1; _verb=$2
  case $_id in *[!0-9A-Za-z-]*) return 2 ;; esac
  [ "${#_id}" -ge 1 ] && [ "${#_id}" -le 40 ] || return 2
  case $_verb in
    status|logs|stop|start|recreate)
      [ $# -eq 2 ] || return 2 ;;
    deploy)
      [ $# -eq 3 ] || return 2
      printf '%s\n' "$3" | grep -Eq "$VERSION_RE" || return 2
      REQ_VERSION=$3 ;;
    *) return 2 ;;
  esac
  REQ_ID=$_id; REQ_VERB=$_verb
  return 0
}

normalise_compose() {
  sed -E 's#^([[:space:]]*image:[[:space:]]*).*$#\1<IMAGE>#; s#^([[:space:]]*POLL_INTERVAL_MS:[[:space:]]*).*$#\1<POLL>#' "$1"
}

check_allowed_values() {
  _bad=$(sed -nE 's#^[[:space:]]*image:[[:space:]]*(.*)$#\1#p' "$1" | while IFS= read -r _v; do
    case $_v in
      "$IMAGE_REPO":*) printf '%s\n' "${_v#"$IMAGE_REPO":}" | grep -Eq "$VERSION_RE" || echo "image $_v" ;;
      *) echo "image $_v" ;;
    esac
  done)
  [ -z "$_bad" ] || { CHECK_MESSAGE="not allowed: $(printf '%s' "$_bad" | head -1)"; return 1; }
  _bad=$(sed -nE 's#^[[:space:]]*POLL_INTERVAL_MS:[[:space:]]*(.*)$#\1#p' "$1" | while IFS= read -r _v; do
    case $_v in ''|*[!0-9]*) echo "POLL_INTERVAL_MS $_v"; continue ;; esac
    if [ "${#_v}" -gt 5 ] || [ "$_v" -lt 1000 ] || [ "$_v" -gt 60000 ]; then echo "POLL_INTERVAL_MS $_v"; fi
  done)
  [ -z "$_bad" ] || { CHECK_MESSAGE="not allowed: $(printf '%s' "$_bad" | head -1)"; return 1; }
  return 0
}

compose_matches_reference() {
  CHECK_MESSAGE=''
  if [ ! -f "$2" ] || [ -L "$2" ]; then CHECK_MESSAGE='no reference copy: run the accept-compose task first'; return 1; fi
  if [ ! -f "$1" ] || [ -L "$1" ]; then CHECK_MESSAGE='compose.yaml is missing or not a regular file'; return 1; fi
  check_allowed_values "$1" || return 1
  _a=$(mktemp) || return 1
  _b=$(mktemp) || { rm -f "$_a"; return 1; }
  normalise_compose "$1" > "$_a"
  normalise_compose "$2" > "$_b"
  _n=$(awk 'NR==FNR { a[FNR] = $0; n = FNR; next }
            { m = FNR; if (!(FNR in a) || a[FNR] != $0) { print FNR; found = 1; exit } }
            END { if (!found && m != n) print (m < n ? m + 1 : n + 1) }' "$_b" "$_a")
  rm -f "$_a" "$_b"
  [ -n "$_n" ] || return 0
  CHECK_MESSAGE="compose.yaml differs from the reference at line $_n"
  return 1
}

compose() { docker compose -p "$COMPOSE_PROJECT" -f "$COMPOSE_FILE" "$@"; }

container_facts() {
  STATE=$(docker inspect -f '{{.State.Status}}' "$CONTAINER" 2>/dev/null || echo absent)
  HEALTH=$(docker inspect -f '{{if .State.Health}}{{.State.Health.Status}}{{else}}none{{end}}' "$CONTAINER" 2>/dev/null || echo none)
  IMAGE=$(docker inspect -f '{{.Config.Image}}' "$CONTAINER" 2>/dev/null || echo '')
  POLL=$(docker inspect -f '{{range .Config.Env}}{{println .}}{{end}}' "$CONTAINER" 2>/dev/null | sed -n 's/^POLL_INTERVAL_MS=//p')
}

wait_for_health() {
  _waited=0
  while [ "$_waited" -lt "$HEALTH_WAIT_S" ]; do
    container_facts
    case "$STATE/$HEALTH" in
      running/healthy|running/none) return 0 ;;
      running/unhealthy|exited/*|dead/*|absent/*) return 1 ;;
    esac
    sleep 5; _waited=$((_waited + 5))
  done
  return 1
}

set_image_in_place() {
  _tmp=$(mktemp) || return 1
  sed -E "s#^([[:space:]]*image:[[:space:]]*).*\$#\\1$IMAGE_REPO:$1#" "$COMPOSE_FILE" > "$_tmp"
  if ! compose_matches_reference "$_tmp" "$REF"; then rm -f "$_tmp"; return 1; fi
  cat "$_tmp" > "$COMPOSE_FILE" && rm -f "$_tmp"
}

accept_reference() { cp "$COMPOSE_FILE" "$REF.tmp" && chmod 600 "$REF.tmp" && mv -f "$REF.tmp" "$REF"; }

run_request() {
  EXIT=0; MESSAGE=''; LOGS=''
  case $REQ_VERB in
    status) MESSAGE='read only' ;;
    logs)   LOGS=$(docker logs --tail 200 "$CONTAINER" 2>&1); MESSAGE='last 200 lines' ;;
    stop)   compose stop >/dev/null 2>&1 || { EXIT=1; MESSAGE='docker compose stop failed'; } ;;
    start|recreate|deploy)
      if [ "$REQ_VERB" = deploy ]; then
        if ! docker pull "$IMAGE_REPO:$REQ_VERSION" >/dev/null 2>&1; then
          EXIT=1; MESSAGE="could not pull $IMAGE_REPO:$REQ_VERSION"
        elif ! set_image_in_place "$REQ_VERSION"; then
          EXIT=1; MESSAGE=${CHECK_MESSAGE:-'could not write compose.yaml'}
        fi
      elif ! compose_matches_reference "$COMPOSE_FILE" "$REF"; then
        EXIT=1; MESSAGE=$CHECK_MESSAGE
      fi
      if [ "$EXIT" -eq 0 ]; then
        if [ "$REQ_VERB" = recreate ]; then _flags='--force-recreate'; else _flags=''; fi
        if ! compose up -d $_flags >/dev/null 2>&1; then
          EXIT=1; MESSAGE='docker compose up failed'
        elif wait_for_health; then
          accept_reference || true; MESSAGE='healthy'
        else
          EXIT=1; MESSAGE="not healthy after ${HEALTH_WAIT_S}s"
        fi
      fi ;;
  esac
  container_facts
}

safe_target() { [ ! -L "$1" ] && { [ ! -e "$1" ] || [ -f "$1" ]; }; }

write_result() {
  _out="$DROP/result${REQ_ID:+.$REQ_ID}"; _tmp="$DROP/.result.tmp"
  rm -f "$_tmp"
  ( set -C; {
      printf 'id=%s\nverb=%s\nexit=%s\nstate=%s\nhealth=%s\nimage=%s\npoll_ms=%s\nat=%s\nmessage=%s\n' \
        "$REQ_ID" "$REQ_VERB" "$EXIT" "$STATE" "$HEALTH" "$IMAGE" "$POLL" "$(date -u +%Y-%m-%dT%H:%M:%SZ)" "$MESSAGE"
      [ -z "$LOGS" ] || printf -- '--- logs\n%s\n' "$LOGS"
    } > "$_tmp" ) || return 1
  if [ -L "$_out" ]; then rm -f "$_out"; fi
  mv -f "$_tmp" "$_out"
  if safe_target "$DROP/history.log"; then
    printf '%s %s %s exit=%s %s\n' "$(date -u +%Y-%m-%dT%H:%M:%SZ)" "${REQ_ID:--}" "${REQ_VERB:-refused}" "$EXIT" "$MESSAGE" >> "$DROP/history.log"
  fi
}

main() {
  [ -d "$DROP" ] && [ ! -L "$DROP" ] || exit 0
  [ -e "$DROP/request" ] || [ -L "$DROP/request" ] || exit 0
  [ -d "$REF_DIR" ] && [ ! -L "$REF_DIR" ] || exit 0
  if [ -d "$LOCK" ] && [ -n "$(find "$LOCK" -maxdepth 0 -mmin +30 2>/dev/null)" ]; then rmdir "$LOCK" 2>/dev/null; fi
  mkdir "$LOCK" 2>/dev/null || exit 0
  trap 'rmdir "$LOCK" 2>/dev/null' EXIT

  rm -f "$DROP/processing"
  mv -f "$DROP/request" "$DROP/processing" || exit 0
  REQ_ID=''; REQ_VERB=''; EXIT=2; MESSAGE='refused: usage: <id> status|logs|stop|start|recreate|deploy <version>'
  LOGS=''; STATE=''; HEALTH=''; IMAGE=''; POLL=''
  if [ -f "$DROP/processing" ] && [ ! -L "$DROP/processing" ] \
     && [ "$(wc -c < "$DROP/processing")" -le $((MAX_REQUEST_BYTES + 2)) ]; then
    _line=$(head -n 1 "$DROP/processing" | tr -d '\r')
    if parse_request "$_line"; then run_request; fi
  fi
  [ -n "$STATE" ] || container_facts
  rm -f "$DROP/processing"
  find "$DROP" -maxdepth 1 -type f -name 'result.*' -mmin +1440 -exec rm -f {} \; 2>/dev/null
  write_result
}

[ "${DEPLOY_TASK_LIB:-0}" = 1 ] || main
