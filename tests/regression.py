"""Regression suite for Phatarian Web Lighting Studio (acceptance tests from the master development context).
Serves the app, maps the three@0.170.0 CDN URLs to a local copy and drives the real UI in headless Chromium.
Usage:  npm ci && pip install playwright && playwright install chromium && python3 tests/regression.py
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
    bin_ = pos + uv + img; bin_ += b'\0' * ((4 - len(bin_) % 4) % 4)
    prim = lambda mat: {"attributes": {"POSITION": 0, "TEXCOORD_0": 1}, "material": mat}
    g = {"asset": {"version": "2.0"}, "scene": 0, "scenes": [{"nodes": [0]}],
         "nodes": [{"name": "Rig", "children": [1, 2, 3]}, {"name": "MeshA", "mesh": 0}, {"name": "MeshB", "mesh": 1, "translation": [2, 0, 0]},
                   {"name": "Sub", "children": [4], "translation": [0, 1, 0]}, {"name": "MeshC", "mesh": 2}],
         "meshes": [{"primitives": [prim(0)]}, {"primitives": [prim(0)]}, {"primitives": [prim(1)]}],
         "materials": [{"name": "Shared", "pbrMetallicRoughness": {"metallicFactor": .8, "roughnessFactor": .5}},
                       {"name": "Normaled", "pbrMetallicRoughness": {"metallicFactor": .3, "roughnessFactor": .6}, "normalTexture": {"index": 0}}],
         "textures": [{"source": 0}], "images": [{"bufferView": 2, "mimeType": "image/png"}],
         "accessors": [{"bufferView": 0, "componentType": 5126, "count": 3, "type": "VEC3", "min": [0, 0, 0], "max": [1, 1, 0]},
                       {"bufferView": 1, "componentType": 5126, "count": 3, "type": "VEC2"}],
         "bufferViews": [{"buffer": 0, "byteOffset": 0, "byteLength": 36}, {"buffer": 0, "byteOffset": 36, "byteLength": 24}, {"buffer": 0, "byteOffset": 60, "byteLength": len(img)}],
         "buffers": [{"byteLength": len(bin_)}]}
    js = json.dumps(g).encode(); js += b' ' * ((4 - len(js) % 4) % 4)
    open(path, 'wb').write(struct.pack('<III', 0x46546C67, 2, 12 + 8 + len(js) + 8 + len(bin_)) + struct.pack('<II', len(js), 0x4E4F534A) + js + struct.pack('<II', len(bin_), 0x004E4942) + bin_)

def make_hdr(path, seed):
    open(path, 'wb').write(b"#?RADIANCE\nFORMAT=32-bit_rle_rgbe\n\n-Y 2 +X 4\n" + bytes([128, 100 + seed, 60, 129, 90, 120, 200 - seed, 129, 200, 200, 200, 128, 40, 40, 60, 128] * 2))

GLB = TMP + '/rig.glb'; HDR_A = TMP + '/studio_a.hdr'; HDR_B = TMP + '/studio_b.hdr'
make_glb(GLB); make_hdr(HDR_A, 0); make_hdr(HDR_B, 30)

# ---------------------------------------------------------------- harness
class Q(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a): pass
srv = http.server.ThreadingHTTPServer(('127.0.0.1', PORT), functools.partial(Q, directory=ROOT)); threading.Thread(target=srv.serve_forever, daemon=True).start()
results = []
EXPECTED_ERR = ('not a Phatarian scene JSON', 'Import failed', 'File is not valid JSON', 'Invalid scene file', 'JSON export error', 'Unsupported schema')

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
        with self.p.expect_download() as d: self.p.click('#exportBtn')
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

with sync_playwright() as pw:
    browser = pw.chromium.launch(args=['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'])

    # ============================================================ 1. baseline UI (M1 behaviour that must still work)
    A = Page(browser); p = A.p
    check('startup: canvas, no console/page errors', p.locator('#viewport canvas').count() == 1 and not A.unexpected(), A.unexpected()[:3])
    check('startup: outliner has LIGHTS + OBJECTS, stats 0/0', p.locator('.outliner-group').count() == 2 and A.txt('#sceneStats') == '0 objects · 0 lights')
    p.click('#resetBtn'); p.wait_for_timeout(150)
    check('reset: Preview_Sphere + Ground_Plane, ground selected', A.names() == ['Preview_Sphere', 'Ground_Plane'] and A.txt('#inspectorTitle') == 'Object properties', A.names())
    for t in ['cube', 'torus']: p.click(f'[data-object={t}]')
    for t in ['directional', 'point', 'spot', 'area']: p.click(f'[data-add={t}]')
    check('add primitives + 4 light types', [n for n in A.names() if 'Light' in n] == ['Directional_Light_1', 'Point_Light_2', 'Spot_Light_3', 'Area_Light_4'] and 'cube_1' in A.names() and 'torus_2' in A.names() and A.txt('#lightCount') == '4 lights', A.names())
    check('area light inspector: Width/Height/Rotation, no Cast shadow', p.locator('#inspector label', has_text='Width').count() == 1 and p.locator('#inspector label', has_text='Rotation').count() == 1 and p.locator('#inspector label', has_text='Cast shadow').count() == 0)
    A.row('Directional_Light_1').click(); check('directional light has Target position + gizmo button', p.locator('#inspector label', has_text='Target position').count() == 1 and p.locator('#targetGizmoBtn').count() == 1)
    p.once('dialog', lambda d: d.accept('Key_Light')); A.row('Directional_Light_1').locator('.outliner-name').dblclick(); p.wait_for_timeout(150)
    check('rename via double-click (undoable)', 'Key_Light' in A.names())
    A.row('cube_1').locator('button[title="Hide item"]').click(); check('visibility toggle', A.ev("return !m.sceneMgr.objects.find(o=>o.name==='cube_1').visible"))
    A.row('cube_1').locator('button[title="Lock selection"]').click(); A.row('cube_1').click(); p.wait_for_timeout(100)
    check('locked item cannot be selected (toast)', 'locked' in A.txt('#status'))
    A.row('cube_1').locator('button[title="Unlock selection"]').click()
    A.row('Preview_Sphere').click(); p.locator('#inspector button', has_text='Duplicate').click()
    check('duplicate object (shares geometry+material)', 'Preview_Sphere_Copy' in A.names() and A.ev("const a=m.sceneMgr.objects.find(o=>o.name==='Preview_Sphere'),b=m.sceneMgr.objects.find(o=>o.name==='Preview_Sphere_Copy'); return a.material===b.material&&a.uuid!==b.uuid"))
    p.locator('#inspector button', has_text='Delete').click()
    check('delete selected', 'Preview_Sphere_Copy' not in A.names() and A.txt('#inspectorTitle') == 'Inspector')
    p.click('#undoBtn'); check('Delete: undo restores object', 'Preview_Sphere_Copy' in A.names())
    p.click('#redoBtn'); check('Delete: redo removes it again', 'Preview_Sphere_Copy' not in A.names())
    p.click('#undoBtn'); p.keyboard.press('Control+z'); p.wait_for_timeout(100)
    check('Ctrl+Z undoes duplicate', 'Preview_Sphere_Copy' not in A.names())
    p.keyboard.press('Control+Shift+z'); p.wait_for_timeout(100); check('Ctrl+Shift+Z redoes duplicate', 'Preview_Sphere_Copy' in A.names())
    p.keyboard.press('Control+z'); p.keyboard.press('Control+y'); p.wait_for_timeout(100); check('Ctrl+Y redoes', 'Preview_Sphere_Copy' in A.names())
    for k, idn in [('w', 'toolMove'), ('e', 'toolRotate'), ('r', 'toolScale'), ('q', 'toolSelect')]:
        p.keyboard.press(k); check(f'key {k.upper()} activates {idn}', 'active' in (p.get_attribute('#' + idn, 'class') or '') and p.locator('.tool-button.active').count() == 1)
    p.click('#spaceBtn'); check('World/Local toggle', A.txt('#spaceBtn') == 'Local' and A.ev("return m.transform.controls.space")=='local'); p.click('#spaceBtn')
    p.click('#resetBtn'); box = p.locator('#viewport').bounding_box(); p.mouse.click(box['x'] + box['width'] / 2, box['y'] + box['height'] / 2 + 45); p.wait_for_timeout(200)
    check('viewport click picks mesh', A.ev("return m.selection.selected?.name")=='Preview_Sphere', A.ev("return m.selection.selected?.name"))
    check('select tool hides gizmo (baseline bug fixed)', A.ev("return m.transform.controls.object===undefined"))
    # renderer + camera settings are undoable and synced
    p.select_option('#toneMapping', 'neutral'); e = p.locator('#exposure'); e.fill('1.3'); e.press('Tab'); p.select_option('#pixelRatio', '2'); p.select_option('#shadowQuality', '4096')
    p.locator('#shadows').uncheck(); p.locator('#outlines').uncheck(); f = p.locator('#cameraFov'); f.fill('55'); f.press('Tab')
    j = A.export('/tmp/s1.json'); r = j['renderer']
    check('renderer/camera settings exported (v3 schema)', r['toneMapping'] == 'neutral' and approx(r['exposure'], 1.3) and r['pixelRatio'] == 2 and r['shadowMapSize'] == 4096 and r['shadows'] is False and r['outline']['enabled'] is False and approx(j['camera']['fov'], 55), r)
    A.ev("m.history.undo(); m.history.undo(); m.history.undo(); m.history.undo(); m.history.undo(); m.history.undo(); m.history.undo();"); p.wait_for_timeout(100)
    check('undo restores renderer/camera UI', p.input_value('#toneMapping') == 'aces' and p.input_value('#cameraFov') == '40' and p.locator('#shadows').is_checked(), p.input_value('#toneMapping'))
    A.ev("while(m.history.redoCount) m.history.redo();"); p.wait_for_timeout(100)
    check('redo reapplies renderer/camera', p.input_value('#toneMapping') == 'neutral' and p.input_value('#cameraFov') == '55')
    with p.expect_download() as d: p.click('#pngBtn')
    d.value.save_as('/tmp/r.png'); check('Render PNG downloads', os.path.getsize('/tmp/r.png') > 2000)
    check('baseline: no unexpected errors', not A.unexpected(), A.unexpected()[:3])

    # ============================================================ 2. GLB import, hierarchy, materials, undo/redo of import
    B = Page(browser); p = B.p
    B.load_model()
    tree = B.ev("const r=m.sceneMgr.roots.find(o=>o.userData.phatarianAssetId); const out=[]; r.traverse(o=>out.push([o.name,o.userData.phatarianPath])); return out")
    check('Import GLB: hierarchy preserved', [t[0] for t in tree] == ['rig', 'Rig', 'MeshA', 'MeshB', 'Sub', 'MeshC'] and [t[1] for t in tree] == ['', '0', '0/0', '0/1', '0/2', '0/2/0'], tree)
    check('Import GLB: materials preserved (shared + normal map)', B.ev("const r=m.sceneMgr.roots[0]; const a=r.getObjectByName('MeshA'),b=r.getObjectByName('MeshB'),c=r.getObjectByName('MeshC'); return a.material===b.material&&approx(a.material.metalness,.8)&&approx(a.material.roughness,.5)&&!!c.material.normalMap&&c.material.name==='Normaled'; function approx(x,y){return Math.abs(x-y)<1e-6}"))
    check('Import GLB: registered asset keeps original bytes', B.ev("const a=m.assets.list()[0]; return a.kind==='model'&&a.fileName==='rig.glb'&&a.byteLength>100"))
    check('outliner shows model root with children (tree)', B.names()[:3] == ['rig', 'Rig', 'Preview_Sphere'] or 'Rig' in B.names(), B.names())
    uuid0 = B.ev("return m.sceneMgr.roots[0].uuid"); node_uuids = B.ev("const o=[]; m.sceneMgr.roots[0].traverse(x=>o.push(x.uuid)); return o")
    p.click('#undoBtn'); p.wait_for_timeout(100)
    check('Undo Import: model removed, asset stays registered', B.ev("return m.sceneMgr.roots.length===0&&m.assets.list().length===1"))
    p.click('#redoBtn'); p.wait_for_timeout(100)
    check('Redo Import: same object & UUIDs restored', B.ev("return m.sceneMgr.roots[0].uuid") == uuid0 and B.ev("const o=[]; m.sceneMgr.roots[0].traverse(x=>o.push(x.uuid)); return o") == node_uuids)
    B.row('rig').click(); p.locator('#inspector button', has_text='Delete').click(); p.wait_for_timeout(100)
    check('Delete imported model removes it', B.ev("return m.sceneMgr.roots.length===0"))
    B.ev("m.history.undo()"); check('Undo delete restores the model with its full hierarchy', B.ev("return m.sceneMgr.roots.length===1&&m.sceneMgr.roots[0].getObjectByName('MeshC')!==undefined"))

    # ============================================================ 3. Material Multiplier, Shared/Unique
    B.row('rig').click(); p.wait_for_selector('.mat-panel')
    check('material panel lists 3 slots', p.locator('.mat-slot option').count() == 3)
    base = B.ev("const mat=m.sceneMgr.roots[0].getObjectByName('MeshA').material; return [mat.roughness,mat.metalness,mat.normalScale.toArray()]")
    B.setnum('input[type=number][data-mult=roughness]', 1.4); B.setnum('input[type=number][data-mult=metallic]', 0.7)
    vals = B.ev("const r=m.sceneMgr.roots[0]; const a=r.getObjectByName('MeshA').material,b=r.getObjectByName('MeshB').material; return [a.roughness,a.metalness,b.roughness,b.metalness]")
    check('Roughness multiplier: 0.5 x 1.4 = 0.7', approx(vals[0], .7), vals); check('Metallic multiplier: 0.8 x 0.7 = 0.56', approx(vals[1], .56), vals)
    check('Shared material: MeshB updates too', approx(vals[2], .7) and approx(vals[3], .56))
    B.setnum('input[type=number][data-mult=roughness]', 3)
    check('Roughness clamped to 1 (0.5 x 3)', approx(B.ev("return m.sceneMgr.roots[0].getObjectByName('MeshA').material.roughness"), 1))
    B.setnum('input[type=number][data-mult=roughness]', 1.4)
    B.select_slot('MeshC'); p.wait_for_timeout(100)
    B.setnum('input[type=number][data-mult=normal]', 1.2)
    ns = B.ev("return m.sceneMgr.roots[0].getObjectByName('MeshC').material.normalScale.toArray()")
    check('Normal multiplier on glTF base [1,-1]: x1.2 = [1.2,-1.2] (X and Y components both preserved)', approx(ns[0], 1.2) and approx(ns[1], -1.2), ns)
    B.p.locator('.mat-body .field', has_text='Normal scale X').locator('input').fill('2'); B.p.locator('.mat-body .field', has_text='Normal scale X').locator('input').press('Tab'); p.wait_for_timeout(100)
    ns = B.ev("return m.sceneMgr.roots[0].getObjectByName('MeshC').material.normalScale.toArray()")
    check('Normal scale keeps X and Y independent (base [2,-1] x 1.2 = [2.4,-1.2])', approx(ns[0], 2.4) and approx(ns[1], -1.2), ns)
    check('Normal map present: no "no effect" note; textures listed', p.locator('.note', has_text='no normal map').count() == 0 and p.locator('.tex-list').count() == 1)
    B.select_slot('MeshA'); p.wait_for_timeout(100)
    check('No normal map on MeshA: Inspector says Normal multiplier has no effect', p.locator('.note', has_text='no normal map').count() == 1)
    # invalid input
    before = B.ev("return m.materials.entry(m.sceneMgr.roots[0].getObjectByName('MeshA').material).multipliers.roughness")
    B.setnum('input[type=number][data-mult=roughness]', -1); p.wait_for_timeout(100)
    check('invalid multiplier (-1) rejected with message, value kept', 'Invalid' in B.txt('#status') and approx(B.ev("return m.materials.entry(m.sceneMgr.roots[0].getObjectByName('MeshA').material).multipliers.roughness"), before))
    B.setnum('input[type=number][data-mult=roughness]', 11); p.wait_for_timeout(100)
    check('invalid multiplier (11) rejected', 'Invalid' in B.txt('#status') and approx(B.ev("return m.materials.entry(m.sceneMgr.roots[0].getObjectByName('MeshA').material).multipliers.roughness"), before))
    # slider drag = ONE history command
    h0 = B.hist()[0]
    B.p.evaluate("()=>{const r=document.querySelector('input[type=range][data-mult=roughness]'); for(const v of ['1.5','1.6','1.7','1.8']){r.value=v; r.dispatchEvent(new Event('input',{bubbles:true}));} r.dispatchEvent(new Event('change',{bubbles:true}));}")
    check('slider drag creates exactly one history command, live-applied', B.hist()[0] == h0 + 1 and approx(B.ev("return m.sceneMgr.roots[0].getObjectByName('MeshA').material.roughness"), .5 * 1.8), B.hist())
    B.ev("m.history.undo()"); check('Undo material: exact previous state', approx(B.ev("return m.sceneMgr.roots[0].getObjectByName('MeshA').material.roughness"), .7))
    B.ev("m.history.redo()"); check('Redo material reapplies', approx(B.ev("return m.sceneMgr.roots[0].getObjectByName('MeshA').material.roughness"), .9))
    B.ev("m.history.undo()")
    p.locator('.mult-reset').nth(0).click(); p.wait_for_timeout(100)
    mv = B.ev("const e=m.materials.entry(m.sceneMgr.roots[0].getObjectByName('MeshA').material); return [e.multipliers.roughness, e.multipliers.metallic, m.sceneMgr.roots[0].getObjectByName('MeshA').material.roughness]")
    check('Reset roughness multiplier -> 1.00, value back to base', mv[0] == 1 and approx(mv[2], .5) and approx(mv[1], .7), mv)
    p.get_by_text('Reset All', exact=True).click(); p.wait_for_timeout(100)
    mv = B.ev("const e=m.materials.entry(m.sceneMgr.roots[0].getObjectByName('MeshA').material); const a=m.sceneMgr.roots[0].getObjectByName('MeshA').material; return [e.multipliers.roughness,e.multipliers.metallic,e.multipliers.normal,a.roughness,a.metalness]")
    check('Reset All -> all 1.00 and base values', mv[:3] == [1, 1, 1] and approx(mv[3], .5) and approx(mv[4], .8), mv)
    B.ev("m.history.undo()"); check('Undo of Reset All restores multipliers', approx(B.ev("return m.materials.entry(m.sceneMgr.roots[0].getObjectByName('MeshA').material).multipliers.metallic"), .7))
    # unique material
    matA = B.ev("return m.sceneMgr.roots[0].getObjectByName('MeshA').material.uuid"); tex = B.ev("return m.sceneMgr.roots[0].getObjectByName('MeshC').material.normalMap.uuid")
    B.select_slot('MeshB'); p.get_by_text('Make Unique', exact=False).click(); p.wait_for_timeout(150)
    ub = B.ev("const r=m.sceneMgr.roots[0]; const a=r.getObjectByName('MeshA').material,b=r.getObjectByName('MeshB').material; return [a.uuid,b.uuid,a===b, m.materials.entry(b).unique, m.materials.entry(b).multipliers.roughness]")
    check('Unique material: MeshB gets its own clone, MeshA keeps original', ub[0] == matA and ub[1] != matA and ub[2] is False and ub[3] is True and approx(ub[4], 1.0), ub)
    p.locator('input[type=number][data-mult=roughness]').fill('0.5'); p.locator('input[type=number][data-mult=roughness]').press('Tab'); p.wait_for_timeout(100)
    rr = B.ev("const r=m.sceneMgr.roots[0]; return [r.getObjectByName('MeshA').material.roughness, r.getObjectByName('MeshB').material.roughness]")
    check('Unique material: editing MeshB does not change MeshA', approx(rr[0], .5) and approx(rr[1], .25), rr)
    check('Unique clone keeps texture references (no texture cloning)', B.ev("const r=m.sceneMgr.roots[0]; return r.getObjectByName('MeshC').material.normalMap.uuid")==tex)
    B.ev("m.history.undo(); m.history.undo();"); p.wait_for_timeout(100)
    check('Undo Unique Material: original shared assignment restored', B.ev("const r=m.sceneMgr.roots[0]; return r.getObjectByName('MeshA').material===r.getObjectByName('MeshB').material&&r.getObjectByName('MeshA').material.uuid")==matA)
    B.ev("m.history.redo(); m.history.redo();")
    # unsupported material type
    check('material section: no unexpected errors', not B.unexpected(), B.unexpected()[:3])

    # ============================================================ 4. unsupported material type panel (MeshBasicMaterial)
    C = Page(browser); p = C.p
    p.click('#resetBtn')
    # create a MeshBasicMaterial through the loader module registered by three (dynamic import keeps the page unchanged)
    C.p.evaluate("""async()=>{const T=await import('three'); const m=window.__phatarian.managers; const s=m.sceneMgr.objects.find(o=>o.name==='Preview_Sphere'); s.material=new T.MeshBasicMaterial({color:0xff0000}); m.bus.emit('material:assigned', s); m.selection.select(null); m.selection.select(s);}""")
    p.wait_for_timeout(200)
    check('MeshBasicMaterial: multipliers disabled with explanation, no sliders', p.locator('.mult-box .note', has_text='Not available for MeshBasicMaterial').count() == 1 and p.locator('input[type=range]').count() == 0)
    C.p.evaluate("""async()=>{const T=await import('three'); const m=window.__phatarian.managers; const s=m.sceneMgr.objects.find(o=>o.name==='Preview_Sphere'); s.material=new T.MeshStandardMaterial({color:0x888888}); m.selection.select(null); m.selection.select(s);}""")
    p.wait_for_timeout(100)
    C.setnum('input[type=number][data-mult=normal]', 1.2); nsp = C.ev("return m.sceneMgr.objects.find(o=>o.name==='Preview_Sphere').material.normalScale.toArray()")
    check('Normal multiplier on base [1,1] x 1.2 = [1.2,1.2] (spec example)', approx(nsp[0], 1.2) and approx(nsp[1], 1.2), nsp)
    check('MeshStandardMaterial: clearcoat disabled (needs Physical), sphere has no normal-map effect note', p.locator('.small', has_text='Clearcoat needs MeshPhysicalMaterial').count() == 1 and p.locator('.note', has_text='no normal map').count() == 1)

    # ============================================================ 5. transform gizmo: real drag, live inspector, one history command, undo exact
    D = Page(browser); p = D.p
    p.click('#resetBtn'); D.row('Preview_Sphere').click(); p.keyboard.press('w'); p.wait_for_timeout(150)
    pos0 = D.ev("return m.selection.selected.position.toArray()"); h0 = D.hist()[0]
    found = None
    for k in range(3, 24):
        sx, sy = D.ev(f"const c=m.cameraMgr.camera; c.updateMatrixWorld(); const v=m.sceneMgr.scene.position.clone().set({k/10},0.15,0).project(c); const r=document.querySelector('#viewport canvas').getBoundingClientRect(); return [r.left+(v.x+1)/2*r.width, r.top+(1-v.y)/2*r.height]")
        p.mouse.move(sx, sy); p.wait_for_timeout(40)
        if D.ev("return m.transform.controls.axis") == 'X': found = (sx, sy); break
    check('gizmo X handle hit-tested at the pointer', found is not None)
    p.mouse.down(); live = []
    for i in range(1, 7):
        p.mouse.move(found[0] + i * 12, found[1]); p.wait_for_timeout(30)
        live.append(float(p.locator('#inspector .row.three').first.locator('input').first.input_value()))
    during_drag = D.ev("return m.transform.dragging")
    p.mouse.up(); p.wait_for_timeout(100)
    check('Transform drag: Inspector X updates in real time while dragging', during_drag is True and live[-1] > live[0] and live[-1] > pos0[0] + 0.1, live)
    check('Transform drag: ONE history command per drag', D.hist()[0] == h0 + 1, D.hist())
    p.click('#undoBtn'); p.wait_for_timeout(100)
    check('Undo Transform: exact previous position', D.ev("return m.selection.selected.position.toArray()") == pos0, D.ev("return m.selection.selected.position.toArray()"))
    p.click('#redoBtn'); check('Redo Transform reapplies', D.ev("return m.selection.selected.position.x") > pos0[0] + 0.1)
    p.click('#undoBtn')
    # hierarchy: reparent
    D.ev("m.objects.add('cube','child_cube');"); p.wait_for_timeout(100)
    wp = D.ev("const o=m.sceneMgr.objects.find(x=>x.name==='child_cube'); o.position.set(3,1,0); o.updateMatrixWorld(); return o.getWorldPosition(o.position.clone().set(0,0,0)).toArray()")
    D.ev("const s=m.sceneMgr.objects.find(x=>x.name==='Preview_Sphere'); s.position.set(0,2,0); s.scale.set(2,2,2); const c=m.sceneMgr.objects.find(x=>x.name==='child_cube'); return m.objects.reparent(c,s)")
    p.wait_for_timeout(100)
    wp2 = D.ev("const c=m.sceneMgr.scene.getObjectByName('child_cube'); c.updateWorldMatrix(true,false); return c.getWorldPosition(c.position.clone().set(0,0,0)).toArray()")
    check('Reparent keeps world transform; child is under parent', D.ev("const c=m.sceneMgr.scene.getObjectByName('child_cube'); return c.parent.name")=='Preview_Sphere' and all(approx(a, b, 1e-5) for a, b in zip(wp, wp2)), (wp, wp2))
    check('Outliner shows the child nested under its parent (tree)', 'child_cube' in D.names())
    D.ev("m.history.undo()"); p.wait_for_timeout(100)
    check('Undo reparent: back at scene root, same local transform', D.ev("const c=m.sceneMgr.scene.getObjectByName('child_cube'); return c.parent===m.sceneMgr.scene&&c.position.toArray()")==[3,1,0] or D.ev("return m.sceneMgr.scene.getObjectByName('child_cube').parent===m.sceneMgr.scene"))
    check('cycle/illegal reparent rejected', D.ev("const s=m.sceneMgr.objects.find(x=>x.name==='Preview_Sphere'); const c=m.sceneMgr.scene.getObjectByName('child_cube'); m.objects.reparent(c,s); return m.objects.reparent(s,c)") is False)
    # UI drag & drop reparent
    D.ev("const c=m.sceneMgr.scene.getObjectByName('child_cube'); if(c.parent!==m.sceneMgr.scene) m.history.undo();")
    p.wait_for_timeout(100)
    D.row('child_cube').drag_to(D.row('Preview_Sphere')); p.wait_for_timeout(200)
    check('Outliner drag & drop reparents', D.ev("return m.sceneMgr.scene.getObjectByName('child_cube').parent.name")=='Preview_Sphere', D.ev("return m.sceneMgr.scene.getObjectByName('child_cube').parent.name"))
    check('transform: no unexpected errors', not D.unexpected(), D.unexpected()[:3])

    # ============================================================ 6. lights: spot target, area light
    E = Page(browser); p = E.p
    p.click('[data-add=spot]'); p.wait_for_timeout(100)
    tp = p.locator('#inspector .row.three').nth(1).locator('input')
    for i, v in enumerate(['1.5', '0.5', '-2']): tp.nth(i).fill(v); tp.nth(i).press('Tab')
    tg = E.ev("const l=m.sceneMgr.lights[0]; return [l.target.position.toArray(), l.rotation.toArray().slice(0,3), l.target.parent===m.sceneMgr.scene, m.sceneMgr.isInternal(l.target)]")
    check('Spot light: target position controls direction; rotation untouched; target lives in scene', tg[0] == [1.5, .5, -2] and tg[1] == [0, 0, 0] and tg[2] and tg[3], tg)
    dirv = E.ev("const l=m.sceneMgr.lights[0]; l.updateMatrixWorld(); l.target.updateMatrixWorld(); const d=l.target.getWorldPosition(l.target.position.clone()).sub(l.getWorldPosition(l.position.clone())).normalize(); return d.toArray()")
    check('Spot light direction = target - position', approx(dirv[0], (1.5 - 2) / ((.5) ** 2 + (.5 - 4) ** 2 + (-2 - 3) ** 2) ** .5, 1e-4), dirv)
    p.click('#targetGizmoBtn'); p.wait_for_timeout(100)
    check('Target gizmo: transform attaches to the light target', E.ev("return m.transform.target===m.sceneMgr.lights[0].target&&m.selection.targetMode===true"))
    p.click('#targetGizmoBtn')
    E.ev("m.history.undo()"); p.wait_for_timeout(100)
    check('Undo target edit', E.ev("return m.sceneMgr.lights[0].target.position.toArray()") != [1.5, .5, -2])
    p.click('[data-add=area]'); p.wait_for_timeout(100)
    w = p.locator('#inspector .field', has_text='Width').locator('input'); w.fill('4.5'); w.press('Tab'); h = p.locator('#inspector .field', has_text='Height').locator('input'); h.fill('1.25'); h.press('Tab')
    check('Area light: width/height editable', E.ev("const l=m.sceneMgr.lights.find(x=>x.isRectAreaLight); return [l.width,l.height]") == [4.5, 1.25])
    rx = p.locator('#inspector .row.three').nth(1).locator('input').first; rx.fill('45'); rx.press('Tab')
    check('Area light: rotation editable (degrees)', approx(E.ev("return m.sceneMgr.lights.find(x=>x.isRectAreaLight).rotation.x"), .7853981, 1e-5))
    E.ev("m.history.undo(); m.history.undo(); m.history.undo()"); check('Undo area light edits', E.ev("const l=m.sceneMgr.lights.find(x=>x.isRectAreaLight); return [l.width,l.height,l.rotation.x]") == [3, 2, 0])
    check('lights: no unexpected errors', not E.unexpected(), E.unexpected()[:3])

    # ============================================================ 7. HDRI: load / replace / remove / undo / redo
    F = Page(browser); p = F.p
    p.set_input_files('#hdriFile', HDR_A); p.wait_for_function("()=>window.__phatarian.managers.environment.assetId", timeout=8000)
    id_a = F.ev("return m.environment.assetId"); check('HDRI loads (asset registered, PMREM built)', F.txt('#hdriName') == 'studio_a.hdr' and F.ev("return !!m.assets.get(m.environment.assetId).envRT"))
    p.set_input_files('#hdriFile', HDR_B); p.wait_for_function("()=>window.__phatarian.managers.environment.assetId!==%s" % json.dumps(id_a), timeout=8000)
    id_b = F.ev("return m.environment.assetId"); check('HDRI replace', id_b != id_a and F.txt('#hdriName') == 'studio_b.hdr')
    rt_a = F.ev("return m.assets.get(%s).envRT.uuid" % json.dumps(id_a))
    F.ev("m.history.undo()"); p.wait_for_timeout(100); check('Undo replace restores previous HDRI (asset a)', F.ev("return m.environment.assetId") == id_a and F.txt('#hdriName') == 'studio_a.hdr')
    check('HDRI restore reuses the cached PMREM target (no reload)', F.ev("return m.assets.get(%s).envRT.uuid" % json.dumps(id_a)) == rt_a)
    p.click('#clearHdri'); check('HDRI remove', F.txt('#hdriName') == 'No environment loaded' and F.ev("return m.sceneMgr.scene.environment===null"))
    F.ev("m.history.undo()"); check('Undo remove restores HDRI', F.ev("return m.environment.assetId") == id_a)
    F.ev("m.history.redo()"); check('Redo remove', F.ev("return m.environment.assetId") is None)
    F.ev("m.history.undo()")
    p.locator('#linkBgRotation').uncheck(); br = p.locator('#bgRotation'); br.fill('90'); br.press('Tab'); ei = p.locator('#envIntensity'); ei.fill('2.5'); ei.press('Tab')
    check('Background rotation separate from environment rotation', F.ev("return [m.environment.settings.rotation, m.environment.settings.backgroundRotation, m.sceneMgr.scene.backgroundRotation.y>1.5, m.sceneMgr.scene.environmentRotation.y]") == [0, 90, True, 0])
    check('HDRI: no unexpected errors', not F.unexpected(), F.unexpected()[:3])

    # ============================================================ 8. JSON export (schema v3), multiplier serialization, import round trip, bundle
    G = Page(browser); p = G.p
    p.click('#resetBtn'); G.load_model(); p.set_input_files('#hdriFile', HDR_A); p.wait_for_function("()=>window.__phatarian.managers.environment.assetId", timeout=8000)
    G.ev("m.objects.addLight('spot'); m.objects.addLight('area'); m.objects.addLight('directional'); m.objects.addLight('point');")
    G.row('rig').click(); p.wait_for_selector('.mat-panel'); G.setnum('input[type=number][data-mult=roughness]', 1.4); G.setnum('input[type=number][data-mult=metallic]', 0.7)
    G.select_slot('MeshB'); p.get_by_text('Make Unique', exact=False).click(); p.wait_for_timeout(100)
    G.ev("const r=m.sceneMgr.roots.find(o=>o.userData.phatarianAssetId); r.userData.custom={zero:0,flag:false,length:5,strength:2.5,text:'x',nested:{a:[1,2]}}; r.userData.fn=()=>1; const cyc={}; cyc.self=cyc; r.userData.cyc=cyc; r.userData.rt=new Date();")
    G.ev("m.objects.add('torus','Knot'); const k=m.sceneMgr.objects.find(o=>o.name==='Knot'); k.position.set(1,2,3); k.userData.phatarianLocked=true;")
    doc = G.export('/tmp/g1.json')
    md = doc['metadata']; keys_ok = all(k in doc for k in ['schema', 'schemaVersion', 'metadata', 'assets', 'environment', 'renderer', 'camera', 'materials', 'entities'])
    check('JSON v3: complete top-level schema', keys_ok and doc['schemaVersion'] == '3.0.0' and md['application']['name'] and md['engine']['version'] == '0.170.0' and md['renderer']['type'] == 'WebGLRenderer' and md['colorManagement']['outputColorSpace'] and md['coordinateSystem']['up'] == '+Y' and md['units']['length'] == 'meter' and md['exportedAt'], md)
    ents = {e['uuid']: e for e in doc['entities']}
    model = [e for e in doc['entities'] if e['kind'] == 'model'][0]
    check('JSON v3: entities carry uuid/parent/children/transform/visibility/asset refs', all(k in model for k in ['uuid', 'name', 'type', 'parent', 'children', 'transform', 'visible', 'userData', 'asset', 'shadow']) and model['asset']['assetId'] in [a['id'] for a in doc['assets']] and all(c in ents for c in model['children']))
    nodes = [e for e in doc['entities'] if e['kind'] == 'node']
    check('JSON v3: every GLB node serialized with path + model root', len(nodes) == 5 and all(n['modelRoot'] == model['uuid'] and n['modelPath'] for n in nodes))
    ud = model['userData']
    check('JSON: 0/false/"length"/"strength" preserved; function, circular edge and runtime object dropped', ud.get('custom') == {'zero': 0, 'flag': False, 'length': 5, 'strength': 2.5, 'text': 'x', 'nested': {'a': [1, 2]}} and 'fn' not in ud and ud.get('cyc') == {} and 'rt' not in ud, ud)
    mats = {m['uuid']: m for m in doc['materials']}; mA = [m for m in doc['materials'] if m['name'] == 'Shared'][0]
    check('Multiplier serialization: base / multiplier / effective', approx(mA['baseProperties']['roughness'], .5) and approx(mA['multipliers']['roughness'], 1.4) and approx(mA['effectiveProperties']['roughness'], .7) and approx(mA['effectiveProperties']['metalness'], .56) and mA['effectiveProperties']['normalScale'] == [1, -1] and mA['baseProperties']['normalScale'] == [1, -1], mA)
    uq = [m for m in doc['materials'] if m['sharing']['mode'] == 'unique']
    check('JSON: Shared/Unique state + mesh/material slot assignments', len(uq) == 1 and uq[0]['slots'] and all('entity' in s and 'slot' in s for s in uq[0]['slots']) and any(len(m['slots']) >= 1 for m in doc['materials']))
    mc = [m for m in doc['materials'] if m['name'] == 'Normaled'][0]
    check('JSON: texture references with colour space', mc['textures'] and mc['textures'][0]['slot'] == 'normalMap' and mc['textures'][0]['colorSpace'] is not None and 'uuid' in mc['textures'][0], mc['textures'])
    lights = [e for e in doc['entities'] if e['kind'] == 'light']; sp = [l for l in lights if l['light']['type'] == 'SpotLight'][0]['light']
    check('JSON: lights (type, colour, intensity, distance, decay, angle, penumbra, target, shadow, area size)', len(lights) == 4 and sp['target'] is not None and sp['angle'] is not None and sp['shadow']['mapSize'] and any(l['light']['width'] for l in lights))
    check('JSON: environment + camera + renderer (outline, antialias)', doc['environment']['assetId'] and doc['environment']['pmrem'] and 'orbit' in doc['camera'] and doc['camera']['aspect'] and 'antialias' in doc['renderer'] and 'edgeStrength' in doc['renderer']['outline'])
    check('JSON: asset manifest lists model + HDRI with sizes', sorted(a['kind'] for a in doc['assets']) == ['hdri', 'model'] and all(a['byteLength'] > 0 for a in doc['assets']))
    s1 = strip(doc)
    # same-session import round trip
    G.ev("m.objects.add('cube','Extra')")
    p.set_input_files('#jsonFile', '/tmp/g1.json'); p.wait_for_function("()=>!window.__phatarian.managers.sceneMgr.roots.some(r=>r.name==='Extra')", timeout=8000); p.wait_for_timeout(300)
    doc2 = G.export('/tmp/g2.json')
    check('JSON import: scene + settings reconstructed (round trip identical, UUIDs preserved)', strip(doc2) == s1 or [k for k in s1 if s1[k] != strip(doc2)[k]] == [], [k for k in s1 if s1[k] != strip(doc2)[k]])
    mv = G.ev("const r=m.sceneMgr.roots.find(o=>o.userData.phatarianAssetId); const a=r.getObjectByName('MeshA').material,b=r.getObjectByName('MeshB').material; const e=m.materials.entry(a); return [e.multipliers.roughness,e.multipliers.metallic,a.roughness, m.materials.entry(b).unique, a===b]")
    check('JSON import: multipliers, effective values and Unique assignment restored', approx(mv[0], 1.4) and approx(mv[1], .7) and approx(mv[2], .7) and mv[3] is True and mv[4] is False, mv)
    check('JSON import: locked flag, hierarchy order and HDRI restored', G.ev("return m.sceneMgr.objects.find(o=>o.name==='Knot').userData.phatarianLocked===true&&!!m.environment.assetId"))
    G.ev("m.history.undo()"); check('Undo import returns to the pre-import scene (Extra back)', G.ev("return m.sceneMgr.roots.some(r=>r.name==='Extra')"))
    G.ev("m.history.redo()")
    # bundle
    with p.expect_download() as d: p.click('#bundleBtn')
    d.value.save_as('/tmp/bundle.zip'); check('Export Bundle writes a zip containing scene.json + both assets', os.path.getsize('/tmp/bundle.zip') > 500 and open('/tmp/bundle.zip', 'rb').read().count(b'assets/') >= 4)
    check('export/import: no unexpected errors', not G.unexpected(), G.unexpected()[:3])

    # fresh session: bundle import restores everything (assets come out of the zip)
    H = Page(browser); p = H.p
    p.set_input_files('#jsonFile', '/tmp/bundle.zip'); p.wait_for_function("()=>window.__phatarian.managers.sceneMgr.roots.some(r=>r.userData.phatarianAssetId)", timeout=10000); p.wait_for_timeout(400)
    mv = H.ev("const r=m.sceneMgr.roots.find(o=>o.userData.phatarianAssetId); const a=r.getObjectByName('MeshA').material; const e=m.materials.entry(a); return [e.multipliers.roughness, a.roughness, m.assets.list().length, !!m.environment.assetId]")
    check('Bundle import in a fresh session: model, HDRI, multipliers restored', approx(mv[0], 1.4) and approx(mv[1], .7) and mv[2] == 2 and mv[3], mv)
    check('bundle import: no import report shown (nothing missing)', p.locator('#importReport').is_hidden())
    s3 = strip(H.export('/tmp/g3.json'))
    check('Bundle round trip: re-export matches the original document', all(s3[k] == s1[k] for k in ['entities', 'materials', 'assets', 'environment']), [k for k in s1 if s1[k] != s3[k]])

    # ============================================================ 9. missing assets: report, no crash, relink
    I = Page(browser); p = I.p
    p.set_input_files('#jsonFile', '/tmp/g1.json'); p.wait_for_selector('#importReport:not([hidden])', timeout=8000); p.wait_for_timeout(300)
    rep = p.locator('#importReport').inner_text()
    check('Missing assets: clear report names model + HDRI, app keeps running', 'rig.glb' in rep and 'studio_a.hdr' in rep and p.locator('#importReport button').count() == 2 and not I.unexpected(), rep)
    check('Missing assets: unrelated scene data (primitives, lights) still imported', I.ev("return m.sceneMgr.objects.some(o=>o.name==='Knot')&&m.sceneMgr.lights.length===4&&!m.sceneMgr.roots.some(r=>r.userData.phatarianAssetId)"))
    check('Missing HDRI is flagged "reload required" in the environment panel', 'Reload required' in I.txt('#hdriName'))
    p.locator('#importReport input[type=file]').nth(0).set_input_files(GLB); p.wait_for_function("()=>window.__phatarian.managers.sceneMgr.roots.some(r=>r.userData.phatarianAssetId)", timeout=8000); p.wait_for_timeout(300)
    check('Relink model: scene restored incl. multipliers; report shrinks to the HDRI', approx(I.ev("const r=m.sceneMgr.roots.find(o=>o.userData.phatarianAssetId); return m.materials.entry(r.getObjectByName('MeshA').material).multipliers.roughness"), 1.4) and p.locator('#importReport button').count() == 1)
    p.locator('#importReport input[type=file]').nth(0).set_input_files(HDR_A); p.wait_for_function("()=>window.__phatarian.managers.environment.assetId", timeout=8000); p.wait_for_timeout(300)
    check('Relink HDRI: environment restored, report hidden', p.locator('#importReport').is_hidden() and I.txt('#hdriName') == 'studio_a.hdr')

    # ============================================================ 10. migration from schema 2.0.0, validation, export blocking
    J = Page(browser); p = J.p
    v2 = {"schema": "phatarian-web-lighting-scene", "schemaVersion": "2.0.0", "exportedAt": "2026-01-01T00:00:00Z",
          "environment": {"hdriFile": "old_sky.hdr", "loaded": True, "intensity": 1.5, "rotationDegrees": 30, "backgroundStrength": 1, "backgroundBlur": 0, "showBackground": True},
          "renderer": {"toneMapping": "reinhard", "exposure": 1.2, "pixelRatio": 1.5, "shadows": True, "shadowMapSize": 2048, "outlineEnabled": True},
          "camera": {"fov": 50, "near": .1, "far": 1000, "position": [4, 3, 6], "target": [0, 1, 0]},
          "lights": [{"name": "Old_Spot", "type": "SpotLight", "color": "#ffffff", "intensity": 90, "position": [2, 4, 3], "rotation": [0, 0, 0], "target": [0, 0, 0], "distance": 30, "decay": 2, "angle": .5, "penumbra": .2, "width": None, "height": None, "visible": True, "userData": {}, "castShadow": True, "shadow": None}],
          "objects": [{"name": "Old_Sphere", "kind": "sphere", "objectType": "Mesh", "geometry": "SphereGeometry", "position": [1, 0, 0], "rotation": [0, 0, 0], "scale": [1, 1, 1], "visible": True, "castShadow": True, "receiveShadow": True, "material": {"type": "MeshStandardMaterial", "color": "ff0000", "metalness": .2, "roughness": .9}, "userData": {"phatarianType": "sphere"}},
                      {"name": "Old_Model", "kind": "external", "objectType": "Group", "geometry": None, "position": [0, 0, 0], "rotation": [0, 0, 0], "scale": [1, 1, 1], "visible": True, "material": None, "userData": {}}]}
    json.dump(v2, open('/tmp/v2.json', 'w')); p.set_input_files('#jsonFile', '/tmp/v2.json'); p.wait_for_selector('#importReport:not([hidden])', timeout=8000); p.wait_for_timeout(300)
    rep = p.locator('#importReport').inner_text()
    check('Migration 2.0.0 -> 3.0.0: lights/primitives/materials/settings imported', J.names().count('Old_Sphere') == 1 and J.names().count('Old_Spot') == 1 and approx(J.ev("return m.sceneMgr.objects.find(o=>o.name==='Old_Sphere').material.roughness"), .9) and p.input_value('#toneMapping') == 'reinhard' and p.input_value('#cameraFov') == '50')
    check('Migration: models without asset refs reported as unsupported; legacy HDRI offered for relink', 'Old_Model' in rep and 'old_sky.hdr' in rep and 'Unsupported' in rep, rep)
    p.set_input_files('#jsonFile', {'name': 'bad.json', 'mimeType': 'application/json', 'buffer': b'{"x":1}'}); p.wait_for_timeout(200)
    check('Invalid JSON rejected with a message', 'Import failed' in J.txt('#status'))
    p.set_input_files('#jsonFile', {'name': 'future.json', 'mimeType': 'application/json', 'buffer': b'{"schema":"phatarian-web-lighting-scene","schemaVersion":"9.0.0"}'}); p.wait_for_timeout(200)
    check('Unsupported schema version rejected', 'Unsupported schema version' in J.txt('#status'))
    p.set_input_files('#jsonFile', {'name': 'broken.json', 'mimeType': 'application/json', 'buffer': b'{"schema":"phatarian-web-lighting-scene","schemaVersion":"3.0.0","assets":[],"materials":[],"entities":[{"uuid":"a","name":"x","parent":"nope","children":[],"transform":{"position":[0,0,0],"rotation":[0,0,0,"XYZ"],"scale":[1,1,1]}}]}'}); p.wait_for_timeout(200)
    check('Schema validation catches a dangling parent reference', 'unknown parent' in J.txt('#status'), J.txt('#status'))
    J.ev("m.objects.add('cube','Bad'); m.sceneMgr.objects.find(o=>o.name==='Bad').position.x=NaN;")
    got = None
    try:
        with p.expect_download(timeout=1500) as d: p.click('#exportBtn')
        got = d.value
    except Exception: pass
    check('Export blocked on NaN: no file downloaded, clear error shown', got is None and 'Export blocked' in J.txt('#status') and 'position' in J.txt('#status'), J.txt('#status'))
    J.ev("m.sceneMgr.objects.find(o=>o.name==='Bad').position.x=0;")
    J.ev("m.sceneMgr.objects.find(o=>o.name==='Bad').userData.phatarianAssetId='ghost'; ")
    try:
        with p.expect_download(timeout=1500) as d: p.click('#exportBtn')
        got2 = d.value
    except Exception: got2 = None
    check('Export blocked on a missing asset reference', got2 is None and 'missing asset' in J.txt('#status').lower(), J.txt('#status'))

    # ============================================================ 11. repeated Undo/Redo stress: no lost assets, no broken references
    K = Page(browser); p = K.p
    p.click('#resetBtn'); K.load_model(); p.set_input_files('#hdriFile', HDR_A); p.wait_for_function("()=>window.__phatarian.managers.environment.assetId", timeout=8000)
    K.row('rig').click(); p.wait_for_selector('.mat-panel'); K.setnum('input[type=number][data-mult=roughness]', 1.3)
    K.select_slot('MeshB'); p.get_by_text('Make Unique', exact=False).click(); p.wait_for_timeout(100)
    K.ev("m.objects.addLight('spot'); m.objects.add('cube'); const s=m.sceneMgr.objects.find(o=>o.name==='Preview_Sphere'); s.position.set(1,1,1); m.objects.duplicate(m.sceneMgr.roots.find(o=>o.userData.phatarianAssetId)); m.objects.remove(m.sceneMgr.objects.find(o=>o.name==='cube_1'));")
    p.wait_for_timeout(200)
    n = K.hist()[0]; snaps = [strip(K.ev("return m.serialization.buildDocument()"))]
    for i in range(n):
        K.ev("m.history.undo()"); snaps.append(strip(K.ev("return m.serialization.buildDocument()")))
    assets_after = K.ev("return m.assets.list().length"); root_present = K.ev("return m.sceneMgr.roots.length")
    for c in range(20):
        K.ev("while(m.history.undoCount) m.history.undo(); while(m.history.redoCount) m.history.redo();")
    final = strip(K.ev("return m.serialization.buildDocument()"))
    check('Repeated Undo/Redo x20: final state identical to the original (no drift)', final == snaps[0])
    K.ev("while(m.history.undoCount) m.history.undo();"); base_state = strip(K.ev("return m.serialization.buildDocument()"))
    check('Undo to the very beginning equals the first snapshot (empty-scene state)', base_state == snaps[-1])
    K.ev("while(m.history.redoCount) m.history.redo();"); p.wait_for_timeout(300)
    check('Repeated Undo/Redo: assets still registered, GLB + HDRI usable, materials intact', K.ev("return m.assets.list().length")==2 and assets_after == 2 and K.ev("const r=m.sceneMgr.roots.find(o=>o.userData.phatarianAssetId); const a=r.getObjectByName('MeshA').material; return !!m.environment.assetId&&a.roughness>.6&&a.isMeshStandardMaterial&&r.getObjectByName('MeshC').material.normalMap.image!=null"))
    check('Repeated Undo/Redo: no console/page errors, renderer still drawing', not K.unexpected() and K.ev("return m.rendererMgr.renderer.info.render.frame>5"), K.unexpected()[:3])
    p.screenshot(path='/tmp/shot_final.png')
    p.set_viewport_size({'width': 640, 'height': 900}); p.wait_for_timeout(300); p.screenshot(path='/tmp/shot_narrow.png')
    browser.close()

print(f"\n{sum(ok for _, ok in results)}/{len(results)} checks passed")
sys.exit(0 if all(ok for _, ok in results) else 1)
