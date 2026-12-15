#!/bin/sh
# L1: double-click to start amongPolypotes in Docker and open the setup page (Mac).
# Needs Docker Desktop (https://www.docker.com/products/docker-desktop/). Nothing to type.
cd "$(dirname "$0")" || exit 1
echo "=== amongPolypotes ==="
echo

if ! command -v docker >/dev/null 2>&1; then
  echo "Docker Desktop is not installed."
  echo "Install it from https://www.docker.com/products/docker-desktop/ then double-click start.command again."
  read -r -p "Press Enter to close." _
  exit 1
fi

if ! docker info >/dev/null 2>&1; then
  echo "Starting Docker Desktop..."
  open -a Docker 2>/dev/null
  tries=0
  until docker info >/dev/null 2>&1; do
    tries=$((tries + 1))
    if [ "$tries" -ge 60 ]; then
      echo
      echo "Docker Desktop did not start. Open Docker Desktop yourself, wait until it says it is running,"
      echo "then double-click start.command again."
      read -r -p "Press Enter to close." _
      exit 1
    fi
    sleep 3
  done
fi

echo "Building and starting the game (the first time takes a few minutes)..."
if ! docker compose up -d --build; then
  echo
  echo "The game could not start. Read the messages above, or ask for help."
  read -r -p "Press Enter to close." _
  exit 1
fi

echo "Waiting for the game..."
tries=0
until curl -s -o /dev/null http://localhost:3000/ || [ "$tries" -ge 60 ]; do
  tries=$((tries + 1))
  sleep 1
done

open http://localhost:3000/setup
echo
echo "The game is running: http://localhost:3000/setup"
echo "It keeps running in Docker after you close this window. To stop it, double-click stop.command."
