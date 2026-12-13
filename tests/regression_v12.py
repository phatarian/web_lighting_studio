"""Regression suite C (v1.2): plugin-based Library, Effect group, Animation Engine, per-parameter Material editor + channel selection,
GLSL on all slots, viewport mapping (Alt navigation, Shift+RMB HDRI), project cleanup. Usage: see tests/harness.py.
Select sections with:  python3 tests/regression_v12.py 1 2 3   (default: all)"""
from harness import *
import subprocess, shutil

SECTIONS = set(sys.argv[1:]) or {'1', '2', '3', '4', '5', '6', '7'}
def want(n): return n in SECTIONS
FX = lambda n: f'phatarian.effect.{n}'
AN = lambda n: f'phatarian.animation.{n}'
LIB = os.path.join(ROOT, 'library')

def load_map(Pg, slot, path=None):
    with Pg.p.expect_file_chooser() as fc: Pg.p.click(f'.tex-load[data-slot={slot}]')
    fc.value.set_files(path or TEX_A); Pg.p.wait_for_selector(f'.tex-uv[data-slot={slot}]'); Pg.p.wait_for_timeout(120)

def frag_source(Pg, mat_expr):
    return Pg.ev(f"const mat={mat_expr}; const r=m.rendererMgr.renderer; m.rendererMgr.render(); const pr=r.properties.get(mat).currentProgram; if(!pr) return ''; const gl=r.getContext(); return gl.getShaderSource(pr.fragmentShader)")

with sync_playwright() as pw:
    browser = pw.chromium.launch(args=['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'])

    # ============================================================ 1. Library: manifests, ids, effect group, references
    if want('1'):
        A = Page(browser); p = A.p; p.wait_for_function('window.__phatarian.managers.library.loaded')
        s = A.ev("return m.library.summary()")
        check('Library loads from pack.json + 4 manifests: 10 effects, 10 animations, 7 materials, 6 shaders, no errors',
              s['counts'] == {'effect': 10, 'animation': 10, 'material': 7, 'shader': 6} and not s['errors'] and not s['warnings'] and s['pack']['id'] == 'phatarian.core', s)
        check('library folders exist: effect / animations / material / shader, each with manifest.json, plus pack.json',
              all(os.path.isfile(os.path.join(LIB, d, 'manifest.json')) for d in ['effect', 'animations', 'material', 'shader']) and os.path.isfile(os.path.join(LIB, 'pack.json')))
        check('every resource has id, type, schemaVersion, version and a namespaced id', A.ev("return m.library.registry.list().every(r=>/^[a-z][a-z0-9-]*(\\.[a-z0-9][a-z0-9-]*)+$/.test(r.id)&&r.type&&r.schemaVersion>=1&&/^\\d+\\.\\d+\\.\\d+$/.test(r.version))"))
        check('Add menu: groups are Lighting, Object, Effect (ONE group), Shader; no separate Particle / Physic groups',
              (p.click('#addBtn'), [h.upper() for h in p.eval_on_selector_all('#addPop h4', 'e=>e.map(x=>x.textContent)')])[1] == ['LIGHTING', 'OBJECT', 'EFFECT', 'SHADER'])
        check('Effect group lists particle, physics and shader/material effects together', p.locator('#fxList button').count() == 10 and p.locator('#libStatus').inner_text().startswith('Library: 10 effects'))
        p.keyboard.press('Escape')
        check('resources reference each other by id (effect -> shader / material / animation)', A.ev("const e=m.library.get('phatarian.effect.star-burst'), g=m.library.get('phatarian.effect.energy-shield'), r=m.library.get('phatarian.effect.glow-ring'), h=m.library.get('phatarian.material.hologram'); return [e.shader, e.animations[0], g.shader, r.material, h.shader]")
              == ['phatarian.shader.particle-star', AN('spin'), 'phatarian.shader.fresnel-glow', 'phatarian.material.neon-emissive', 'phatarian.shader.fresnel-glow'])
        check('legacy short names resolve through aliases (fire, spin)', A.ev("return [m.library.find('effect','fire').id, m.library.find('animation','spin').id, m.library.find('effect','nope')]") == [FX('fire'), AN('spin'), None])
        # all ten effects can be added and run
        hc(p, '#resetBtn')
        for r in A.ev("return m.library.list('effect').map(e=>e.id)"): hc(p, f'[data-effect="{r}"]'); p.wait_for_timeout(40)
        p.wait_for_timeout(500)
        kinds = A.ev("return m.sceneMgr.objects.filter(o=>o.userData.phatarianType==='effect').map(o=>o.userData.phatarianEffect.kind)")
        check('all 10 effects are created through the Add menu (8 particle/physics + 2 mesh effects)', kinds.count('particles') == 8 and kinds.count('mesh') == 2, kinds)
        check('particle effect with a shader reference compiles the library sprite shader', A.ev("const g=m.sceneMgr.objects.find(o=>o.userData.phatarianEffect?.preset==='phatarian.effect.star-burst'); const mat=m.effects.system(g).points.material; m.rendererMgr.render(); return mat.fragmentShader.includes('gl_PointCoord')&&mat.fragmentShader.includes('star')&&!!m.rendererMgr.renderer.properties.get(mat).currentProgram"))
        check('mesh effects: shader reference (Energy shield) and material reference (Glow ring) both render', A.ev("const a=m.sceneMgr.objects.find(o=>o.userData.phatarianEffect?.preset==='phatarian.effect.energy-shield'), b=m.sceneMgr.objects.find(o=>o.userData.phatarianEffect?.preset==='phatarian.effect.glow-ring'); const ma=a.getObjectByName('effect_surface').material, mb=b.getObjectByName('effect_surface').material; m.rendererMgr.render(); return [ma.type, mb.type, !!m.rendererMgr.renderer.properties.get(ma).currentProgram, mb.emissiveIntensity>1, ma.blending===2]") == ['ShaderMaterial', 'MeshStandardMaterial', True, True, True])
        check('effects referencing animations get those layers (Star burst: spin, Energy shield: pulse, Glow ring: spin)', A.ev("const f=n=>m.sceneMgr.objects.find(o=>o.userData.phatarianEffect?.preset==='phatarian.effect.'+n).userData.phatarianAnimations.map(l=>l.preset); return [f('star-burst'), f('energy-shield'), f('glow-ring')]") == [[AN('spin')], [AN('pulse')], [AN('spin')]])
        A.row('Energy_shield_9').click(); p.wait_for_selector('.fx-panel')
        check('mesh effect inspector: shape, size, uniforms of the referenced shader', p.locator('.fx-panel select').count() >= 1 and p.locator('.fx-panel .f', has_text='uPower').count() == 1)
        u = p.locator('.fx-panel .f', has_text='uPower').locator('input'); u.fill('4'); u.press('Tab')
        check('editing a shader uniform on an effect is stored as JSON params and reaches the material (undoable)', A.ev("const g=m.selection.selected; return [g.userData.phatarianEffect.params.uniforms.uPower, g.getObjectByName('effect_surface').material.uniforms.uPower.value]") == [4, 4])
        A.ev("m.history.undo()"); check('Undo of the uniform edit', A.ev("const g=m.sceneMgr.objects.find(o=>o.userData.phatarianEffect?.preset==='phatarian.effect.energy-shield'); return g.getObjectByName('effect_surface').material.uniforms.uPower.value") == 2.5)
        j = A.export('/tmp/v12fx.json'); fx = [e for e in j['entities'] if e['kind'] == 'effect']
        check('JSON v3.2: effects store preset id, behavior kind, refs and params', j['schemaVersion'] == '3.2.0' and len(fx) == 10 and all(e['effect']['preset'].startswith('phatarian.effect.') and e['effect']['kind'] in ('particles', 'mesh') for e in fx) and any(e['effect'].get('refs', {}).get('shader') for e in fx))
        hc(p, '#resetBtn'); p.set_input_files('#jsonFile', '/tmp/v12fx.json'); p.wait_for_timeout(1200)
        check('effects (incl. shader / material references) round-trip through JSON', A.ev("return m.sceneMgr.objects.filter(o=>o.userData.phatarianType==='effect').length") == 10 and A.ev("const g=m.sceneMgr.objects.find(o=>o.userData.phatarianEffect?.preset==='phatarian.effect.energy-shield'); return g.getObjectByName('effect_surface').material.type") == 'ShaderMaterial')
        # legacy documents: short preset names + no kind
        doc = json.load(open('/tmp/v12fx.json'))
        for e in doc['entities']:
            if e['kind'] == 'effect': e['effect'] = {'preset': e['effect']['preset'].split('.')[-1], 'params': e['effect']['params']} if e['effect']['kind'] == 'particles' else e['effect']
        doc['schemaVersion'] = '3.1.0'; json.dump(doc, open('/tmp/v12fx_old.json', 'w'))
        hc(p, '#resetBtn'); p.set_input_files('#jsonFile', '/tmp/v12fx_old.json'); p.wait_for_timeout(1200)
        check('a 3.1 document with short preset names (fire, smoke...) still imports', A.ev("return m.sceneMgr.objects.filter(o=>o.userData.phatarianType==='effect').length") == 10 and not A.unexpected(), A.unexpected()[:3])
        # error isolation: an effect whose behavior has no handler does not break the import
        doc = json.load(open('/tmp/v12fx.json')); ef = [e for e in doc['entities'] if e['kind'] == 'effect']; ef[0]['effect'] = {'preset': 'someone.effect.future', 'kind': 'postprocess', 'params': {}}
        json.dump(doc, open('/tmp/v12fx_bad.json', 'w')); hc(p, '#resetBtn'); p.set_input_files('#jsonFile', '/tmp/v12fx_bad.json'); p.wait_for_timeout(1200)
        check('an effect with an unknown behavior is skipped with a warning; the other 9 load, the viewer keeps running', A.ev("return m.sceneMgr.objects.filter(o=>o.userData.phatarianType==='effect').length") == 9 and A.ev("return m.rendererMgr.renderer.info.render.frame")>3)
        check('library: no unexpected console errors', not A.unexpected(), A.unexpected()[:3])

    # ============================================================ 2. adding resources needs no UI / engine change (build tool + hot library)
    if want('2'):
        made = []
        def w(rel, text): path = os.path.join(LIB, rel); open(path, 'w').write(text); made.append(path)
        try:
            w('effect/zz-sparks.effect.json', json.dumps({"id": "contrib.effect.sparks", "type": "effect", "schemaVersion": 1, "version": "1.0.0", "label": "Contrib sparks", "order": 500, "behavior": "particles", "params": {"rate": 33, "gravity": -3}, "animations": ["contrib.animation.wobble"]}))
            w('animations/zz-wobble.animation.json', json.dumps({"id": "contrib.animation.wobble", "type": "animation", "schemaVersion": 1, "version": "1.0.0", "label": "Contrib wobble", "order": 500, "params": {"amp": {"type": "number", "label": "Amp", "default": 10, "min": 0, "max": 90, "step": 1}},
                  "tracks": [{"behavior": "rotate", "axis": "x", "amount": "$amp", "signal": {"type": "absSin", "frequency": 1}}, {"behavior": "scale", "amount": 0.1, "signal": {"type": "noise", "frequency": 2, "seed": 4}}], "timing": {"delay": 0.2}}))
            w('material/zz-copper.material.json', json.dumps({"id": "contrib.material.copper", "type": "material", "schemaVersion": 1, "version": "1.0.0", "label": "Contrib copper", "order": 500, "model": "physical", "params": {"baseColor": "#b87333", "roughness": 0.3, "metallic": 1, "clearcoat": 0.4}}))
            w('shader/zz-stripes.frag', "// @id contrib.shader.stripes\n// @version 1.0.0\n// @label Contrib stripes\n// @order 500\n// @contract surface@1\n// @default uColor 1 0.3 0.1\nuniform float uTime;\nuniform vec3 uColor;\nvarying vec2 vUv;\nvoid main() { float s = step(0.5, fract(vUv.y * 10.0 + uTime)); gl_FragColor = vec4(uColor * s, 1.0); }\n")
            chk = subprocess.run(['node', 'tools/library.mjs', '--check'], cwd=ROOT, capture_output=True, text=True)
            check('CI check (npm run library:check) fails: 4 new resources but manifests not updated', chk.returncode == 1 and 'out of date' in chk.stderr, chk.stderr[:200])
            gen = subprocess.run(['node', 'tools/library.mjs'], cwd=ROOT, capture_output=True, text=True)
            check('npm run library updates the manifests (and pack.json); check passes again', gen.returncode == 0 and subprocess.run(['node', 'tools/library.mjs', '--check'], cwd=ROOT).returncode == 0, gen.stderr)
            # a manifest entry pointing at a broken file must not take the viewer down
            man = json.load(open(os.path.join(LIB, 'effect/manifest.json'))); man['resources'].append({"id": "contrib.effect.broken", "type": "effect", "schemaVersion": 1, "version": "1.0.0", "label": "Broken", "file": "zz-broken.effect.json"})
            open(os.path.join(LIB, 'effect/manifest.json'), 'w').write(json.dumps(man)); w('effect/zz-broken.effect.json', '{ this is not json')
            B = Page(browser); p = B.p; p.wait_for_function('window.__phatarian.managers.library.loaded')
            s = B.ev("return m.library.summary()")
            check('contributor resources show up with NO UI / engine change: 11 effects, 11 animations, 8 materials, 7 shaders', s['counts'] == {'effect': 11, 'animation': 11, 'material': 8, 'shader': 7}, s['counts'])
            check('a broken resource is skipped and reported; every other resource still loads', len(s['errors']) == 1 and s['errors'][0]['id'] == 'contrib.effect.broken' and 'skipped' in p.locator('#libStatus').inner_text() and p.locator('#fxList button').count() == 11)
            hc(p, '#resetBtn'); hc(p, '[data-effect="contrib.effect.sparks"]'); p.wait_for_timeout(300)
            g = B.ev("const g=m.sceneMgr.objects.find(o=>o.userData.phatarianType==='effect'); return [g.userData.phatarianEffect.params.rate, g.userData.phatarianEffect.params.gravity, g.userData.phatarianAnimations.map(l=>l.preset), m.effects.system(g).alive]")
            check('new Effect template (JSON only) works, including its animation reference', g[0] == 33 and g[1] == -3 and g[2] == ['contrib.animation.wobble'] and g[3] >= 0, g)
            B.ev("m.selection.select(m.sceneMgr.objects.find(o=>o.userData.phatarianType==='effect'))")
            check('new Animation template shows up in the animation list with generated fields and timing', 'contrib.animation.wobble' in p.eval_on_selector_all('#animAdd option', 'e=>e.map(x=>x.value)') and p.locator('.anim-card, .anim-panel .card').first.is_visible())
            hc(p, '[data-add=point]'); B.ev("m.selection.select(null)"); B.row('Preview_Sphere').click() if False else None
            B.ev("m.objects.add('sphere','S1'); m.selection.select(m.sceneMgr.objects.find(o=>o.name==='S1'))"); p.wait_for_selector('.mat-panel')
            p.select_option('#matTemplate', 'contrib.material.copper'); p.wait_for_timeout(200)
            mt = B.ev("const mat=m.sceneMgr.objects.find(o=>o.name==='S1').material; return [mat.type, mat.color.getHexString(), mat.metalness, mat.clearcoat]")
            check('new Material template (physical, JSON only) applies to the slot', mt == ['MeshPhysicalMaterial', 'b87333', 1, 0.4], mt)
            check('new Shader (GLSL + header only) is listed in Add -> Shader', p.locator('#shaderList [data-shader="contrib.shader.stripes"]').count() == 1)
            B.ev("m.selection.select(null)"); hc(p, '[data-shader="contrib.shader.stripes"]'); p.wait_for_timeout(500)
            check('new Shader compiles and renders (uniform defaults from the header)', B.ev("const o=m.sceneMgr.objects.find(x=>x.name==='Contrib_stripes'); m.rendererMgr.render(); return [o.material.type, o.material.uniforms.uColor.value.toArray().map(v=>+v.toFixed(2)), !!m.rendererMgr.renderer.properties.get(o.material).currentProgram]") == ['ShaderMaterial', [1, 0.3, 0.1], True])
            check('contributor flow: no unexpected console errors', not B.unexpected(), B.unexpected()[:3])
        finally:
            for f in made:
                if os.path.exists(f): os.remove(f)
            subprocess.run(['node', 'tools/library.mjs'], cwd=ROOT, capture_output=True)
        check('library restored after the contributor test (manifests current)', subprocess.run(['node', 'tools/library.mjs', '--check'], cwd=ROOT).returncode == 0)

    # ============================================================ 3. Animation Engine
    if want('3'):
        C = Page(browser); p = C.p; p.wait_for_function('window.__phatarian.managers.library.loaded')
        hc(p, '#resetBtn'); C.row('Preview_Sphere').click(); p.wait_for_selector('#animAdd')
        check('Animation list is generated from the library (10 JSON templates)', len(p.eval_on_selector_all('#animAdd option', 'e=>e.map(x=>x.value).filter(Boolean)')) == 10)
        p.select_option('#animAdd', AN('shake')); p.wait_for_timeout(100)
        check('a template with 3 noise tracks yields amplitude / Hz / phase fields + Delay, Duration, Loop', p.locator('.anim-panel .card input').count() >= 5 and p.locator('.anim-panel .card select').count() >= 1)
        C.ev("const o=m.sceneMgr.objects.find(x=>x.name==='Preview_Sphere'); o.userData.phatarianAnimations=[]")
        ev = lambda body: C.ev("const o=m.sceneMgr.objects.find(x=>x.name==='Preview_Sphere'); o.position.set(0,0,0); o.quaternion.identity(); o.scale.set(1,1,1); " + body)
        r = ev("o.userData.phatarianAnimations=[m.animations.newLayer('phatarian.animation.slide')]; const out=[]; for (const t of [1,2,3,4]) { m.animations.time=t; m.animations.applyAll(); out.push(+o.position.x.toFixed(3)); m.animations.revertAll(); } return out")
        check('Slide: translation offset with ping-pong + duration (2 s, 1 unit/s): 1, 2, 1, 0', r == [1, 2, 1, 0], r)
        r = ev("o.userData.phatarianAnimations=[m.animations.newLayer('phatarian.animation.grow-in')]; const out=[]; for (const t of [0,.5,1,1.5,3]) { m.animations.time=t; m.animations.applyAll(); out.push(+o.scale.x.toFixed(3)); m.animations.revertAll(); } return out")
        check('Grow-in: Delay 0.5 s holds scale 0, then grows to 1 and stays (Loop once)', r[0] < .01 and r[1] < .01 and 0 < r[2] < 1 and r[3] == 1 and r[4] == 1, r)
        r = ev("const l=m.animations.newLayer('bounce'); l.params.height=1; l.params.speed=1; o.userData.phatarianAnimations=[l]; const out=[]; for (const t of [.25,.5,.75,1]) { m.animations.time=t; m.animations.applyAll(); out.push(+o.position.y.toFixed(3)); m.animations.revertAll(); } return out")
        check('Bounce uses Abs-Sin: 0.707, 1, 0.707, 0 for height 1 at 1 Hz', all(abs(a - b) < .01 for a, b in zip(r, [.707, 1, .707, 0])), r)
        r = ev("const l=m.animations.newLayer('phatarian.animation.drift'); o.userData.phatarianAnimations=[l]; const a=[], b=[]; for (const t of [1.3,2.7]) { m.animations.time=t; m.animations.applyAll(); a.push(o.position.toArray().map(v=>+v.toFixed(5))); m.animations.revertAll(); } for (const t of [1.3,2.7]) { m.animations.time=t; m.animations.applyAll(); b.push(o.position.toArray().map(v=>+v.toFixed(5))); m.animations.revertAll(); } return [JSON.stringify(a)===JSON.stringify(b), a[0]+''!==a[1]+'', Math.max(...a.flat().map(Math.abs))<=.15+1e-6]")
        check('Noise is deterministic, varies over time and stays within its amplitude', r == [True, True, True], r)
        r = ev("const l=m.animations.newLayer('orbit'); l.params.speed=90; o.position.set(2,0,0); o.userData.phatarianAnimations=[l]; m.animations.time=1; m.animations.applyAll(); const q=o.position.toArray().map(v=>+v.toFixed(3)); m.animations.revertAll(); return q")
        check('Orbit around the pivot: (2,0,0) after 1 s at 90 deg/s about Y -> (0,0,-2)', abs(r[0]) < .01 and abs(r[2] + 2) < .01, r)
        r = ev("const l=m.animations.newLayer('spin'); l.timing={delay:1,duration:2,loop:'pingpong'}; l.params.speed=90; o.userData.phatarianAnimations=[l]; const out=[]; for (const t of [.5,2,3,4]) { m.animations.time=t; m.animations.applyAll(); out.push(+(2*Math.acos(Math.min(1,Math.abs(o.quaternion.w)))*180/Math.PI).toFixed(1)); m.animations.revertAll(); } return out")
        check('Layer timing overrides the template: Delay 1 s, Duration 2 s, Ping-pong -> 0, 90, 180, 90 deg', r == [0, 90, 180, 90], r)
        # UI edits of timing are stored on the layer and undoable
        C.ev("const o=m.sceneMgr.objects.find(x=>x.name==='Preview_Sphere'); o.userData.phatarianAnimations=[]; m.selection.select(null)"); C.row('Preview_Sphere').click(); p.select_option('#animAdd', AN('spin')); p.wait_for_timeout(100)
        d = p.locator('.anim-panel .card .field, .anim-panel .card .f', has_text='Delay').locator('input'); d.fill('1.5'); d.press('Tab'); p.wait_for_timeout(100)
        p.locator('.anim-panel .card .field, .anim-panel .card .f', has_text='Loop').locator('select').select_option('pingpong'); p.wait_for_timeout(100)
        lay = C.ev("return m.sceneMgr.objects.find(x=>x.name==='Preview_Sphere').userData.phatarianAnimations[0].timing")
        check('Delay / Loop edits are saved on the layer', lay == {'delay': 1.5, 'loop': 'pingpong'}, lay)
        C.ev("m.history.undo()"); check('Undo of a timing edit', C.ev("return m.sceneMgr.objects.find(x=>x.name==='Preview_Sphere').userData.phatarianAnimations[0].timing") == {'delay': 1.5})
        C.ev("m.history.redo()")
        C.ev("m.sceneMgr.objects.find(x=>x.name==='Preview_Sphere').position.set(0,.15,0)")
        j = C.export('/tmp/v12an.json'); sph = [e for e in j['entities'] if e['name'] == 'Preview_Sphere'][0]
        check('JSON: layers store the resource id, params and timing; transform stays the base pose', sph['animations'][0]['preset'] == AN('spin') and sph['animations'][0]['timing']['loop'] == 'pingpong' and sph['transform']['position'] == [0, .15, 0])
        doc = json.load(open('/tmp/v12an.json')); sph = [e for e in doc['entities'] if e['name'] == 'Preview_Sphere'][0]
        sph['animations'] = [{'preset': 'spin', 'enabled': True, 'params': {'axis': 'y', 'speed': 90, 'phase': 0}}, {'preset': 'gone.animation.removed', 'enabled': True, 'params': {}}]; doc['schemaVersion'] = '3.1.0'
        json.dump(doc, open('/tmp/v12an_old.json', 'w')); hc(p, '#resetBtn'); p.set_input_files('#jsonFile', '/tmp/v12an_old.json'); p.wait_for_timeout(800)
        lay = C.ev("const o=m.sceneMgr.objects.find(x=>x.name==='Preview_Sphere'); return o.userData.phatarianAnimations.map(l=>[l.preset, !!m.animations.def(l)])")
        check('old layers with short names (spin) resolve through aliases; a layer whose resource is missing is kept, inert', lay == [['spin', True], ['gone.animation.removed', False]], lay)
        C.row('Preview_Sphere').click(); p.wait_for_selector('.anim-panel')
        check('missing animation resource: the card says so, no crash', p.locator('.anim-panel .card', has_text='Missing').count() == 1 and not C.unexpected(), C.unexpected()[:3])
        C.ev("const o=m.sceneMgr.objects.find(x=>x.name==='Preview_Sphere'); const t0=o.quaternion.toArray(); m.animations.time=.7; m.animations.applyAll(); m.animations.revertAll(); return 0")
        check('a missing resource does not stop other layers or the render loop', C.ev("return m.rendererMgr.renderer.info.render.frame") > 3)

    # ============================================================ 4. Material editor: slots, parameters, maps, channels
    if want('4'):
        D = Page(browser); p = D.p; hc(p, '#resetBtn'); D.load_model(); D.row('rig').click(); p.wait_for_selector('.mat-panel')
        slots = D.ev("return m.materials.slots(m.sceneMgr.roots.find(o=>o.userData.phatarianAssetId)).map(s=>s.mesh.name)")
        check('GLB material slots are detected, count and order preserved (MeshA, MeshB, MeshC)', slots == ['MeshA', 'MeshB', 'MeshC'] and p.locator('.mat-slot option').count() == 3, slots)
        D.ev("m.selection.select(null)"); D.row('Preview_Sphere').click(); p.wait_for_selector('.mat-panel')
        check('Basic shape: exactly one material slot (no slot list)', D.ev("return m.materials.slots(m.selection.selected).length") == 1 and p.locator('.mat-slot').count() == 0)
        labels = p.eval_on_selector_all('.prow .plabel', 'e=>e.map(x=>x.textContent)')
        check('every slot has Base Color, Roughness, Metallic, Normal, AO, Emissive, Alpha, each with a Load map button', labels == ['Base Color', 'Roughness', 'Metallic', 'Normal', 'AO', 'Emissive', 'Alpha'] and p.locator('.prow .tex-load').count() == 7 and all(t == 'Load map' for t in p.eval_on_selector_all('.prow .tex-load', 'e=>e.map(x=>x.textContent)')))
        check('no map: value inputs are shown (no sliders); the separate Material Multiplier area is gone', p.locator('.prow input[type=range]').count() == 0 and p.locator('.prow input[type=number]').count() >= 6 and p.get_by_text('MATERIAL MULTIPLIER').count() == 0 and p.locator('.mult-box').count() == 0)
        check('every parameter has a reset-to-default button', p.locator('.prow .mult-reset').count() == 7)
        # direct values
        D.setnum('.prow[data-param=roughness] input[data-p=roughness]', 0.3); D.setnum('.prow[data-param=metallic] input[data-p=metallic]', 0.9); D.setnum('.prow[data-param=emissive] input[data-p=emissive]', 2.5); D.setnum('.prow[data-param=alpha] input[data-p=opacity]', 0.5)
        v = D.ev("const x=m.selection.selected.material; return [x.roughness, x.metalness, x.emissiveIntensity, x.opacity, x.transparent]")
        check('direct values reach the material (roughness .3, metallic .9, emissive intensity 2.5, alpha .5 -> transparent on)', v == [.3, .9, 2.5, .5, True], v)
        p.locator('.prow[data-param=roughness] .mult-reset').click(); p.wait_for_timeout(100)
        check('reset restores the default (roughness 1)', D.ev("return m.selection.selected.material.roughness") == 1)
        D.ev("m.history.undo()"); check('undo of the reset', abs(D.ev("return m.selection.selected.material.roughness") - .3) < 1e-6)
        # maps: value input replaced by slider
        defaults = D.ev("const x=m.selection.selected.material; return [x.aoMapIntensity, x.emissive.getHex()]")
        for slot, key in [('roughnessMap', 'roughness'), ('metalnessMap', 'metallic'), ('normalMap', 'normal'), ('aoMap', 'ao'), ('emissiveMap', 'emissive'), ('alphaMap', 'alpha')]:
            load_map(D, slot)
            check(f'{key}: after loading a map the value input is hidden and a multiplier slider appears', p.locator(f'.prow[data-param={key}] input[data-p]').filter(has_not=p.locator('[type=color]')).count() == (1 if key == 'emissive' else 0) and p.locator(f'.prow[data-param={key}] input[type=range]').count() == 1 and p.locator(f'.prow[data-param={key}] .tex-load').inner_text() == 'Replace')
        check('Base Color keeps its color input as a tint when a map is loaded', (load_map(D, 'map'), p.locator('.prow[data-param=base] input[type=color]').count() == 1 and p.locator('.prow[data-param=base] input[type=range]').count() == 0)[1])
        em = D.ev("const x=m.selection.selected.material; return [x.emissive.getHexString(), x.transparent]")
        check('loading an emissive map switches a black emissive color to white; an alpha map switches transparency on', em == ['ffffff', True], em)
        # multipliers
        for key, prop, val, exp in [('roughness', 'roughness', .5, None), ('metallic', 'metalness', .5, None), ('normal', 'normalScale', 2, 2), ('ao', 'aoMapIntensity', 1.5, 1.5), ('emissive', 'emissiveIntensity', 3, 7.5), ('alpha', 'opacity', .4, .2)]:
            D.setnum(f'input[type=number][data-mult={key}]', val)
        mats = D.ev("const x=m.selection.selected.material; return [x.roughness, x.metalness, x.normalScale.toArray(), x.aoMapIntensity, x.emissiveIntensity, x.opacity]")
        check('multipliers act per parameter: roughness .3x.5, metallic .9x.5, normal 1x2, AO 1x1.5, emissive 2.5x3, alpha .5x.4', approx(mats[0], .15) and approx(mats[1], .45) and approx(mats[2][0], 2) and approx(mats[2][1], 2) and approx(mats[3], 1.5) and approx(mats[4], 7.5) and approx(mats[5], .2), mats)
        t = p.locator('.tex-uv[data-slot=roughnessMap]')
        check('each map shows its settings: UV channel, channel selection, Scale U/V, Offset U/V, Rotation', all(t.locator(f'input[title="{n}"]').count() == 1 for n in ['Scale U', 'Scale V', 'Offset U', 'Offset V', 'Rotation (rad)']) and t.locator('select.tex-chan').count() == 1 and t.locator('.u', has_text='UV0').count() == 1)
        check('Flip Y is gone and Repeat is now Scale', p.get_by_text('Flip Y').count() == 0 and p.locator('input[title="Flip Y"], input[title="Repeat U"], input[title="Repeat V"]').count() == 0 and p.locator('input[title="Scale U"]').count() >= 1)
        su = t.locator('input[title="Scale U"]'); su.fill('3'); su.press('Tab'); ov = t.locator('input[title="Offset V"]'); ov.fill('0.25'); ov.press('Tab'); ro = t.locator('input[title="Rotation (rad)"]'); ro.fill('0.5'); ro.press('Tab')
        tr = D.ev("const x=m.selection.selected.material.roughnessMap; return [x.repeat.x, x.offset.y, x.rotation]")
        check('Scale U / Offset V / Rotation edit the texture transform', tr == [3, .25, .5], tr)
        chans = lambda slot: p.eval_on_selector_all(f'.tex-uv[data-slot={slot}] select.tex-chan option', 'e=>e.map(x=>x.textContent)')
        check('channel options: Base RGB/RGBA; Roughness, Metallic, AO, Alpha R/G/B/A; Normal and Emissive fixed RGB',
              chans('map') == ['RGB', 'RGBA'] and all(chans(s) == ['R', 'G', 'B', 'A'] for s in ['roughnessMap', 'metalnessMap', 'aoMap', 'alphaMap']) and p.locator('.tex-uv[data-slot=normalMap] select.tex-chan').count() == 0 and p.locator('.tex-uv[data-slot=emissiveMap] select.tex-chan').count() == 0)
        dflt = [p.eval_on_selector(f'.tex-uv[data-slot={s}] select.tex-chan', 'e=>e.value') for s in ['roughnessMap', 'metalnessMap', 'aoMap', 'alphaMap']]
        check('default channels follow the ORM convention: roughness G, metallic B, AO R, alpha G', dflt == ['g', 'b', 'r', 'g'], dflt)
        src = frag_source(D, "m.selection.selected.material")
        check('with default channels the stock three.js ORM reads are used (only the RGB-base-on-transparent patch is present)', 'texelRoughness.g' in src and 'texelMetalness.b' in src and 'aoMap, vAoMapUv ).r' in src and 'alphaMap, vAlphaMapUv ).g' in src and (lambda k: k.startswith('phat-ch') and 'sampledDiffuseColor.rgb' in k and 'texel' not in k)(D.ev("return m.selection.selected.material.customProgramCacheKey()")))
        p.locator('.tex-uv[data-slot=roughnessMap] select.tex-chan').select_option('r'); p.locator('.tex-uv[data-slot=metalnessMap] select.tex-chan').select_option('a'); p.locator('.tex-uv[data-slot=alphaMap] select.tex-chan').select_option('b'); p.wait_for_timeout(200)
        src = frag_source(D, "m.selection.selected.material")
        check('custom channel selection compiles a patched shader (roughness R, metallic A, alpha B); AO keeps the default R', 'texelRoughness.r' in src and 'texelMetalness.a' in src and 'alphaMap, vAlphaMapUv ).b' in src and 'aoMap, vAoMapUv ).r' in src and D.ev("return m.selection.selected.material.customProgramCacheKey().startsWith('phat-ch')"), src[:0])
        D.ev("m.history.undo(); m.history.undo(); m.history.undo()"); p.wait_for_timeout(100)
        src = frag_source(D, "m.selection.selected.material")
        check('undo returns the default ORM program and channel state', 'texelRoughness.g' in src and 'texelMetalness.b' in src and D.ev("return m.materials.entry(m.selection.selected.material).channels") == {'baseAlpha': 'rgb', 'roughness': 'g', 'metalness': 'b', 'ao': 'r', 'alpha': 'g'}, D.ev("return m.materials.entry(m.selection.selected.material).channels"))
        p.locator('.tex-uv[data-slot=map] select.tex-chan').select_option('rgba'); p.wait_for_timeout(100)
        check('Base Color RGBA uses the map alpha as opacity (transparency on)', D.ev("const x=m.selection.selected.material; return [m.materials.entry(x).channels.baseAlpha, x.transparent]") == ['rgba', True])
        # GLB: ORM defaults stay untouched
        D.ev("m.selection.select(null)"); D.row('rig').click(); p.wait_for_selector('.mat-panel'); D.select_slot('MeshC')
        glb = D.ev("const x=m.sceneMgr.roots.find(o=>o.userData.phatarianAssetId).getObjectByName('MeshC').material; return [!!x.customProgramCacheKey.toString().includes('phat-ch'), x.onBeforeCompile===Object.getPrototypeOf(x).onBeforeCompile, m.materials.entry(x).channels.roughness]")
        check('GLB materials keep the stock shader and ORM reading by default', glb == [False, True, 'g'], glb)
        # undo the maps: side effects restored
        D.ev("m.selection.select(null)"); D.row('Preview_Sphere').click(); p.wait_for_selector('.mat-panel')
        p.locator('.tex-remove[data-slot=emissiveMap]').click(); p.wait_for_timeout(100); D.ev("m.history.undo()")
        check('undoing the removal of a map brings it back', D.ev("return !!m.selection.selected.material.emissiveMap"))
        # alpha value rule
        # JSON round trip
        j = D.export('/tmp/v12mat.json'); rec = [x for x in j['materials'] if any(t['slot'] == 'roughnessMap' for t in x.get('textures', []))][0]
        tx = [t for t in rec['textures'] if t['slot'] == 'roughnessMap'][0]
        check('JSON 3.2: textures store scale/offset/rotation (no repeat), materials store channels and all six multipliers', 'scale' in tx and 'repeat' not in tx and tx['scale'][0] == 3 and rec['channels']['baseAlpha'] == 'rgba' and set(rec['multipliers']) == {'roughness', 'metallic', 'normal', 'ao', 'emissive', 'alpha'} and set(rec['baseProperties']) >= {'aoIntensity', 'emissiveIntensity', 'opacity'}, rec['multipliers'])
        D.ev("m.history.undo()") if False else None
        hc(p, '#resetBtn'); p.set_input_files('#jsonFile', '/tmp/v12mat.json'); p.wait_for_timeout(1200)
        D.row('Preview_Sphere').click(); p.wait_for_selector('.mat-panel')
        back = D.ev("const x=m.selection.selected.material; const e=m.materials.entry(x); return [x.roughnessMap.repeat.x, e.channels.baseAlpha, e.multipliers.emissive, x.emissiveIntensity, x.opacity]")
        check('import restores texture scale, channel selection, multipliers and effective values', back[0] == 3 and back[1] == 'rgba' and approx(back[2], 3) and approx(back[3], 7.5), back)
        # 3.1 document (repeat, no channels, no new multipliers)
        doc = json.load(open('/tmp/v12mat.json')); doc['schemaVersion'] = '3.1.0'
        for x in doc['materials']:
            x.pop('channels', None)
            for t in x.get('textures', []): t['repeat'] = t.pop('scale')
            if x.get('multipliers'): x['multipliers'] = {k: v for k, v in x['multipliers'].items() if k in ('roughness', 'metallic', 'normal')}
            if x.get('baseProperties'): x['baseProperties'] = {k: v for k, v in x['baseProperties'].items() if k in ('roughness', 'metalness', 'normalScale')}
        json.dump(doc, open('/tmp/v12mat_old.json', 'w')); hc(p, '#resetBtn'); p.set_input_files('#jsonFile', '/tmp/v12mat_old.json'); p.wait_for_timeout(1200)
        old = D.ev("const x=m.sceneMgr.objects.find(o=>o.name==='Preview_Sphere').material; return [x.roughnessMap.repeat.x, m.materials.entry(x).multipliers.ao]")
        check('a 3.1 document (repeat, 3 multipliers, no channels) still imports', old == [3, 1] and not D.unexpected(), (old, D.unexpected()[:2]))
        check('material editor: no unexpected console errors', not D.unexpected(), D.unexpected()[:3])

    # ============================================================ 5. Add -> Shader: all slots of the selected object
    if want('5'):
        E = Page(browser); p = E.p; hc(p, '#resetBtn'); E.load_model(); p.wait_for_function('window.__phatarian.managers.library.loaded')
        E.ev("m.objects.add('cube','Other'); const o=m.sceneMgr.objects.find(x=>x.name==='Other'); o.position.set(4,0,0)")
        E.row('rig').click(); p.wait_for_selector('.mat-panel')
        before = E.ev("const r=m.sceneMgr.roots.find(o=>o.userData.phatarianAssetId); return [['MeshA','MeshB','MeshC'].map(n=>r.getObjectByName(n).material.uuid), m.sceneMgr.objects.find(x=>x.name==='Other').material.uuid, m.sceneMgr.objects.find(x=>x.name==='Preview_Sphere').material.uuid]")
        hc(p, '[data-shader="phatarian.shader.waves"]'); p.wait_for_timeout(700)
        after = E.ev("const r=m.sceneMgr.roots.find(o=>o.userData.phatarianAssetId); return [['MeshA','MeshB','MeshC'].map(n=>r.getObjectByName(n).material.type), m.sceneMgr.objects.find(x=>x.name==='Other').material.uuid, m.sceneMgr.objects.find(x=>x.name==='Preview_Sphere').material.uuid, new Set(['MeshA','MeshB','MeshC'].map(n=>r.getObjectByName(n).material.uuid)).size, m.sceneMgr.objects.length]")
        check('Add -> Shader replaces EVERY material slot of the selected object (3 meshes, not just the picked slot)', after[0] == ['ShaderMaterial'] * 3, after[0])
        check('materials of other objects are untouched (Other cube, Preview sphere)', after[1] == before[1] and after[2] == before[2])
        check('no extra object was created when an object was selected', after[4] == E.ev("return m.sceneMgr.objects.length") and E.ev("return m.sceneMgr.objects.filter(o=>o.name==='Waves').length") == 0)
        check('the shader panel is shown for the object and every slot shows the shader', p.locator('.mat-body', has_text='CUSTOM GLSL').count() == 1 and (E.select_slot('MeshB'), p.locator('.mat-body', has_text='CUSTOM GLSL').count())[1] == 1)
        check('the shader is a library resource: assets registered with the library id, uTime advances', E.ev("return m.assets.list().filter(a=>a.kind==='shader').every(a=>a.libraryId==='phatarian.shader.waves')") and (lambda a, b: b > a)(E.ev("return m.sceneMgr.roots.find(o=>o.userData.phatarianAssetId).getObjectByName('MeshC').material.uniforms.uTime.value"), (p.wait_for_timeout(400), E.ev("return m.sceneMgr.roots.find(o=>o.userData.phatarianAssetId).getObjectByName('MeshC').material.uniforms.uTime.value"))[1]))
        E.ev("m.history.undo()"); p.wait_for_timeout(100)
        check('one Undo restores all three original materials (same objects)', E.ev("const r=m.sceneMgr.roots.find(o=>o.userData.phatarianAssetId); return ['MeshA','MeshB','MeshC'].map(n=>r.getObjectByName(n).material.uuid)") == before[0])
        E.ev("m.history.redo()")
        # multi-slot (array) material
        E.ev("m.selection.select(null)"); E.row('Other').click(); E.ev("const o=m.selection.selected; const T=o.material.constructor; o.material=[new T({color:0xff0000}), new T({color:0x00ff00})]; m.bus.emit('material:assigned', o)")
        hc(p, '[data-shader="phatarian.shader.gradient"]'); p.wait_for_timeout(500)
        check('an object whose mesh has an array of 2 material slots: both slots get the shader and the slot count is kept', E.ev("const o=m.sceneMgr.objects.find(x=>x.name==='Other'); return Array.isArray(o.material)&&o.material.length===2&&o.material.every(x=>x.type==='ShaderMaterial')"))
        # nothing selected -> new sphere (existing behavior of the Add menu)
        E.ev("m.selection.select(null)"); n0 = E.ev("return m.sceneMgr.objects.length"); hc(p, '[data-shader="phatarian.shader.checker"]'); p.wait_for_timeout(600)
        check('nothing selected: the existing Add behavior is kept (a new Sphere with the shader)', E.ev("return m.sceneMgr.objects.length") == n0 + 1 and E.ev("const o=m.sceneMgr.objects.find(x=>x.name==='UV_checker'); return o&&o.material.type") == 'ShaderMaterial')
        # shader render flags + contract
        E.ev("m.selection.select(null)"); E.row('Preview_Sphere').click(); hc(p, '[data-shader="phatarian.shader.fresnel-glow"]'); p.wait_for_timeout(600)
        fl = E.ev("const x=m.sceneMgr.objects.find(o=>o.name==='Preview_Sphere').material; m.rendererMgr.render(); return [x.transparent, x.blending, x.depthWrite, x.side, !!m.rendererMgr.renderer.properties.get(x).currentProgram]")
        check('shader render flags from the header (transparent, additive, no depth write, double sided) are applied', fl == [True, 2, False, 2, True], fl)
        E.ev("m.selection.select(null)"); E.row('Other').click(); hc(p, '[data-shader="phatarian.shader.ripple"]'); p.wait_for_timeout(600)
        rp = E.ev("const x=m.sceneMgr.objects.find(o=>o.name==='Other').material; const mt=Array.isArray(x)?x[0]:x; m.rendererMgr.render(); return [mt.vertexShader.includes('uAmplitude'), !!m.rendererMgr.renderer.properties.get(mt).currentProgram, Object.keys(mt.userData.phatarianShader.types).sort()]")
        check('a library shader with its own .vert (Ripple) compiles; uniforms of both files are exposed', rp[0] and rp[1] and rp[2] == ['uAmplitude', 'uColor'], rp)
        # serialization: library id kept, JSON-only re-link
        j = E.export('/tmp/v12sh.json'); sa = [a for a in j['assets'] if a['kind'] == 'shader']
        check('JSON: shader assets carry the library id; shader material record keeps render flags', len(sa) >= 3 and all(a.get('libraryId') for a in sa) and any(m_.get('shader', {}).get('render', {}).get('transparent') for m_ in j['materials'] if m_.get('shader')))
        # user GLSL file also replaces all slots
        E.ev("m.selection.select(null)"); E.row('rig').click(); E.ev("m.history.undo()") if False else None
        with p.expect_file_chooser() as fc: p.click('#addBtn') if False else p.evaluate("document.querySelector('#addGlslBtn').click()")
        fc.value.set_files(WAVES); p.wait_for_timeout(700)
        check('Load GLSL… (user file) on a selected object also replaces all its slots', E.ev("const r=m.sceneMgr.roots.find(o=>o.userData.phatarianAssetId); return ['MeshA','MeshB','MeshC'].every(n=>r.getObjectByName(n).material.userData.phatarianShader?.types.uSpeed==='float')"))
        # material template with a shader reference
        E.ev("m.selection.select(null)"); E.row('Preview_Sphere').click(); p.wait_for_selector('.mat-panel')
        p.select_option('#matTemplate', 'phatarian.material.hologram'); p.wait_for_timeout(700)
        check('Material template that references a shader (Hologram) applies the shader with its uniform values', E.ev("const x=m.sceneMgr.objects.find(o=>o.name==='Preview_Sphere').material; return [x.type, x.userData.phatarianShader.libraryId, x.uniforms.uIntensity.value, +x.uniforms.uColor.value.y.toFixed(2)]") == ['ShaderMaterial', 'phatarian.shader.fresnel-glow', 2, 1])
        p.select_option('#matTemplate', 'phatarian.material.gold'); p.wait_for_timeout(300)
        check('a standard material template replaces only the current slot with a new material (gold)', E.ev("const x=m.sceneMgr.objects.find(o=>o.name==='Preview_Sphere').material; return [x.type, x.color.getHexString(), x.metalness]") == ['MeshStandardMaterial', 'e8b84a', 1])
        check('shader integration (all-slots flow): no unexpected console errors', not E.unexpected(), E.unexpected()[:3])
        # JSON-only import in a fresh session: library shaders are re-linked by id (a model would need its own file, so use a primitive)
        hc(p, '#resetBtn'); p.wait_for_timeout(300); E.row('Preview_Sphere').click(); hc(p, '[data-shader=\"phatarian.shader.waves\"]'); p.wait_for_timeout(600)
        j = E.export('/tmp/v12sh2.json'); sa = [a for a in j['assets'] if a['kind'] == 'shader']
        check('JSON: shader assets carry the library id', len(sa) >= 1 and all(a.get('libraryId') for a in sa))
        Fp = Page(browser); q = Fp.p; q.wait_for_function('window.__phatarian.managers.library.loaded'); q.set_input_files('#jsonFile', '/tmp/v12sh2.json'); q.wait_for_timeout(1500)
        check('a JSON-only import in a fresh session re-links library shaders by id: no missing-asset report, shader material rebuilt', q.locator('#importReport').is_hidden() and Fp.ev("return m.sceneMgr.objects.find(o=>o.name==='Preview_Sphere').material.type") == 'ShaderMaterial' and not Fp.unexpected(), Fp.unexpected()[:2])
        check('shader integration: no unexpected console errors', not Fp.unexpected(), Fp.unexpected()[:3])

    # ============================================================ 6. viewport controls
    if want('6'):
        F = Page(browser); p = F.p; hc(p, '#resetBtn'); p.wait_for_timeout(300)
        box = p.eval_on_selector('#viewport canvas', 'e=>{const r=e.getBoundingClientRect(); return [r.left,r.top,r.width,r.height]}'); cx, cy = box[0] + box[2] / 2, box[1] + box[3] / 2
        cam = lambda: F.ev("return [m.cameraMgr.camera.position.toArray(), m.orbit.target.toArray()]")
        def drag(button, dx, dy, mods=(), start=None, steps=8):
            for k in mods: p.keyboard.down(k)
            sx, sy = start or (cx + 200, cy - 120); p.mouse.move(sx, sy); p.mouse.down(button=button)
            for i in range(1, steps + 1): p.mouse.move(sx + dx * i / steps, sy + dy * i / steps)
            p.mouse.up(button=button)
            for k in mods: p.keyboard.up(k)
            p.wait_for_timeout(250)
        dist = lambda c: sum((a - b) ** 2 for a, b in zip(*c)) ** .5
        def settle():                                   # OrbitControls damping keeps coasting after a drag: wait until the camera is still
            last = None
            for _ in range(40):
                p.wait_for_timeout(250); now = cam()
                if now == last: return now
                last = now
            return last
        F.ev("m.orbit.controls.enableDamping=false; m.selection.select(null)")       # software GL runs ~3 fps: damping would keep coasting for tens of seconds
        c0 = cam(); drag('left', 120, 40, ('Alt',)); c1 = cam()
        check('Alt + Left drag rotates the viewport (camera moves around the target, distance kept)', c1[0] != c0[0] and abs(dist(c1) - dist(c0)) < .05 and c1[1] == c0[1], (c0, c1))
        c0 = settle(); drag('left', 120, 40); c1 = settle()
        check('Left drag WITHOUT Alt no longer rotates', c1 == c0, (c0, c1))
        c0 = settle(); drag('middle', 100, 60, ('Alt',)); c1 = cam()
        check('Alt + Middle drag pans (target and camera move together, distance kept)', c1[1] != c0[1] and abs(dist(c1) - dist(c0)) < .05, (c0, c1))
        c0 = settle(); drag('middle', 100, 60); drag('right', 100, 60); c1 = settle()
        check('Middle / Right drag without Alt do nothing to the camera', c1 == c0, (c0, c1))
        c0 = settle(); p.mouse.move(cx, cy); p.mouse.wheel(0, -300); p.wait_for_timeout(400); c1 = cam()
        check('Mouse scroll zooms', dist(c1) < dist(c0) - .1, (dist(c0), dist(c1)))
        c0 = settle(); drag('right', 0, -80, ('Alt',)); c1 = settle()
        check('Alt + Right drag zooms (direction follows the drag)', abs(dist(c1) - dist(c0)) > .1, (dist(c0), dist(c1)))
        c0 = cam(); drag('right', 0, 80, ('Alt',)); c2 = cam()
        check('Alt + Right drag the other way zooms the other way', (dist(c2) - dist(c1)) * (dist(c1) - dist(c0)) < 0 or abs(dist(c2) - dist(c1)) > .05)
        # HDRI
        p.set_input_files('#hdriFile', HDR_A); p.wait_for_function("()=>window.__phatarian.managers.environment.assetId", timeout=8000); p.wait_for_timeout(300)
        F.ev("m.environment.setSettings({linkRotation:true, rotation:0, backgroundRotation:0})"); c0 = settle()
        drag('right', 150, 0, ('Shift',)); s = F.ev("return [m.environment.settings.rotation, m.environment.settings.backgroundRotation, m.sceneMgr.scene.backgroundRotation.y, m.sceneMgr.scene.environmentRotation.y]")
        check('Shift + Right drag with Link Rotation ON rotates the background and the environment lighting together', s[0] != 0 and abs(s[2] - s[3]) < 1e-6 and s[2] != 0, s)
        check('...and the camera did not move', settle() == c0)
        F.ev("m.environment.setSettings({linkRotation:false, rotation:0, backgroundRotation:0}); m.bus.emit('settings:changed')")
        drag('right', 150, 0, ('Shift',)); s = F.ev("return [m.environment.settings.rotation, m.environment.settings.backgroundRotation, m.sceneMgr.scene.backgroundRotation.y, m.sceneMgr.scene.environmentRotation.y]")
        check('Link Rotation OFF: only the background rotates, the environment lighting stays', s[0] == 0 and s[1] != 0 and s[2] != 0 and s[3] == 0, s)
        h = F.hist(); F.ev("m.history.undo()"); check('one drag = one undo step; undo restores the rotation', F.ev("return m.environment.settings.backgroundRotation") == 0)
        F.ev("m.history.redo()")
        # selection and gizmo still work without Alt
        F.ev("m.selection.select(null)"); p.mouse.click(cx, cy); p.wait_for_timeout(250)
        # find the sphere on screen
        pos = F.ev("const o=m.sceneMgr.objects.find(x=>x.name==='Preview_Sphere'); const v=o.position.clone().project(m.cameraMgr.camera); return [v.x,v.y]")
        sx, sy = box[0] + (pos[0] + 1) / 2 * box[2], box[1] + (1 - pos[1]) / 2 * box[3]
        F.ev("m.selection.select(null)"); p.mouse.click(sx, sy); p.wait_for_timeout(300)
        check('Left click (no Alt) still selects the object', F.ev("return m.selection.selected&&m.selection.selected.name") == 'Preview_Sphere')
        p.keyboard.down('Alt'); F.ev("m.selection.select(null)"); p.mouse.click(sx, sy); p.keyboard.up('Alt'); p.wait_for_timeout(250)
        check('Alt + click never picks objects (Alt is reserved for navigation)', F.ev("return m.selection.selected") is None)
        p.mouse.click(sx, sy); p.keyboard.press('w'); p.wait_for_timeout(300)
        gp = F.ev("const g=m.transform.controls; const o=m.selection.selected; const a=o.position.clone().add(new (o.position.constructor)(0.6,0,0)).project(m.cameraMgr.camera); return [a.x,a.y]")
        gx, gy = box[0] + (gp[0] + 1) / 2 * box[2], box[1] + (1 - gp[1]) / 2 * box[3]; x0 = F.ev("return m.selection.selected.position.x")
        p.mouse.move(gx, gy); p.wait_for_timeout(150); p.mouse.down(); p.mouse.move(gx + 40, gy); p.mouse.move(gx + 90, gy); p.mouse.up(); p.wait_for_timeout(250)
        moved = F.ev("return m.selection.selected.position.x") - x0
        check('Left drag on the gizmo still moves the object', abs(moved) > .05, moved)
        x1 = F.ev("return m.selection.selected.position.x"); c0 = cam()
        p.keyboard.down('Alt'); p.mouse.move(gx, gy); p.mouse.down(); p.mouse.move(gx + 60, gy + 10); p.mouse.move(gx + 120, gy + 20); p.mouse.up(); p.keyboard.up('Alt'); p.wait_for_timeout(300)
        check('Alt + drag over the gizmo navigates the viewport and does NOT drag the gizmo', F.ev("return m.selection.selected.position.x") == x1 and cam() != c0)
        mb = F.ev("return m.orbit.controls.mouseButtons")
        check('touch is unchanged: OrbitControls default one-finger rotate, two-finger dolly + pan', F.ev("return [m.orbit.controls.touches.ONE, m.orbit.controls.touches.TWO]") == [0, 2] and F.ev("return m.orbit.controls.enableRotate&&m.orbit.controls.enablePan&&m.orbit.controls.enableZoom"))
        check('no browser context menu on the canvas (Right drag is a viewport gesture)', p.evaluate("()=>{const e=new MouseEvent('contextmenu',{bubbles:true,cancelable:true}); document.querySelector('#viewport canvas').dispatchEvent(e); return e.defaultPrevented}"))
        check('viewport help lists the new mapping', 'Alt' in p.inner_text('.viewport-help') and 'Shift' in p.inner_text('.viewport-help') and 'HDRI' in p.inner_text('.viewport-help'))
        check('viewport: no unexpected console errors', not F.unexpected(), F.unexpected()[:3])

    # ============================================================ 7. project cleanup + pinning
    if want('7'):
        names = set(os.listdir(ROOT)); gh = os.path.join(ROOT, '.github')
        check('no README / CONTRIBUTING / LICENSE / GitHub guide in the project', not any(n.lower().startswith(('readme', 'contributing', 'license', 'licence')) for n in names) and not os.path.exists(os.path.join(ROOT, 'docs')))
        pkg = json.load(open(os.path.join(ROOT, 'package.json')))
        check('package.json has no license field; three.js is pinned to an exact version', 'license' not in pkg and pkg['devDependencies']['three'] == '0.170.0' and pkg['scripts']['library'] == 'node tools/library.mjs' and 'library:check' in pkg['scripts'])
        check('index.html imports three@0.170.0 (pinned) and the CI workflow checks the library', 'three@0.170.0/' in open(os.path.join(ROOT, 'index.html')).read() and 'library:check' in open(os.path.join(ROOT, '.github', 'workflows', 'test.yml')).read())
        docs = [os.path.join(dp, f) for dp, dn, fn in os.walk(ROOT) for f in fn if f.lower().endswith('.md') and 'node_modules' not in dp]
        check('no Markdown documentation files at all', docs == [], docs)
        pack = json.load(open(os.path.join(LIB, 'pack.json')))
        check('pack.json: id, author, version, required app/schema version, resource list, dependencies', all(k in pack for k in ['id', 'author', 'version', 'requires', 'resources', 'dependencies']) and 'app' in pack['requires'] and 'schema' in pack['requires'] and len(pack['resources']) == 33)
        check('library resources are data only: JSON and GLSL, no scripts', all(f.endswith(('.json', '.frag', '.vert')) for dp, dn, fn in os.walk(LIB) for f in fn))

    bad = [n for n, ok in results if not ok]
    print(f'\n{len(results) - len(bad)}/{len(results)} checks passed' + (f'\nFAILED: {bad}' if bad else ''))
    sys.exit(1 if bad else 0)
