#!/bin/zsh
# run.sh <work dir> <job> <sheet> — one Codex image_gen edit, skipped when gen/<job>.png exists.
# band-<hair>-* jobs edit that hair sheet, band-bald-* and every other job edit gen/base-<sheet>.png.
W=${1:A}; cd $W
[ -f gen/$2.png ] && { echo "skip $2"; exit 0; }
if [[ $2 == band-bald-* ]]; then IN=gen/base-$3.png                 # bald has no hair layer
elif [[ $2 == band-* ]]; then IN=gen/hair-${${2#band-}%-*}-$3.png   # band-afro-S edits gen/hair-afro-S.png
else IN=gen/base-$3.png; fi
# The prompt goes on stdin: a positional prompt after --image is read as another image path.
# Codex sometimes hangs on a network timeout; 12 minutes is several times a normal run (1–2 minutes).
timeout 720 codex exec --skip-git-repo-check -s workspace-write -C $W --image $IN -- - < gen/$2.prompt > gen/$2.log 2>&1
[ -f gen/$2.png ] && echo "done $2" || echo "FAIL $2"
