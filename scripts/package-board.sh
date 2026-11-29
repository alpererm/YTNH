#!/bin/sh
# Builds the stand-alone Board app: dist/Board/ (open Board.html in a browser) and dist/Board.zip.
# The tutorial is part of the app (board-tutorial.js); it opens the first time and from ≡ → Open the tutorial.
set -eu
root=$(cd "$(dirname "$0")/.." && pwd)
src="$root/board"
out="$root/dist/Board"

node "$root/tests/board-model.cjs" >/dev/null

rm -rf "$out" "$root/dist/Board.zip"
mkdir -p "$out"
cp "$src/index.html" "$out/Board.html"
for f in board-model.js board-query.js board-layout.js board-router.js board-router-worker.js board-io.js \
         board-export.js board-storage.js board-tutorial.js board-ui.js board.css; do
  cp "$src/$f" "$out/$f"
done

cat > "$out/README.txt" <<'TXT'
Board
=====

Open Board.html in Chrome, Edge, Safari or Firefox. Nothing needs to be installed.

The first time, the tutorial opens: a practice board whose cards are short lessons.
Select a card to read its steps in the side panel, try them, then drag the card to Done.
Open it again at any time with ≡ (top left) → Open the tutorial.

Your boards are kept in this browser, for this copy of the app. ≡ → Boards lists
them and can restore earlier versions. To keep a board elsewhere, or to move it to
another computer or browser, save it as a file with ≡ → Save (⌘S / Ctrl+S) and open
it again with ≡ → Open… (⌘O / Ctrl+O).

Keep all the files in this folder together.
TXT

(cd "$root/dist" && zip -qr Board.zip Board)
echo "Built $out and $root/dist/Board.zip"
