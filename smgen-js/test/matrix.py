import subprocess, json
EX="/home/claude/smgentool/examples/"
cases=[("respiration.smgen.json",[]),("respiration.smgen.json",["--fill"]),("respiration.smgen.json",["--columns","auto"]),("respiration.smgen.json",["--variant","teacher"]),("respiration.smgen.json",["--ink-saver"]),("respiration.smgen.json",["--columns","2","--pages","2"]),
("links-and-spider.smgen.json",[]),("links-and-spider.smgen.json",["--fill"]),("links-and-spider.smgen.json",["--variant","dyslexia"]),("links-and-spider.smgen.json",["--answers","hidden"]),
("revision-pack.smgen.json",[]),("revision-pack.smgen.json",["--contents","on"]),("revision-pack.smgen.json",["--variant","teacher","--key-page"]),("revision-pack.smgen.json",["--columns","2"]),("revision-pack.smgen.json",["--variant","mono"])]
res=[]
for f,args in cases:
    p=subprocess.run(["python3","smgen.py","fit",EX+f,"--json","--quiet",*args],capture_output=True,text=True,cwd="/home/claude/smgentool")
    try: r=json.loads(p.stdout)
    except Exception: r={"err":p.stdout[:200]+p.stderr[:200]}
    res.append({"file":f,"args":args,"rc":p.returncode,"rep":r})
json.dump(res,open("/home/claude/out/py-matrix.json","w"))
print(len(res), [ (c["file"][:6],c["rc"]) for c in res])
