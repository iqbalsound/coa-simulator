#!/usr/bin/env bash
# Builds the COA Simulator and its installers: DEB, RPM (x86_64) and Windows (NSIS).
# Needs: go >= 1.22, dpkg-deb, fakeroot, rpmbuild, makensis (nsis), python3 + Pillow.
#   Ubuntu/Debian: sudo apt install golang-go dpkg-dev fakeroot rpm nsis python3-pil
set -euo pipefail
cd "$(dirname "$0")"
V="${1:-$(cat VERSION)}"; P=packaging; B=build
PV="${V//-/\~}"   # pre-release tags: 0.1.0-rc1 -> 0.1.0~rc1 (valid for deb and rpm)
case "$V" in [0-9]*.[0-9]*.[0-9]*) ;; *) echo "version must look like 1.2.3 (got $V)"; exit 1;; esac
export CGO_ENABLED=0 GOFLAGS=-mod=mod
rm -rf "$B" dist; mkdir -p "$B/linux" "$B/win" dist
cp LICENSE internal/app/license.txt; cp LICENSE "$P/COPYING.txt"   # LICENSE is canonical
[ -f tools/gen_solutions.py ] && python3 tools/gen_solutions.py >/dev/null
go vet ./... && go test ./...
node --test web-tests/*.test.js
LD="-s -w -X main.Version=$V"
GOOS=linux   GOARCH=amd64 go build -trimpath -ldflags "$LD"            -o "$B/linux/coa-simulator"     ./cmd/coa-simulator
GOOS=windows GOARCH=amd64 go build -trimpath -ldflags "$LD -H windowsgui" -o "$B/win/coa-simulator.exe" ./cmd/coa-simulator
python3 "$P/make_icons.py" "$B"
# ---- Instructor edition (model solutions compiled in; NOT for students): only with INSTRUCTOR=1, written to dist-instructor/
if [ "${INSTRUCTOR:-0}" = "1" ]; then
  rm -rf dist-instructor; mkdir -p dist-instructor/tmp
  GOOS=linux   GOARCH=amd64 go build -tags instructor -trimpath -ldflags "$LD" -o "dist-instructor/tmp/coa-simulator-instructor" ./cmd/coa-simulator
  GOOS=windows GOARCH=amd64 go build -tags instructor -trimpath -ldflags "$LD -H windowsgui" -o "dist-instructor/tmp/coa-simulator-instructor.exe" ./cmd/coa-simulator
  (cd dist-instructor/tmp && tar czf "../coa-simulator-instructor_${V}_linux_amd64.tar.gz" coa-simulator-instructor && if command -v zip >/dev/null; then zip -q "../coa-simulator-instructor_${V}_windows_amd64.zip" coa-simulator-instructor.exe; else tar czf "../coa-simulator-instructor_${V}_windows_amd64.tar.gz" coa-simulator-instructor.exe; fi); rm -rf dist-instructor/tmp
fi
# ---- DEB
D="$B/deb/coa-simulator_${PV}_amd64"; mkdir -p "$D/DEBIAN" "$D/usr/bin" "$D/usr/share/applications" \
  "$D/usr/share/icons/hicolor/scalable/apps" "$D/usr/share/icons/hicolor/256x256/apps" "$D/usr/share/doc/coa-simulator"
install -m 0755 "$B/linux/coa-simulator" "$D/usr/bin/"
install -m 0644 "$P/coa-simulator.desktop" "$D/usr/share/applications/"
install -m 0644 internal/web/static/icon.svg "$D/usr/share/icons/hicolor/scalable/apps/coa-simulator.svg"
install -m 0644 "$B/coa-simulator.png" "$D/usr/share/icons/hicolor/256x256/apps/"
install -m 0644 "$P/README.txt" "$D/usr/share/doc/coa-simulator/README"
{ printf 'Format: https://www.debian.org/doc/packaging-manuals/copyright-format/1.0/\nUpstream-Name: coa-simulator\nUpstream-Contact: Iqbal Uddin Khan\n\nFiles: *\nCopyright: 2026 Iqbal Uddin Khan\nLicense: Educational-Use-License-v1\n'; sed -e 's/^$/ ./' -e 's/^/ /' LICENSE; } > "$D/usr/share/doc/coa-simulator/copyright"
chmod 0644 "$D/usr/share/doc/coa-simulator/copyright"
cat > "$D/DEBIAN/control" <<EOT
Package: coa-simulator
Version: $PV
Section: education
Priority: optional
Architecture: amd64
Installed-Size: $(du -sk "$D/usr" | cut -f1)
Recommends: xdg-utils, chromium | chromium-browser | google-chrome-stable | microsoft-edge-stable | firefox
Maintainer: Iqbal Uddin Khan <noreply@localhost>
Description: Simulator for the CS-463 Computer Organization and Architecture labs
 Sixteen virtual labs with a simulated Kubuntu terminal, a C interpreter, an
 x86-64 CPU with real machine-code encoding, Y86-64 SEQ and PIPE processors,
 RISC-V and MIPS cores, a Verilog interpreter, cache and pipeline models and
 step-by-step visualisation of the CPU, registers, stack and RAM.
 Self-contained program with a local web interface (127.0.0.1 only).
EOT
for s in postinst postrm; do cat > "$D/DEBIAN/$s" <<'EOT'
#!/bin/sh
set -e
command -v gtk-update-icon-cache >/dev/null 2>&1 && gtk-update-icon-cache -q -t -f /usr/share/icons/hicolor || true
command -v update-desktop-database >/dev/null 2>&1 && update-desktop-database -q /usr/share/applications || true
exit 0
EOT
chmod 0755 "$D/DEBIAN/$s"; done
fakeroot dpkg-deb --root-owner-group -Zxz --build "$D" "dist/coa-simulator_${PV}_amd64.deb"
# ---- RPM
R="$PWD/$B/rpm"; mkdir -p "$R"/{SOURCES,SPECS,BUILD,RPMS,SRPMS}
cp "$B/linux/coa-simulator" "$P/coa-simulator.desktop" "$B/coa-simulator.png" "$P/README.txt" "$P/COPYING.txt" "$R/SOURCES/"
cp internal/web/static/icon.svg "$R/SOURCES/coa-simulator.svg"
sed "s/^Version:.*/Version:        $PV/" "$P/coa-simulator.spec" > "$R/SPECS/coa-simulator.spec"
rpmbuild -bb --quiet --define "_topdir $R" --target x86_64 "$R/SPECS/coa-simulator.spec"
cp "$R"/RPMS/x86_64/*.rpm dist/
# ---- Windows installer
W="$B/winpkg"; mkdir -p "$W"
cp "$B/win/coa-simulator.exe" "$B/win/coa-simulator.ico" "$P/installer.nsi" "$P/README.txt" "$P/COPYING.txt" "$W/"
NUMV="${V%%-*}.0"
sed -i -e "s/!define VER \".*\"/!define VER \"$V\"/" -e "s/VIProductVersion \".*\"/VIProductVersion \"$NUMV\"/" "$W/installer.nsi"
(cd "$W" && makensis -V2 installer.nsi)
cp "$W/COA-Simulator-${V}-setup.exe" "$P/README.txt" dist/
(cd dist && sha256sum -- * | grep -v README > SHA256SUMS)
echo; ls -la dist
