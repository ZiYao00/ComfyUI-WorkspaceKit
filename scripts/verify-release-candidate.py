"""Build a local, unpublished source candidate from current worktree, not HEAD.
Do not modify version metadata, install packages, commit, push or publish.
"""
import datetime
import hashlib
import json
import pathlib
import subprocess
import sys
import zipfile

root=pathlib.Path(__file__).resolve().parent.parent
from release_version import read_release_version
version=read_release_version()
stamp=datetime.datetime.now().strftime("%Y%m%d-%H%M%S-%f")
out=root/"artifacts"/("wk-g5-candidate-"+stamp)
out.mkdir(parents=True,exist_ok=False)
names=set(subprocess.check_output(["git","ls-files","--cached","--others","--exclude-standard","-z"],cwd=root).decode("utf-8").rstrip("\0").split("\0"))
blocked={".git","db","artifacts",".dev-docs",".ai-bridge","node_modules","__pycache__","output","outputs","temp","tmp",".cache",".venv","venv","hash","backup"}
files=[]
excluded=[]
for name in sorted(names):
    rel=pathlib.PurePosixPath(name)
    assert name and not rel.is_absolute() and ".." not in rel.parts, name
    if set(rel.parts)&blocked or rel.name.startswith(".env") or rel.suffix.lower() in {".key",".pem",".zip",".safetensors",".ckpt",".pt",".pth",".onnx",".gguf"}:
        excluded.append(name)
        continue
    path=root.joinpath(*rel.parts)
    assert path.is_file() and path.resolve().is_relative_to(root.resolve()), name
    files.append((name,path))
names={name for name,_ in files}
required={"pyproject.toml","__init__.py","LICENSE","README.md","README.zh-CN.md","entry/entry.js","entry/workspace2_canvas_groups.js","entry/canvas-groups/group-plan-config.js","entry/canvas-groups/group-plan-node.js","entry/canvas-groups/group-scheduler-panel.js","entry/canvas-groups/group-scheduler.js","entry/canvas-groups/group-scheduler-native.js","entry/canvas-groups/group-scheduler-seeds.js","entry/canvas-groups/group-coexistence.js","entry/canvas-groups/group-mode-ownership.js","entry/canvas-groups/group-gesture-controller.js","entry/locales/zh-CN.json","entry/locales/en-US.json"}
assert required<=names, required-names
archive=out/("ComfyUI-WorkspaceKit-"+version+"-G5-unpublished-source.zip")
manifest={}
with zipfile.ZipFile(archive,"x",zipfile.ZIP_DEFLATED,compresslevel=5) as z:
    for name,path in files:
        data=path.read_bytes()
        manifest[name]=hashlib.sha256(data).hexdigest()
        z.writestr(name,data)
snapshot=out/"source"
snapshot.mkdir()
with zipfile.ZipFile(archive) as z:
    assert set(z.namelist())==names
    assert z.testzip() is None
    for name in z.namelist():
        assert hashlib.sha256(z.read(name)).hexdigest()==manifest[name],name
    z.extractall(snapshot)
for name,digest in manifest.items():
    assert hashlib.sha256((snapshot/name).read_bytes()).hexdigest()==digest,name
report={"archive":str(archive),"files":len(files),"bytes":archive.stat().st_size,"sha256":hashlib.sha256(archive.read_bytes()).hexdigest(),"version":version,"scope":"unpublished worktree source candidate, not official Registry archive","zip_integrity":"PASS","excluded_local_files":len(excluded),"manifest":manifest}
(out/"manifest.json").write_text(json.dumps(report,ensure_ascii=False,indent=2),encoding="utf-8")
# Run the exact offline suite inside the extracted candidate. npm on Windows
# needs the existing cmd shim. No npm install, build dependencies or registry calls.
cmd=["cmd.exe","/d","/c","npm.cmd test"] if sys.platform=="win32" else ["npm","test"]
proc=subprocess.run(cmd,cwd=snapshot,stdout=subprocess.PIPE,stderr=subprocess.STDOUT,encoding="utf-8",errors="replace")
(out/"offline-tests.log").write_text(proc.stdout,encoding="utf-8")
report["offline_test_exit"]=proc.returncode
report["offline_test_status"]="PASS" if proc.returncode==0 else "FAIL"
report["offline_summary"]=[line for line in proc.stdout.splitlines() if "contract tests passed:" in line or "Release-version check passed:" in line or "syntax" in line.lower() and "passed" in line.lower()][-8:]
(out/"manifest.json").write_text(json.dumps(report,ensure_ascii=False,indent=2),encoding="utf-8")
print(json.dumps({k:v for k,v in report.items() if k!="manifest"},ensure_ascii=False))
if proc.returncode: print(proc.stdout[-3500:]);sys.exit(proc.returncode)
