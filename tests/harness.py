"""Shared harness (server, Page helper, GLB/HDR generators) for the regression suites of Phatarian Web Lighting Studio (acceptance tests from the master development context).
Serves the app, maps the three@0.170.0 CDN URLs to a local copy and drives the real UI in headless Chromium.
Usage:  npm ci && pip install playwright && playwright install chromium && python3 tests/regression.py && python3 tests/regression_v11.py
        (THREE_DIR=/path/to/node_modules/three overrides the local three.js location)"""
import json, os, struct, sys, tempfile, threading, zlib, http.server, functools, re
from playwright.sync_api import sync_playwright

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
NM = os.environ.get('THREE_DIR', os.path.join(ROOT, 'node_modules', 'three')) + '/'
TMP = tempfile.mkdtemp()
PORT = 8791

# ---------------------------------------------------------------- test assets
def png(w, h, rgb):
    raw = b''.join(b'\x00' + bytes(rgb) * w for _ in range(h))
    def chunk(t, d): return struct.pack('>I', len(d)) + t + d + struct.pack('>I', zlib.crc32(t + d) & 0xffffffff)
    return b'\x89PNG\r\n\x1a\n' + chunk(b'IHDR', struct.pack('>IIBBBBB', w, h, 8, 2, 0, 0, 0)) + chunk(b'IDAT', zlib.compress(raw)) + chunk(b'IEND', b'')

def make_glb(path):
    pos = struct.pack('<9f', 0, 0, 0, 1, 0, 0, 0, 1, 0); uv = struct.pack('<6f', 0, 0, 1, 0, 0, 1); img = png(2, 2, (128, 128, 255))
    imgp = img + b'\0' * ((4 - len(img) % 4) % 4); times = struct.pack('<2f', 0, 1); vals = struct.pack('<6f', 0, 0, 0, 0, 2, 0)
    bin_ = pos + uv + imgp + times + vals; off_t = 60 + len(imgp)
    prim = lambda mat: {"attributes": {"POSITION": 0, "TEXCOORD_0": 1}, "material": mat}
    g = {"asset": {"version": "2.0"}, "scene": 0, "scenes": [{"nodes": [0]}],
         "nodes": [{"name": "Rig", "children": [1, 2, 3]}, {"name": "MeshA", "mesh": 0}, {"name": "MeshB", "mesh": 1, "translation": [2, 0, 0]},
                   {"name": "Sub", "children": [4], "translation": [0, 1, 0]}, {"name": "MeshC", "mesh": 2}],
         "meshes": [{"primitives": [prim(0)]}, {"primitives": [prim(0)]}, {"primitives": [prim(1)]}],
         "materials": [{"name": "Shared", "pbrMetallicRoughness": {"metallicFactor": .8, "roughnessFactor": .5}},
                       {"name": "Normaled", "pbrMetallicRoughness": {"metallicFactor": .3, "roughnessFactor": .6}, "normalTexture": {"index": 0}}],
         "textures": [{"source": 0}], "images": [{"bufferView": 2, "mimeType": "image/png"}],
         "animations": [{"name": "Slide", "channels": [{"sampler": 0, "target": {"node": 1, "path": "translation"}}], "samplers": [{"input": 2, "output": 3, "interpolation": "LINEAR"}]}],
         "accessors": [{"bufferView": 0, "componentType": 5126, "count": 3, "type": "VEC3", "min": [0, 0, 0], "max": [1, 1, 0]},
                       {"bufferView": 1, "componentType": 5126, "count": 3, "type": "VEC2"},
                       {"bufferView": 3, "componentType": 5126, "count": 2, "type": "SCALAR", "min": [0], "max": [1]},
                       {"bufferView": 4, "componentType": 5126, "count": 2, "type": "VEC3"}],
         "bufferViews": [{"buffer": 0, "byteOffset": 0, "byteLength": 36}, {"buffer": 0, "byteOffset": 36, "byteLength": 24}, {"buffer": 0, "byteOffset": 60, "byteLength": len(img)},
                         {"buffer": 0, "byteOffset": off_t, "byteLength": 8}, {"buffer": 0, "byteOffset": off_t + 8, "byteLength": 24}],
         "buffers": [{"byteLength": len(bin_)}]}
    js = json.dumps(g).encode(); js += b' ' * ((4 - len(js) % 4) % 4)
    open(path, 'wb').write(struct.pack('<III', 0x46546C67, 2, 12 + 8 + len(js) + 8 + len(bin_)) + struct.pack('<II', len(js), 0x4E4F534A) + js + struct.pack('<II', len(bin_), 0x004E4942) + bin_)

def make_hdr(path, seed):
    open(path, 'wb').write(b"#?RADIANCE\nFORMAT=32-bit_rle_rgbe\n\n-Y 2 +X 4\n" + bytes([128, 100 + seed, 60, 129, 90, 120, 200 - seed, 129, 200, 200, 200, 128, 40, 40, 60, 128] * 2))

GLB = TMP + '/rig.glb'; HDR_A = TMP + '/studio_a.hdr'; HDR_B = TMP + '/studio_b.hdr'
make_glb(GLB); make_hdr(HDR_A, 0); make_hdr(HDR_B, 30)
TEX_A = TMP + '/tex_a.png'; TEX_B = TMP + '/tex_b.png'; BAD_IMG = TMP + '/not_an_image.png'
open(TEX_A, 'wb').write(png(4, 4, (220, 40, 40))); open(TEX_B, 'wb').write(png(4, 4, (40, 40, 220))); open(BAD_IMG, 'wb').write(b'this is not a png')
WAVES = TMP + '/waves.frag'; BROKEN = TMP + '/broken.frag'; WAVEV = TMP + '/waves.vert'
open(WAVES, 'w').write('uniform float uTime; uniform vec3 uColor; uniform float uSpeed; varying vec2 vUv;\nvoid main(){ float w = 0.5 + 0.5 * sin(vUv.x * 20.0 + uTime * uSpeed); gl_FragColor = vec4(uColor * w, 1.0); }\n')
open(BROKEN, 'w').write('void main(){ gl_FragColor = vec4(1.0 \n')
open(WAVEV, 'w').write('varying vec2 vUv; varying vec3 vNormal; varying vec3 vWorldPosition;\nvoid main(){ vUv = uv; vNormal = normal; vWorldPosition = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }\n')

# ---------------------------------------------------------------- harness
class Q(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a): pass
srv = http.server.ThreadingHTTPServer(('127.0.0.1', PORT), functools.partial(Q, directory=ROOT)); threading.Thread(target=srv.serve_forever, daemon=True).start()
results = []
EXPECTED_ERR = ('THREE.WebGLProgram', 'Shader Error', 'not a Phatarian scene JSON', 'Import failed', 'File is not valid JSON', 'Invalid scene file', 'JSON export error', 'Unsupported schema')

def hc(p, sel):  # click an element inside a (closed) header menu
    p.evaluate('(s)=>document.querySelector(s).click()', sel)

def check(name, cond, extra=''):
    results.append((name, bool(cond))); print(('PASS ' if cond else 'FAIL ') + name + ('' if cond or extra == '' else f'   [{extra}]'))

PAGES = []

class Page:
    def __init__(self, browser):
        for old in PAGES:
            try: old.ctx.close()
            except Exception: pass
        PAGES.clear(); PAGES.append(self)
        self.ctx = browser.new_context(viewport={'width': 1100, 'height': 700}, accept_downloads=True); self.p = self.ctx.new_page(); self.errors = []
        self.p.on('console', lambda m: self.errors.append(m.text) if m.type == 'error' else None)
        self.p.on('pageerror', lambda e: self.errors.append('PAGEERROR ' + str(e)))
        def cdn(route): route.fulfill(body=open(NM + route.request.url.split('three@0.170.0/')[1], 'rb').read(), content_type='application/javascript')
        self.p.route('https://cdn.jsdelivr.net/npm/three@0.170.0/**', cdn)
        self.p.goto(f'http://127.0.0.1:{PORT}/index.html?debug'); self.p.wait_for_selector('#viewport canvas', state='attached'); self.p.wait_for_function('!!window.__phatarian'); self.p.wait_for_timeout(300)
    def ev(self, body):  # evaluate JS with the managers bound to `m`
        return self.p.evaluate("()=>{const m=window.__phatarian.managers; " + body + "}")
    def unexpected(self): return [e for e in self.errors if not any(x in e for x in EXPECTED_ERR)]
    def names(self): return self.p.eval_on_selector_all('.outliner-name', 'els=>els.map(e=>e.textContent)')
    def txt(self, s): return self.p.text_content(s).strip()
    def export(self, path):
        with self.p.expect_download() as d: hc(self.p, '#exportBtn')
        d.value.save_as(path); return json.load(open(path))
    def row(self, name): return self.p.locator('.outliner-item', has=self.p.locator('.outliner-name', has_text=re.compile('^' + re.escape(name) + '$'))).first
    def hist(self): return self.ev("return [m.history.undoCount, m.history.redoCount]")
    def load_model(self):
        self.p.set_input_files('#modelFile', GLB); self.p.wait_for_function("()=>window.__phatarian.managers.sceneMgr.roots.some(r=>r.userData.phatarianAssetId)", timeout=8000); self.p.wait_for_timeout(200)
    def select_slot(self, label_part):
        opts = self.p.eval_on_selector_all('.mat-slot option', 'o=>o.map(x=>[x.value,x.textContent])')
        v = [o[0] for o in opts if label_part in o[1]][0]; self.p.select_option('.mat-slot', v)
    def setnum(self, sel, val):
        loc = self.p.locator(sel); loc.fill(str(val)); loc.press('Tab')

def approx(a, b, e=1e-6): return abs(a - b) < e

def _round(v):
    if isinstance(v, float): return round(v, 5)
    if isinstance(v, list): return [_round(x) for x in v]
    if isinstance(v, dict): return {k: _round(x) for k, x in v.items()}
    return v

def strip(doc):  # camera position carries ~1e-15 OrbitControls damping noise; everything else is compared exactly
    d = json.loads(json.dumps(doc)); d['metadata'].pop('exportedAt', None); d['camera'] = _round(d['camera']); return d

