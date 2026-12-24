%global debug_package %{nil}
%global __os_install_post %{nil}
%define _binary_payload w9.gzdio
%define _source_payload w9.gzdio
Name:           coa-simulator
Version:        0.0.1
Release:        1
Summary:        Simulator for the CS-463 Computer Organization and Architecture labs (by Iqbal Uddin Khan)
License:        Educational Use License (see LICENSE)
Packager:       Iqbal Uddin Khan
URL:            https://localhost/
BuildArch:      x86_64
Requires:       xdg-utils
AutoReqProv:    no

%description
COA Simulator turns the CS-463 lab manual into software: a simulated Kubuntu terminal, a C interpreter,
an x86-64 CPU with real machine-code encoding, Y86-64 SEQ and PIPE processors, RISC-V and MIPS cores,
a Verilog interpreter, cache and pipeline models, and step-by-step views of the CPU, registers, stack
and RAM. A single self-contained program with a local web interface.

%install
rm -rf %{buildroot}
install -D -m 0755 %{_sourcedir}/coa-simulator %{buildroot}%{_bindir}/coa-simulator
install -D -m 0644 %{_sourcedir}/coa-simulator.desktop %{buildroot}%{_datadir}/applications/coa-simulator.desktop
install -D -m 0644 %{_sourcedir}/coa-simulator.svg %{buildroot}%{_datadir}/icons/hicolor/scalable/apps/coa-simulator.svg
install -D -m 0644 %{_sourcedir}/coa-simulator.png %{buildroot}%{_datadir}/icons/hicolor/256x256/apps/coa-simulator.png
install -D -m 0644 %{_sourcedir}/README.txt %{buildroot}%{_docdir}/%{name}/README.txt
install -D -m 0644 %{_sourcedir}/COPYING.txt %{buildroot}%{_datadir}/licenses/%{name}/LICENSE

%post
gtk-update-icon-cache -q -t -f %{_datadir}/icons/hicolor >/dev/null 2>&1 || :
update-desktop-database -q %{_datadir}/applications >/dev/null 2>&1 || :

%postun
gtk-update-icon-cache -q -t -f %{_datadir}/icons/hicolor >/dev/null 2>&1 || :
update-desktop-database -q %{_datadir}/applications >/dev/null 2>&1 || :

%files
%{_bindir}/coa-simulator
%{_datadir}/applications/coa-simulator.desktop
%{_datadir}/icons/hicolor/scalable/apps/coa-simulator.svg
%{_datadir}/icons/hicolor/256x256/apps/coa-simulator.png
%doc %{_docdir}/%{name}/README.txt
%license %{_datadir}/licenses/%{name}/LICENSE

%changelog
* Wed Dec 16 2026 Iqbal Uddin Khan - 0.0.1-1
- Initial release: 16 labs, simulated terminal and tools, visual CPU/memory/cache/pipeline stations
