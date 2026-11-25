#!/usr/bin/env bash
# Needs the app running. Sign-ups are limited, so allow 15 minutes between several runs.
cd "$(dirname "$0")"
trap ./cleanup.sh EXIT
python3 -I security.py
