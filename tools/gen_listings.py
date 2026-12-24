#!/usr/bin/env python3
"""Runs the REAL gcc / objdump on the lab sources and stores the listings that the simulator
shows (assembly, disassembly, preprocessor output). Re-run it on your own Kubuntu 26.04 / GCC 15
machine to refresh the listings:   python3 tools/gen_listings.py   (then tools/bundle.py)"""
import os, subprocess, json, tempfile, shutil, re, sys
HERE = os.path.dirname(os.path.abspath(__file__)); LF = os.path.join(HERE, "..", "labfiles")
OUT = os.path.join(HERE, "..", "labfiles", "_listings.json")
NOCF = ["-fcf-protection=none", "-fno-asynchronous-unwind-tables"]
def sh(cmd, cwd, ok=True):
    r = subprocess.run(cmd, cwd=cwd, capture_output=True, text=True)
    if r.returncode and ok: print("FAILED", cmd, r.stderr[:500]); 
    return r
# key: (labdir, source, [opt flags], [extra link sources], full program?)
J = {
 "hello_O0":      ("lab01","hello.c",["-O0"],[],"std"),
 "mult_Og":       ("lab05","mult.c",["-Og"]+NOCF,[],"nocf"),
 "exchange_Og":   ("lab05","exchange.c",["-Og"]+NOCF,[],"nocf"),
 "scale_O2":      ("lab06","scale.c",["-O2"]+NOCF,[],"nocf"),
 "absdiff_Og":    ("lab06","absdiff.c",["-Og"]+NOCF,[],"nocf"),
 "absdiff_O1":    ("lab06","absdiff.c",["-O1"]+NOCF,[],"nocf"),
 "loops_Og":      ("lab06","loops.c",["-Og"]+NOCF,[],"nocf"),
 "mul14_O2":      ("lab03","mul14.c",["-O2"]+NOCF,[],"nocf"),
 "multstore_Og":  ("lab07","multstore.c",["-Og"]+NOCF,[],"nocf"),
 "arr_Og":        ("lab07","arr.c",["-Og"]+NOCF,[],"nocf"),
 "fp_O1":         ("lab10","fp.c",["-O1"]+NOCF,[],"nocf"),
 "dot_O3":        ("lab10","dot.c",["-O3"]+NOCF,[],"nocf"),
 "dot_O3_fast":   ("lab10","dot.c",["-O3","-march=x86-64-v3","-ffast-math"]+NOCF,[],"nocf"),
 "fact_Og_g":     ("lab07","fact.c",["-Og","-g","-fcf-protection=none"],[],"prog"),
 "buggy_O0_g":    ("lab08","buggy.c",["-O0","-g","-fcf-protection=none"],[],"prog"),
 "vuln_O0_g":     ("lab09","vuln.c",["-O0","-g","-fno-stack-protector","-no-pie","-fcf-protection=none"],[],"prog"),
 "vuln_hard":     ("lab09","vuln.c",["-O2","-g","-fstack-protector-strong","-D_FORTIFY_SOURCE=2","-fPIE","-fcf-protection=none"],[],"prog"),
 "maxbug_O0_g":   ("lab08","maxbug.c",["-O0","-g","-fcf-protection=none"],[],"prog"),
 "main5_O0_g":    ("lab05","main.c",["-O0","-g","-fcf-protection=none"],[],"prog"),
 "greet_safe_hard":("lab09","greet_safe.c",["-O2"],[],"skip"),
 "matmul_O0":     ("lab16","matmul.c",["-O0"],[],"nocf"),
 "matmul_O2":     ("lab16","matmul.c",["-O2"],[],"nocf"),
 "matmul_O3":     ("lab16","matmul.c",["-O3"],[],"nocf"),
 "matmul_O3_native":("lab16","matmul.c",["-O3","-march=x86-64-v3"],[],"nocf"),
}
def dwarf_vars(obj, cwd):
    """Variable names and frame-base offsets from DWARF (gcc -O0: DW_OP_fbreg is relative to rbp+16)."""
    txt = sh(["objdump", "--dwarf=info", obj], cwd).stdout
    out, cur, cur_name, ent = {}, None, None, None
    for ln in txt.splitlines():
        m = re.search(r"<(\d+)><[0-9a-f]+>: Abbrev Number: \d+ \((DW_TAG_\w+)\)", ln)
        if m:
            ent = {"tag": m.group(2), "depth": int(m.group(1))}
            if ent["tag"] == "DW_TAG_subprogram": cur = None
            continue
        if ent is None: continue
        m = re.search(r"DW_AT_name\s*:\s*(?:\(indirect string, offset: 0x[0-9a-f]+\):\s*)?(\S+)", ln)
        if m: ent["name"] = m.group(1)
        m = re.search(r"DW_AT_location\s*:.*fbreg:\s*(-?\d+)", ln)
        if m: ent["fbreg"] = int(m.group(1))
        m = re.search(r"DW_AT_byte_size\s*:\s*(\d+)", ln)
        if m: ent["size"] = int(m.group(1))
        m = re.search(r"DW_AT_type\s*:\s*<0x([0-9a-f]+)>", ln)
        if m: ent["type"] = m.group(1)
        if ent["tag"] == "DW_TAG_subprogram" and "name" in ent and cur is None: cur = ent["name"]; out.setdefault(cur, [])
        if ent["tag"] in ("DW_TAG_variable", "DW_TAG_formal_parameter") and "name" in ent and "fbreg" in ent and cur:
            if not any(v["name"] == ent["name"] for v in out[cur]): out[cur].append({"name": ent["name"], "fbreg": ent["fbreg"], "param": ent["tag"].endswith("parameter")})
    return out
res = {"gccVersion": sh(["gcc","--version"],".").stdout.splitlines()[0], "items": {}}
tmp = tempfile.mkdtemp()
for key,(lab,src,flags,extra,kind) in J.items():
    if kind == "skip": continue
    d = os.path.join(tmp,key); os.makedirs(d); shutil.copy(os.path.join(LF,lab,src), d)
    for e in extra: shutil.copy(os.path.join(LF,lab,e), d)
    base = src[:-2]; it = {}
    r = sh(["gcc","-S"]+flags+[src,"-o",base+".s"], d)
    if os.path.exists(os.path.join(d,base+".s")): it["asm"] = open(os.path.join(d,base+".s")).read()
    r = sh(["gcc","-c"]+[f for f in flags if f not in ("-no-pie","-fPIE")]+[src,"-o",base+".o"], d)
    if os.path.exists(os.path.join(d,base+".o")):
        it["objdump"] = sh(["objdump","-d","--no-show-raw-insn" if False else "-d",base+".o"], d).stdout
        it["objsize"] = os.path.getsize(os.path.join(d,base+".o"))
    if kind in ("prog",) or key=="hello_O0":
        r = sh(["gcc"]+flags+[src,"-o",base+"_exe"], d)
        p = os.path.join(d,base+"_exe")
        if os.path.exists(p):
            it["exesize"] = os.path.getsize(p)
            it["readelf_h"] = sh(["readelf","-h",p], d).stdout
            it["readelf_l"] = sh(["readelf","-lW",p], d).stdout
            it["objdump_exe_main"] = sh(["objdump","-d",p], d).stdout
    if "-g" in flags and "-O0" in flags:
        it["vars"] = dwarf_vars(os.path.join(d, base + ".o"), d)
    res["items"][key] = it
# preprocessed output of each header, for gcc -E
hd = os.path.join(tmp,"hdr"); os.makedirs(hd); H = {}
for h in ["stdio.h","stdlib.h","string.h","stdint.h","limits.h","time.h","math.h","assert.h","float.h","stddef.h"]:
    open(os.path.join(hd,"t.c"),"w").write("#include <%s>\n" % h)
    H[h] = sh(["gcc","-E","t.c"], hd).stdout
res["headers"] = H
# optimisation reports
open(os.path.join(tmp,"dot.c"),"w").write(open(os.path.join(LF,"lab10","dot.c")).read())
res["vec_missed"] = sh(["gcc","-O3","-c","-fopt-info-vec-missed","dot.c","-o","dot.o"], tmp).stderr
res["vec_optimized"] = sh(["gcc","-O3","-march=x86-64-v3","-ffast-math","-c","-fopt-info-vec-optimized","dot.c","-o","dot.o"], tmp).stderr
json.dump(res, open(OUT,"w"))
print("keys:", len(res["items"]), "headers:", {k:len(v.splitlines()) for k,v in H.items()})
print({k:(len(v.get('asm','')), v.get('objsize'), v.get('exesize')) for k,v in res["items"].items()})
