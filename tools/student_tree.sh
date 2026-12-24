#!/usr/bin/env bash
# Makes a copy of this repository WITHOUT the model solutions (instructor material), so that it can be published
# in a PUBLIC GitHub repository that students can read. Usage: tools/student_tree.sh [output-folder]
# The instructor edition (-tags instructor) is then not buildable from the copy - keep the full tree in a PRIVATE repo.
set -euo pipefail
cd "$(dirname "$0")/.."
OUT="${1:-../coa-simulator-public}"
rm -rf "$OUT"; mkdir -p "$OUT"
tar --exclude=./build --exclude=./dist --exclude=./dist-instructor --exclude=./.git --exclude=./node_modules \
    --exclude=./tools/gen_solutions.py --exclude=./web-tests/solutions.fixture.js --exclude=./web-tests/checks.test.js \
    --exclude=./docs/INSTRUCTOR.md -cf - . | tar -xf - -C "$OUT"
printf '// student tree: the model solutions are not part of this repository\nwindow.COA_SOLUTIONS={};\n' > "$OUT/internal/web/instructor/solutions.js"
echo "student-safe tree written to $OUT ($(grep -rl --exclude=student_tree.sh 'INSTRUCTOR COPY' "$OUT" 2>/dev/null | wc -l) files contain instructor material)"
