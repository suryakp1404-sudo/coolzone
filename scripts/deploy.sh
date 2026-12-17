#!/bin/sh
set -eu

# cPanel's Git executable may not be on cron's default PATH.
PATH="/usr/local/cpanel/3rdparty/bin:/usr/local/bin:/usr/bin:/bin:${PATH:-}"
export PATH
export GIT_TERMINAL_PROMPT=0

main() {
  mode=${1:-local}
  case "$mode" in
    local|--pull) ;;
    *) echo "Usage: deploy.sh [--pull]" >&2; exit 1 ;;
  esac

  repo=$(CDPATH= cd -- "$(dirname -- "$0")/.." && pwd -P)
  cd "$repo"
  destination=${DEPLOYPATH:-/home/bbbgv5z3ysnm/public_html}
  if [ ! -d "$destination" ]; then
    echo "Deployment directory does not exist: $destination" >&2
    exit 1
  fi
  destination=$(CDPATH= cd -- "$destination" && pwd -P)
  if [ "$destination" = "$repo" ]; then
    echo "The deployment directory must be separate from the repository." >&2
    exit 1
  fi

  git_dir=$(git rev-parse --absolute-git-dir)
  marker="$git_dir/coolzone-last-deployed"
  # Both cron and manual cPanel deployments use the same lock.
  command -v flock >/dev/null 2>&1 || {
    echo "The server needs flock to prevent overlapping deployments." >&2
    exit 1
  }
  exec 9>"$git_dir/coolzone-deploy.lock"
  flock -n 9 || exit 0

  if [ "$(git branch --show-current)" != main ]; then
    echo "Deployment requires the main branch to be checked out." >&2
    exit 1
  fi
  if [ -n "$(git status --porcelain)" ]; then
    echo "Repository has uncommitted changes; deployment stopped." >&2
    exit 1
  fi

  if [ "$mode" = --pull ]; then
    # Refuse divergent history and never overwrite local edits or commits.
    git -c http.lowSpeedLimit=1000 -c http.lowSpeedTime=30 fetch --quiet origin main
    git merge --ff-only --quiet FETCH_HEAD
    if [ "$(git rev-parse HEAD)" != "$(git rev-parse FETCH_HEAD)" ]; then
      echo "The server branch differs from GitHub main; deployment stopped." >&2
      exit 1
    fi
  fi

  commit=$(git rev-parse HEAD)
  # An older script can pull this commit before it knows about new files.
  # Publish service pages before the navigation and sitemap that link to them.
  # Keep destination paths at most one directory deep for the checks below.
  set -- vrf-systems/index.html chillers-hyderabad/index.html \
    cassette-ac-hyderabad/index.html hvac-contractors-hyderabad/index.html \
    ac-amc-hyderabad/index.html cleanrooms-hyderabad/index.html \
    legacy/chilled-water-systems/index.html legacy/contact-us/index.html \
    legacy/customer-support/index.html legacy/ventilation-systems/index.html \
    legacy/hvac-design/index.html legacy/company-profile/index.html legacy/czas-profile/index.html \
    legacy/clean-rooms/index.html legacy/whom-we-serve/index.html \
    legacy/quality-policy/index.html legacy/bluestar-process-chillers.html \
    brochure.html gallery.html index.html sitemap.xml robots.txt
  complete=yes
  for file do
    if [ ! -f "$file" ] || [ -L "$file" ]; then
      echo "Expected a regular source file: $file" >&2
      exit 1
    fi
    target="$destination/${file#legacy/}"
    directory=${target%/*}
    if [ -L "$directory" ] || { [ -e "$directory" ] && [ ! -d "$directory" ]; }; then
      echo "Unsafe deployment directory: $directory" >&2
      exit 1
    fi
    [ -f "$target" ] || complete=no
  done
  test -d assets
  if [ "$mode" = --pull ] && [ "$complete" = yes ] && [ -f "$marker" ] && [ "$(cat "$marker")" = "$commit" ]; then
    exit 0
  fi

  # Publish assets first and replace the entry page only after they are copied.
  # Other hosting files (including .htaccess) are left in place.
  cp -R assets "$destination/"
  for file do
    target="$destination/${file#legacy/}"
    directory=${target%/*}
    [ -d "$directory" ] || mkdir "$directory"
    temporary_page=$(mktemp "$directory/.coolzone-page.XXXXXX")
    trap 'rm -f -- "$temporary_page"' EXIT HUP INT TERM
    cp "$file" "$temporary_page"
    chmod 644 "$temporary_page"
    mv -fT "$temporary_page" "$target"
    trap - EXIT HUP INT TERM
  done

  # A failed deployment never advances this marker and will be retried.
  printf '%s\n' "$commit" > "$marker"
  printf 'Deployed %s to %s\n' "$commit" "$destination"
}

# Read the function before pulling: the pull may update this script itself.
main "$@"
