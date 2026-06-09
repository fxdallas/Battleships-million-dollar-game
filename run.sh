#!/bin/bash
PORT=${1:-8080}
echo "Starting Battleships on http://localhost:$PORT"
echo "Open that URL in your browser to play."
echo "Press Ctrl+C to stop."
python3 -m http.server "$PORT"
