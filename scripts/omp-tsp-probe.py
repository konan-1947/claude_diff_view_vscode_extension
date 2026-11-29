#!/usr/bin/env python3
"""
Dev tool (not shipped): runs the real omp TUI in a PTY that answers as the Tern
terminal, the same way src/omp2/tspEngine.ts does, and records the TSP node
document omp describes. Use it to check, after an omp update, that omp still
sends only the node kinds tspView.js draws and the roles the engine relies on
(omp.tool.edit / omp.tool.write for DiffManager snapshots).

  python3 -I scripts/omp-tsp-probe.py --out /tmp/probe [--cwd DIR] [--steps steps.json] [-- omp args]

Without --cwd a scratch git repo with two small files is created inside --out.
Steps (JSON list, run in order, then omp is killed):
  {"keys": "text"}   bytes typed into omp (JSON escapes: CR = Enter, U+001B = Esc)
  {"ev": {...}}      a TSP event (sf is filled in), e.g. {"ev": "action", "id": "...", "act": "click"}
  {"sleep": 2.5}     keep reading for that many seconds
  {"dump": "name"}   write <out>/dump-<name>.txt (the node tree) and <out>/kinds.json
Without --steps it reads the same objects (a JSON list) from <out>/cmd.txt, as
often as it appears, until a {"quit": true} step.
At the end it prints the kinds omp used that are not in KINDS and any rows fallback.
"""
import os, pty, sys, json, re, time, select, signal, fcntl, termios, struct, argparse, subprocess, base64, hashlib

ap = argparse.ArgumentParser()
ap.add_argument('--out', required=True)
ap.add_argument('--cwd')
ap.add_argument('--steps')
ap.add_argument('--keep-session', action='store_true', help='let omp save the session (default: --no-session)')
ap.add_argument('--report', action='store_true', help='at the end, list kind.prop pairs omp sent that tspView.js / the OMP2 UI never read')
ap.add_argument('omp_args', nargs='*')
args = ap.parse_args()
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
ENGINE = open(os.path.join(ROOT, 'src', 'omp2', 'tspEngine.ts'), encoding='utf-8').read()
KINDS = re.findall(r"'([a-z]+)'", re.search(r'const KINDS = \[(.*?)\];', ENGINE, re.S).group(1))
D = os.path.abspath(args.out)
os.makedirs(D, exist_ok=True)
WORK = os.path.abspath(args.cwd) if args.cwd else os.path.join(D, 'work')
if not args.cwd and not os.path.isdir(WORK):
    os.makedirs(WORK)
    subprocess.run(['git', 'init', '-q'], cwd=WORK)
    open(os.path.join(WORK, 'a.txt'), 'w').write('hello world\nsecond line\nthird line\n')
    open(os.path.join(WORK, 'calc.py'), 'w').write('def add(a, b):\n    return a + b\n')
env = dict(os.environ)
for k in ['TMUX','TMUX_PANE','STY','ZELLIJ','TERN_TSP']: env.pop(k, None)
env.update(TERM='xterm-256color', COLORTERM='truecolor', TERM_PROGRAM='tern', TERM_PROGRAM_VERSION='0.9.36', PI_TUI_NATIVE='1')
pid, fd = pty.fork()
if pid == 0:
    os.chdir(WORK)
    os.execvpe('omp', ['omp'] + ([] if args.keep_session else ['--no-session']) + args.omp_args, env)
fcntl.ioctl(fd, termios.TIOCSWINSZ, struct.pack('HHHH', 40, 120, 0, 0))
buf = b''; nodes = {}; sf = None; focus = None; blobs = {}
kindlog = {}   # kind -> first props sample
evlog = open(D + '/ops.jsonl', 'w')
def send(verb, body):
    os.write(fd, b'\x1b_tsp;' + verb.encode() + b';' + json.dumps(body).encode() + b'\x1b\\')
def remove(i):
    n = nodes.pop(i, None)
    if not n: return
    for c in n['c']: remove(c)
    if n['parent'] in nodes:
        pc = nodes[n['parent']]['c']
        if i in pc: pc.remove(i)
def ins(lst, i, before):
    if i in lst: lst.remove(i)
    if before and before in lst: lst.insert(lst.index(before), i)
    else: lst.append(i)
def addtree(n, parent):
    nodes[n['id']] = {'k': n['k'], 'p': dict(n.get('p') or {}), 'c': [c['id'] for c in n.get('c') or []], 'parent': parent}
    note_props(n['k'], n.get('p'))
    kindlog.setdefault(n['k'], n.get('p') or {})
    for c in n.get('c') or []: addtree(c, n['id'])
def apply(op):
    global focus
    v = op[0]; i = op[1] if len(op) > 1 else None
    if v == 'add':
        parent, before, node = op[2], op[3], op[4]
        if parent not in nodes: nodes[parent] = {'k':'surface','p':{},'c':[],'parent':None}
        if node['id'] in nodes: remove(node['id'])
        addtree(node, parent); ins(nodes[parent]['c'], node['id'], before)
    elif v == 'set' and i in nodes:
        note_props(nodes[i]['k'], op[2])
        for k, val in (op[2] or {}).items():
            if val is None: nodes[i]['p'].pop(k, None)
            else: nodes[i]['p'][k] = val
    elif v == 'del': remove(i)
    elif v == 'text' and i in nodes:
        t = str(op[3] if len(op) > 3 else '')
        nodes[i]['p']['text'] = (str(nodes[i]['p'].get('text','')) + t) if op[2] == 'append' else t
    elif v == 'splice' and i in nodes:
        s = str(nodes[i]['p'].get('text','')); at = int(op[2] or 0); dl = int(op[3] or 0)
        nodes[i]['p']['text'] = s[:at] + str(op[4] if len(op) > 4 else '') + s[at+dl:]
    elif v == 'move' and i in nodes and op[2] in nodes:
        n = nodes[i]
        if n['parent'] in nodes and i in nodes[n['parent']]['c']: nodes[n['parent']]['c'].remove(i)
        n['parent'] = op[2]; ins(nodes[op[2]]['c'], i, op[3] if len(op) > 3 else None)
    elif v == 'focus': focus = i
def pump(secs):
    global buf, sf
    end = time.time() + secs
    while time.time() < end:
        r,_,_ = select.select([fd],[],[],0.05)
        if not r: return
        try: d = os.read(fd, 65536)
        except OSError: sys.exit(0)
        buf += d
        if re.search(rb'\x1b\[0?c', d): os.write(fd, b'\x1b[?62;52;c')
        if b'\x1b[6n' in d: os.write(fd, b'\x1b[1;1R')
        if b'\x1b]11;?' in d: os.write(fd, b'\x1b]11;rgb:1e1e/1e1e/1e1e\x1b\\')
        if b'\x1b]10;?' in d: os.write(fd, b'\x1b]10;rgb:d4d4/d4d4/d4d4\x1b\\')
        while True:
            s = buf.find(b'\x1b_')
            if s < 0: buf = b''; break
            e = buf.find(b'\x1b\\', s)
            if e < 0: buf = buf[s:]; break
            apc = buf[s+2:e].decode('utf-8','replace'); buf = buf[e+2:]
            if not apc.startswith('tsp;'): continue
            m = apc[4:]; verb = m[0]; rest = m[2:]
            params = {}
            while True:
                pm = re.match(r'^([A-Za-z0-9_-]+)=([!-:<-~]*);', rest)
                if not pm: break
                params[pm.group(1)] = pm.group(2)
                rest = rest[pm.end():]
            if verb == 'b':
                try:
                    raw = base64.b64decode(rest)
                    blobs[hashlib.sha256(raw).hexdigest()] = {'mime': params.get('mime', ''), 'data': rest}
                except Exception: pass
                continue
            try: body = json.loads(rest)
            except Exception: continue
            if verb == 'q' and body.get('q') == 'hello':
                send('r', {'r':'hello','v':1,'term':'tern','ver':'0.9.36','kinds':KINDS,'features':['blobs','settle','adopt','dock','reduce-motion','aside','scroll','styles','flow','font'],'apc':65536,'credits':2,'cols':120,'cell':{'w':8,'h':17},'dark':True,'reduceMotion':False,'hour12':False})
            elif verb == 'o': sf = body.get('id')
            elif verb == 'f':
                for op in body.get('ops', []):
                    try: apply(op)
                    except Exception: pass
                evlog.write(json.dumps(body.get('ops', [])) + '\n')
                if 'sf' in body: send('e', {'ev':'ack','sf':body['sf'],'s':body.get('s')})
def tree(i, depth=0, out=None):
    n = nodes.get(i)
    if not n: return
    p = {k: (v if len(json.dumps(v)) < 300 else json.dumps(v)[:300] + '…') for k, v in n['p'].items()}
    out.append('  ' * depth + n['k'] + ' #' + i + ' ' + json.dumps(p, ensure_ascii=False))
    for c in n['c']: tree(c, depth + 1, out)
roots = lambda: [i for i, n in nodes.items() if n['parent'] is None]
def run(c):
    if 'keys' in c: os.write(fd, c['keys'].encode())
    if 'ev' in c and sf: send('e', dict(c['ev'], sf=sf))
    if 'sleep' in c:
        t = time.time() + c['sleep']
        while time.time() < t: pump(0.2); time.sleep(0.02)
    if c.get('snap'):
        # The engine's snapshot() shape, for a tspView.js preview (scripts/omp-tsp-preview.js)
        snap = {'sf': sf, 'focus': focus, 'blobs': blobs,
                'nodes': {i: {'k': n['k'], 'p': n['p'], 'c': n['c'], 'parent': n['parent']} for i, n in nodes.items()}}
        json.dump(snap, open(D + '/snap-' + c['snap'] + '.json', 'w'), ensure_ascii=False)
    if c.get('dump'):
        out = []
        for r in roots(): tree(r, 0, out)
        open(D + '/dump-' + c['dump'] + '.txt', 'w').write('focus=' + str(focus) + '\n' + '\n'.join(out))
        json.dump(kindlog, open(D + '/kinds.json', 'w'), ensure_ascii=False, default=str)
    return bool(c.get('quit'))
# kind -> prop -> (count, sample), from every add / set
propseen = {}
def note_props(kind, props):
    d = propseen.setdefault(kind, {})
    for k, v in (props or {}).items():
        c, s = d.get(k, (0, v))
        d[k] = (c + 1, s if s not in (None, '', [], {}) else v)
def props_read(text):
    return set(re.findall(r'\.([A-Za-z_][A-Za-z0-9_]*)\b', text))
def omp2_sources():
    # the OMP2 UI renderer: webview-ui/claude/src/omp (Vue components and helpers)
    base = os.path.join(ROOT, 'webview-ui', 'claude', 'src', 'omp')
    out = []
    for d, _, files in os.walk(base):
        for f in files:
            if f.endswith(('.vue', '.ts')): out.append(open(os.path.join(d, f), encoding='utf-8').read())
    return '\n'.join(out)
def report():
    views = [
        ('tspView.js (OMP UI)', props_read(open(os.path.join(ROOT, 'res', 'webview', 'omp2', 'tspView.js'), encoding='utf-8').read())),
        ('webview-ui/claude/src/omp (OMP2 UI)', props_read(omp2_sources())),
    ]
    for name, read in views:
        print('\nprops omp sent that %s never reads (kind.prop  count  sample):' % name)
        n = 0
        for kind in sorted(propseen):
            for prop, (c, s) in sorted(propseen[kind].items()):
                if prop in read: continue
                n += 1
                print('  %s.%s  %d  %s' % (kind, prop, c, json.dumps(s, ensure_ascii=False)[:120]))
        print('  (none)' if not n else '  %d in all' % n)
def finish():
    if args.report: report()
    extra = sorted(k for k in kindlog if k not in KINDS)
    print('kinds used:', ', '.join(sorted(kindlog)))
    print('not in KINDS:', ', '.join(extra) if extra else 'none')
    print('rows fallback:', 'yes' if 'rows' in kindlog else 'none')
    os.kill(pid, signal.SIGKILL)
    sys.exit(0)
run({'sleep': 6})
if args.steps:
    for c in json.load(open(args.steps)) + [{'quit': True}]:
        if run(c): finish()
cmdf = D + '/cmd.txt'
while True:
    pump(0.2)
    if os.path.exists(cmdf):
        try: cmds = json.load(open(cmdf))
        except Exception: continue
        os.remove(cmdf)
        for c in cmds:
            if run(c): finish()
