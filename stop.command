#!/bin/sh
# L1: double-click to stop amongPolypotes (Mac). The badges, missions and saved game stay in the data folder.
cd "$(dirname "$0")" || exit 1
echo "Stopping amongPolypotes..."
docker compose down
echo
echo "Stopped. Double-click start.command to play again."
