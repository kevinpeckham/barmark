#!/usr/bin/env bash
# CI only: write the Ubuntu package source again on a hosted runner that came
# up with an empty one, then update apt. Run as root before a job's first
# `apt-get install` or `playwright install --with-deps`:
#
#   sudo bash "$GITHUB_WORKSPACE/scripts/ci-apt-sources.sh"
#
# Some GitHub-hosted runners on AWS with image ubuntu-26.04 20261207.23.1
# start with a zero-byte /etc/apt/sources.list.d/ubuntu.sources
# (actions/runner-images#15501). apt then knows only Microsoft's repository,
# `apt-get update` succeeds all the same, and every Ubuntu package is
# "Unable to locate". A second try on the same machine cannot help; this can.
# On a healthy runner it does nothing and prints one line. Remove it, its
# steps and its test when the issue is closed and the warning below has
# stopped appearing in runs (FINDINGS.md, 2026-12-11).
#
# The three variables are for the test (packages/engraver/tests/
# ci-apt-sources.test.ts); `sudo` does not pass them on, so CI runs the
# defaults.
set -euo pipefail

SOURCES=${APT_UBUNTU_SOURCES:-/etc/apt/sources.list.d/ubuntu.sources}
MIRRORS=${APT_MIRRORS:-/etc/apt/apt-mirrors.txt}
OS_RELEASE=${OS_RELEASE:-/etc/os-release}
UPDATE=${APT_UPDATE:-apt-get update -q}

# Only the defect itself: a file that is there and empty. No file is another
# image or another layout, and none of this script's business.
if [ ! -e "$SOURCES" ] || [ -s "$SOURCES" ]; then
	echo "apt sources: $SOURCES is as the image made it"
	exit 0
fi

# shellcheck source=/dev/null
codename=$(. "$OS_RELEASE" && echo "$VERSION_CODENAME")
# The image reads its mirror from a list the cloud's own setup writes, which
# the failing machines do have; without one, Ubuntu's own archive.
if [ -s "$MIRRORS" ]; then
	uris="mirror+file:$MIRRORS"
else
	uris="http://archive.ubuntu.com/ubuntu/"
fi
echo "::warning::$SOURCES was empty on this runner (actions/runner-images#15501); wrote it again for $codename from $uris"
printf '%s\n' \
	'Types: deb' \
	"URIs: $uris" \
	"Suites: $codename $codename-updates $codename-backports $codename-security" \
	'Components: main universe restricted multiverse' \
	'Signed-By: /usr/share/keyrings/ubuntu-archive-keyring.gpg' \
	> "$SOURCES"
$UPDATE
