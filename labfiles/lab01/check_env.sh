#!/usr/bin/env bash
# check_env.sh - print the version of every tool used in this course
check() {
    local name="$1"; shift
    if command -v "$1" >/dev/null 2>&1; then
        printf '%-8s %s\n' "$name" "$("$@" 2>&1 | head -n 1)"
    else
        printf '%-8s MISSING\n' "$name"
    fi
}
check gcc     gcc --version
check gdb     gdb --version
check objdump objdump --version
check python  python3 --version
check git     git --version
