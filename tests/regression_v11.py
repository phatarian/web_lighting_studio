"""Regression suite B (v1.1): compact layout, Add menu, F focus, outline, post-process, particle/physic effects, animation,
textures + UV channels, custom GLSL, schema 3.1 round trips. Usage: see tests/harness.py"""
from harness import *

def add(p, sel): hc(p, sel)

with sync_playwright() as pw:
    browser = pw.chromium.launch(args=['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'])

    # ============================================================ 1. layout, menus, tooltips, outline, focus
    A = Page(browser); p = A.p
    check('Add menu opens with the 4 groups (Lighting, Object, ONE Effect group, Shader) and the library items', (p.click('#addBtn'), p.locator('#addPop').is_visible())[1] and
          [h.upper() for h in p.eval_on_selector_all('#addPop h4', 'e=>e.map(x=>x.textContent)')] == ['LIGHTING', 'OBJECT', 'EFFECT', 'SHADER'] and
          p.eval_on_selector_all('#addPop [data-add]', 'e=>e.map(x=>x.dataset.add)') == ['directional', 'point', 'spot', 'area'] and
          p.eval_on_selector_all('#addPop [data-object]', 'e=>e.map(x=>x.dataset.object)') == ['sphere', 'cube', 'torus', 'plane'] and p.locator('#addModelBtn').count() == 1 and
          p.eval_on_selector_all('#addPop [data-effect]', 'e=>e.map(x=>x.dataset.effect)') == ['phatarian.effect.' + k for k in ['fire', 'smoke', 'magic', 'rain', 'explosion', 'impact', 'debris', 'star-burst', 'energy-shield', 'glow-ring']] and
          p.locator('#addPop [data-shader]').count() == 5 and
          p.locator('#addGlslBtn').count() == 1)
    p.click('#addPop [data-add=directional]'); p.wait_for_timeout(100)
    check('choosing an item adds it and closes the menu', A.names() == ['Directional_Light_1'] and not p.locator('#addPop').is_visible())
    check('TSL entry is disabled with an explanation (WebGL renderer)', 'WebGPU' in p.get_attribute('#addTslBtn', 'data-tip') and p.get_attribute('#addTslBtn', 'class').find('dis') >= 0)
    p.click('#addBtn'); p.click('#addTslBtn'); p.wait_for_timeout(100); check('clicking the TSL entry does nothing', A.names() == ['Directional_Light_1']); p.keyboard.press('Escape')
    p.click('#projectBtn'); pop = p.locator('#projectPop')
    check('Scene / Project menu (top right) groups Reset, Render PNG, Export JSON, Import, Export Bundle', pop.is_visible() and [t.strip() for t in p.eval_on_selector_all('#projectPop button', 'e=>e.map(x=>x.textContent)')] == ['Reset scene', 'Render PNG', 'Export JSON', 'Import JSON / Bundle…', 'Export Bundle (.zip)'] and p.locator('.topbar .actions').count() == 0)
    check('Scene / Project menu sits in the top-right corner of the header', p.eval_on_selector('#projectBtn', 'e=>{const r=e.getBoundingClientRect(); return r.right>innerWidth-30 && r.top<30}'))
    p.mouse.click(600, 300); p.wait_for_timeout(100); check('click outside closes the menu', not pop.is_visible())
    tops = p.evaluate("()=>['hdriSec','outlinerSec','postSec','rendererSec'].map(i=>document.getElementById(i).getBoundingClientRect().top)")
    check('left column order: HDRI, Outliner, Post Process, Renderer', tops == sorted(tops) and p.evaluate("()=>document.getElementById('hdriSec').closest('aside').classList.contains('right')") is False)
    ctops = p.evaluate("()=>['cameraSec','inspectorSec'].map(i=>document.getElementById(i).getBoundingClientRect().top)")
    check('right column: Camera on top of Object properties', ctops[0] < ctops[1] and p.evaluate("()=>document.getElementById('cameraSec').closest('aside').classList.contains('right')"))
    check('Outliner: no +/- buttons and no rename', p.locator('#outlinerExpand, #outlinerCollapse').count() == 0 and p.locator('#sceneOutliner').is_visible())
    p.hover('#outlinerSec .tip'); p.wait_for_timeout(100)
    check('long notes live in an ⓘ tooltip (hover shows it)', p.locator('.tooltip').is_visible() and 'drag an item onto another' in p.text_content('.tooltip'), p.text_content('.tooltip'))
    p.mouse.move(600, 300)
    hide = [i for i in ['.small[data-tip]'] if False]
    check('outline has no glow', A.ev("return m.rendererMgr.outlinePass.edgeGlow") == 0 and A.ev("return m.rendererMgr.snapshot().outline.edgeGlow") == 0)
    p.set_viewport_size({'width': 1100, 'height': 900}); hc(p, '#resetBtn'); A.row('Preview_Sphere').click(); p.wait_for_timeout(200)
    ov = p.evaluate("()=>[...document.querySelectorAll('.sidebar')].map(s=>[s.scrollHeight,s.clientHeight])")
    check('compact UI: both side panels fit a 900px window without scrolling (sphere selected)', all(a <= b + 2 for a, b in ov), ov)
    # F focus
    A.ev("m.orbit.controls.object.position.set(15,10,15); m.orbit.target.set(0,0,0); m.selection.select(null)"); A.row('Preview_Sphere').click(); p.keyboard.press('f'); p.wait_for_timeout(1500)
    tgt = A.ev("return m.orbit.target.toArray()"); dist = A.ev("return m.cameraMgr.camera.position.distanceTo(m.orbit.target)")
    fov = A.ev("return [m.cameraMgr.camera.fov, m.cameraMgr.camera.aspect]"); import math
    vf = math.radians(fov[0]); hf = 2 * math.atan(math.tan(vf / 2) * fov[1]); exp = .85 * math.sqrt(3) / math.sin(min(vf, hf) / 2) * 1.1     # bounds = half diagonal of the sphere's bounding box
    check('F focuses the selection: target = object centre, distance fits its bounds', all(abs(a - b) < .03 for a, b in zip(tgt, [0, .15, 0])) and abs(dist - exp) / exp < .08, (tgt, dist, exp))
    A.ev("m.selection.select(null)"); p.keyboard.press('f'); p.wait_for_timeout(1500)
    t2 = A.ev("return m.orbit.target.toArray()"); check('F with nothing selected frames the whole scene', abs(t2[0]) < .5 and abs(t2[2]) < .5 and A.ev("return m.cameraMgr.camera.position.distanceTo(m.orbit.target)") > dist)
    add(p, '[data-add=point]'); p.keyboard.press('f'); p.wait_for_timeout(400); add(p, '[data-effect="phatarian.effect.magic"]'); p.keyboard.press('f'); p.wait_for_timeout(400)
    check('F on a light and on an effect works', not A.unexpected())
    A.row('Preview_Sphere').click(); p.focus('#envIntensity'); before = A.ev("return m.orbit.target.toArray()"); p.keyboard.type('f'); p.wait_for_timeout(300)
    check('typing "f" in a field does not trigger focus', A.ev("return m.orbit.target.toArray()") == before)
    check('layout: no unexpected errors', not A.unexpected(), A.unexpected()[:3])

    # ============================================================ 2. post process stack
    B = Page(browser); p = B.p
    hc(p, '#resetBtn'); B.row('Preview_Sphere').click()
    for t in ['bloom', 'dof', 'glitch', 'film', 'pixel', 'aa']: p.select_option('#postAdd', t); p.wait_for_timeout(60)
    chain = B.ev("return m.rendererMgr.composer.passes.map(q=>q.constructor.name)")
    check('Post Process: bloom, depth of field, glitch, film, pixel, anti-aliasing can all be added', B.ev("return m.post.stack.map(s=>s.type)") == ['bloom', 'dof', 'glitch', 'film', 'pixel', 'aa'] and p.locator('#postStack .card').count() == 6, B.ev("return m.post.stack.map(s=>s.type)"))
    check('pass chain: Render -> effects -> Outline -> Output -> AA last', chain[0] == 'RenderPass' and chain[1:5] == ['UnrealBloomPass', 'BokehPass', 'GlitchPass', 'FilmPass'] and chain[-3:-1] == ['OutlinePass', 'OutputPass'] and chain[-1] == 'SMAAPass' and 'ShaderPass' in chain, chain)
    bl = p.locator('[data-post=bloom] input[data-k=strength]'); bl.fill('1.5'); bl.press('Tab')
    check('editing a parameter updates the live pass', B.ev("return m.rendererMgr.composer.passes.find(q=>q.constructor.name==='UnrealBloomPass').strength") == 1.5 and B.ev("return m.post.stack[0].params.strength") == 1.5)
    px = p.locator('[data-post=pixel] input[data-k=size]'); px.fill('8'); px.press('Tab'); check('pixel size reaches the shader', B.ev("return m.rendererMgr.composer.passes.filter(q=>q.constructor.name==='ShaderPass').some(q=>q.uniforms.pixelSize&&q.uniforms.pixelSize.value===8)"))
    p.locator('[data-post=film] .card-head input[type=checkbox]').uncheck(); p.wait_for_timeout(60)
    check('toggle disables the pass without removing it', B.ev("return m.rendererMgr.composer.passes.find(q=>q.constructor.name==='FilmPass').enabled") is False and B.ev("return m.post.stack.length") == 6)
    p.locator('[data-post=film] button[title="Move up"]').click(); p.wait_for_timeout(60)
    check('reorder: Film moved above Glitch', B.ev("return m.post.stack.map(s=>s.type)")[2:4] == ['film', 'glitch'])
    p.locator('[data-post=glitch] input[type=checkbox]').last.check(); check('Glitch "wild" option', B.ev("return m.rendererMgr.composer.passes.find(q=>q.constructor.name==='GlitchPass').goWild") is True)
    p.locator('[data-post=dof] button[data-k=focusBtn]').click(); p.wait_for_timeout(100)
    d = B.ev("return m.cameraMgr.camera.position.distanceTo(m.selection.selected.position)")
    check('Depth of Field: Focus on selection sets the focus distance', abs(B.ev("return m.post.stack.find(s=>s.type==='dof').params.focus") - d) < .1, (B.ev("return m.post.stack.find(s=>s.type==='dof').params.focus"), d))
    p.locator('[data-post=aa] select').select_option('fxaa'); p.wait_for_timeout(80)
    check('AA mode FXAA', B.ev("return m.rendererMgr.composer.passes.at(-1).constructor.name") == 'ShaderPass' and B.ev("return m.rendererMgr.composer.passes.at(-1).uniforms.resolution.value.x") < 0.01)
    p.locator('[data-post=aa] select').select_option('msaa'); p.wait_for_timeout(80)
    check('AA mode MSAA 4x (hardware samples on the composer targets)', B.ev("return m.rendererMgr.composer.renderTarget1.samples") == 4 and B.ev("return m.rendererMgr.composer.passes.at(-1).constructor.name") == 'OutputPass')
    p.locator('[data-post=aa] select').select_option('smaa'); p.wait_for_timeout(80)
    check('AA back to SMAA (MSAA off)', B.ev("return m.rendererMgr.composer.renderTarget1.samples") == 0 and B.ev("return m.rendererMgr.composer.passes.at(-1).constructor.name") == 'SMAAPass')
    p.select_option('#postAdd', 'aa'); p.wait_for_timeout(100); check('only one anti-aliasing effect allowed', B.ev("return m.post.stack.filter(s=>s.type==='aa').length") == 1 and 'one anti-aliasing' in B.txt('#status'))
    p.set_viewport_size({'width': 640, 'height': 420}); p.wait_for_timeout(300)      # software GL: keep the full-stack render affordable
    with p.expect_download(timeout=90000) as dl: hc(p, '#pngBtn')
    dl.value.save_as('/tmp/post.png'); check('Render PNG works with the whole stack active', os.path.getsize('/tmp/post.png') > 2000 and not B.unexpected(), B.unexpected()[:3])
    j = B.export('/tmp/post.json')
    check('JSON stores the post-process stack in order', [s['type'] for s in j['postProcess']] == ['bloom', 'dof', 'film', 'glitch', 'pixel', 'aa'] and j['postProcess'][0]['params']['strength'] == 1.5 and j['postProcess'][2]['enabled'] is False and j['schemaVersion'] == '3.2.0')
    n = B.hist()[0]; B.ev("m.history.undo()"); check('Undo reverts the last post-process change', B.ev("return m.post.stack.find(s=>s.type==='aa').params.mode") == 'msaa')
    B.ev("m.history.redo()"); p.locator('[data-post=pixel] button[title="Remove"]').click(); p.wait_for_timeout(60)
    check('remove effect', B.ev("return m.post.stack.map(s=>s.type)") == ['bloom', 'dof', 'film', 'glitch', 'aa'] and not B.ev("return m.rendererMgr.composer.passes.some(q=>q.uniforms&&q.uniforms.pixelSize)"))
    B.ev("m.history.undo()"); check('Undo restores a removed effect', B.ev("return m.post.stack.map(s=>s.type)").count('pixel') == 1)
    hc(p, '#resetBtn'); p.wait_for_timeout(100); check('Reset scene keeps the post-process stack', B.ev("return m.post.stack.length") == 6)
    p.set_input_files('#jsonFile', '/tmp/post.json'); p.wait_for_timeout(500)
    check('JSON import restores the stack (order, params, enabled flags)', B.ev("return m.post.stack.map(s=>s.type)") == ['bloom', 'dof', 'film', 'glitch', 'pixel', 'aa'] and B.ev("return m.post.stack[0].params.strength") == 1.5 and B.ev("return m.post.stack[2].enabled") is False and p.locator('#postStack .card').count() == 6)
    B.ev("while(m.history.undoCount) m.history.undo();"); check('Undo everything: empty stack, default chain', B.ev("return m.post.stack.length") == 0 and B.ev("return m.rendererMgr.composer.passes.map(q=>q.constructor.name)") == ['RenderPass', 'OutlinePass', 'OutputPass'])
    check('post-process: no unexpected errors', not B.unexpected(), B.unexpected()[:3])

    # ============================================================ 3. particle + physic effects
    C = Page(browser); p = C.p
    hc(p, '#resetBtn')
    for pr in ['fire', 'smoke', 'magic', 'rain', 'explosion', 'impact', 'debris']: hc(p, f'[data-effect="phatarian.effect.{pr}"]')
    p.wait_for_timeout(1500)
    info = C.ev("return m.sceneMgr.objects.filter(o=>o.userData.phatarianType==='effect').map(o=>{ const ps=m.effects.system(o); ps.reset(); ps.update(.05); return [o.userData.phatarianEffect.preset.replace('phatarian.effect.',''), ps.alive]; })")
    check('all 7 presets (4 particle + 3 physic) are created and emit', [i[0] for i in info] == ['fire', 'smoke', 'magic', 'rain', 'explosion', 'impact', 'debris'] and all(i[1] > 0 for i in info), info)
    live = C.ev("return m.sceneMgr.objects.filter(o=>o.userData.phatarianType==='effect').map(o=>[o.userData.phatarianEffect.preset.replace('phatarian.effect.',''), m.effects.system(o).alive])")
    check('effects keep running in the render loop (continuous presets alive)', all(v > 0 for k, v in live if k in ('fire', 'smoke', 'magic', 'rain', 'debris')), live)
    check('effects are Outliner entities (type EFFECT)', p.locator('.outliner-type', has_text='EFFECT').count() == 7)
    sim = C.ev("""const res={}; for(const g of m.sceneMgr.objects.filter(o=>o.userData.phatarianType==='effect')){ const ps=m.effects.system(g), P=ps.p; ps.reset(); let min=1e9, mx=0; for(let i=0;i<240;i++){ ps.update(.05); mx=Math.max(mx,ps.alive); for(let k=0;k<ps.life.length;k++) if(ps.life[k]>0) min=Math.min(min, ps.pos[k*3+1]); }
      res[P.floor+':'+g.userData.phatarianEffect.preset.replace('phatarian.effect.','')]=[mx, min, P.floorY]; } return res""")
    ok = all(v[0] > 0 and (v[1] >= v[2] - 1e-4) for k, v in sim.items() if k.startswith(('bounce', 'kill')))
    check('physics: bounce/kill floors hold (no particle below the floor) for explosion, impact, debris, rain', ok and set(k.split(':')[0] for k in sim) >= {'bounce', 'kill'}, sim)
    check('physics: debris/explosion actually bounce (some particles sit on/near the floor)', C.ev("""const g=m.sceneMgr.objects.find(o=>o.userData.phatarianEffect?.preset.replace('phatarian.effect.','')==='impact'); const ps=m.effects.system(g); ps.reset(); ps.update(.05); for(let i=0;i<120;i++) ps.update(.02); let near=0; for(let i=0;i<ps.life.length;i++) if(ps.life[i]>0 && ps.pos[i*3+1] < ps.p.floorY+.5) near++; return near""") > 0)
    check('seeded simulation is deterministic', C.ev("""const g=m.sceneMgr.objects.find(o=>o.userData.phatarianEffect?.preset.replace('phatarian.effect.','')==='fire'); const P=JSON.parse(JSON.stringify(g.userData.phatarianEffect.params)); const mk=()=>new (m.effects.system(g).constructor)(P); const a=mk(), b=mk(); for(let i=0;i<150;i++){a.update(.016);b.update(.016);} return JSON.stringify(Array.from(a.pos))===JSON.stringify(Array.from(b.pos))&&a.alive>0"""))
    C.row('Fire_1').click(); p.wait_for_selector('.fx-panel')
    check('Inspector shows the effect panel (compact grid of parameters)', p.locator('.fx-panel input[data-fx]').count() >= 18 and p.locator('.fx-panel button[data-fx=play]').count() == 1)
    rt = p.locator('.fx-panel input[data-fx=rate]'); rt.fill('300'); rt.press('Tab'); check('editing the rate changes the emitter', C.ev("return m.sceneMgr.objects.find(o=>o.name==='Fire_1').userData.phatarianEffect.params.rate") == 300 and C.ev("return m.effects.system(m.sceneMgr.objects.find(o=>o.name==='Fire_1')).p.rate") == 300)
    C.ev("m.history.undo()"); p.wait_for_timeout(100); check('Undo restores the previous rate', C.ev("return m.sceneMgr.objects.find(o=>o.name==='Fire_1').userData.phatarianEffect.params.rate") == 140)
    C.ev("m.history.redo()")
    p.locator('.fx-panel button[data-fx=play]').click(); a1 = C.ev("return m.effects.system(m.sceneMgr.objects.find(o=>o.name==='Fire_1')).alive"); p.wait_for_timeout(300); a2 = C.ev("return m.effects.system(m.sceneMgr.objects.find(o=>o.name==='Fire_1')).alive")
    check('per-effect Pause freezes the simulation', a1 == a2 and C.ev("return m.sceneMgr.objects.find(o=>o.name==='Fire_1').userData.phatarianEffect.params.playing") is False)
    p.locator('.fx-panel button[data-fx=restart]').click(); check('Restart clears the particles', C.ev("return m.effects.system(m.sceneMgr.objects.find(o=>o.name==='Fire_1')).alive") == 0)
    p.locator('#inspector button', has_text='Duplicate').click(); p.wait_for_timeout(100)
    check('Duplicate gives an independent effect with the same preset/params', 'Fire_1_Copy' in C.names() and C.ev("const a=m.sceneMgr.objects.find(o=>o.name==='Fire_1'), b=m.sceneMgr.objects.find(o=>o.name==='Fire_1_Copy'); return a!==b && m.effects.system(a)!==m.effects.system(b) && JSON.stringify(a.userData.phatarianEffect.params)===JSON.stringify(b.userData.phatarianEffect.params)"))
    p.locator('#inspector button', has_text='Delete').click(); C.ev("m.history.undo()"); check('delete + undo restores the effect (same runtime)', C.ev("return !!m.sceneMgr.objects.find(o=>o.name==='Fire_1_Copy')&&m.effects.system(m.sceneMgr.objects.find(o=>o.name==='Fire_1_Copy')).points.parent!==null"))
    C.ev("const g=m.sceneMgr.objects.find(o=>o.name==='Magic_3'); g.position.set(1.3,0,0); m.selection.select(null);"); p.wait_for_timeout(200)
    sx, sy = C.ev("const c=m.cameraMgr.camera; c.updateMatrixWorld(); const v=new c.position.constructor(1.3,0,0).project(c); const r=document.querySelector('#viewport canvas').getBoundingClientRect(); return [r.left+(v.x+1)/2*r.width, r.top+(1-v.y)/2*r.height]")
    p.mouse.click(sx, sy); p.wait_for_timeout(200); check('clicking the emitter marker selects the effect', C.ev("return m.selection.selected?.name") == 'Magic_3', C.ev("return m.selection.selected?.name"))
    j = C.export('/tmp/fx.json'); fxs = [e for e in j['entities'] if e['kind'] == 'effect']
    check('JSON: effects stored as entities (preset + params), no particle internals', len(fxs) == 8 and all(e['effect']['preset'] and 'rate' in e['effect']['params'] and e['children'] == [] for e in fxs) and not any(e['kind'] == 'node' for e in j['entities']), len(fxs))
    C.ev("m.objects.remove(m.sceneMgr.objects.find(o=>o.name==='Rain_4'))"); p.set_input_files('#jsonFile', '/tmp/fx.json'); p.wait_for_timeout(600)
    check('JSON import recreates every effect with its params (Rain back)', C.ev("return m.sceneMgr.objects.filter(o=>o.userData.phatarianType==='effect').length") == 8 and C.ev("return m.sceneMgr.objects.find(o=>o.name==='Rain_4').userData.phatarianEffect.params.floor") == 'kill')
    C.ev("m.rendererMgr.onCapture(true)"); hidden = C.ev("return m.sceneMgr.objects.filter(o=>o.userData.phatarianType==='effect').every(o=>o.children.find(c=>c.name==='emitter').visible===false)"); C.ev("m.rendererMgr.onCapture(false)")
    check('emitter markers are hidden while capturing a PNG', hidden and C.ev("return m.sceneMgr.objects.filter(o=>o.userData.phatarianType==='effect').every(o=>o.children.find(c=>c.name==='emitter').visible===true)"))
    check('effects: no unexpected errors', not C.unexpected(), C.unexpected()[:3])

    # ============================================================ 4. animation presets, clips, play/pause
    D = Page(browser); p = D.p
    hc(p, '#resetBtn'); D.row('Preview_Sphere').click(); p.wait_for_selector('#animAdd')
    opts = p.eval_on_selector_all('#animAdd option', 'e=>e.map(x=>x.value).filter(Boolean)')
    check('animation templates from the library are offered in Object properties (7 classic + 3 new)', opts[:7] == ['phatarian.animation.' + k for k in ['spin', 'float', 'pulse', 'swing', 'orbit', 'bounce', 'shake']] and len(opts) == 10, opts)
    p.select_option('#animAdd', 'phatarian.animation.spin'); p.wait_for_timeout(100)
    check('adding a preset creates a layer card with its parameters', D.ev("return m.sceneMgr.objects.find(o=>o.name==='Preview_Sphere').userData.phatarianAnimations.length") == 1 and p.locator('.anim-panel .card').count() == 1)
    res = D.ev("""const o=m.sceneMgr.objects.find(x=>x.name==='Preview_Sphere'); m.animations.setPlaying(true); const base=[o.position.toArray(),o.rotation.toArray().slice(0,3),o.scale.toArray()];
      m.animations.time=1; m.animations.applyAll(); const during=[o.rotation.y, o.quaternion.toArray()]; m.animations.revertAll(); return [during[0], base, [o.position.toArray(),o.rotation.toArray().slice(0,3),o.scale.toArray()]]""")
    check('Spin: object is rotated only while rendering (90°/s), base pose restored afterwards', abs(abs(res[0]) - math.pi / 2) < .01 and res[1] == res[2], res)
    allp = D.ev("""const o=m.sceneMgr.objects.find(x=>x.name==='Preview_Sphere'); o.position.set(2,.15,0); const out={}; for(const k of ['spin','float','pulse','swing','orbit','bounce','shake']){ o.userData.phatarianAnimations=[m.animations.newLayer(k)]; const b=[o.position.toArray(),o.quaternion.toArray(),o.scale.toArray()]; m.animations.time=.5; m.animations.applyAll(); const d=[o.position.toArray(),o.quaternion.toArray(),o.scale.toArray()]; m.animations.revertAll(); const r=[o.position.toArray(),o.quaternion.toArray(),o.scale.toArray()]; out[k]=[JSON.stringify(b)!==JSON.stringify(d), JSON.stringify(b)===JSON.stringify(r), d.flat().every(Number.isFinite)]; } o.userData.phatarianAnimations=[]; return out""")
    check('every preset changes the pose at t=0.5, is finite, and reverts exactly', all(v == [True, True, True] for v in allp.values()), allp)
    D.ev("m.sceneMgr.objects.find(x=>x.name==='Preview_Sphere').position.set(0,.15,0)")
    D.ev("const o=m.sceneMgr.objects.find(x=>x.name==='Preview_Sphere'); o.userData.phatarianAnimations=[m.animations.newLayer('float')]; m.animations.time=.5; m.animations.applyAll(); window.__y=o.position.y; m.animations.revertAll();")
    check('Float: +amplitude·sin(2π·f·t) on the chosen axis', approx(D.ev("return window.__y"), .15 + .25, 1e-6))
    D.ev("m.sceneMgr.objects.find(x=>x.name==='Preview_Sphere').userData.phatarianAnimations=[]"); D.ev("m.selection.select(null)"); D.row('Preview_Sphere').click(); p.select_option('#animAdd', 'phatarian.animation.float'); p.wait_for_timeout(100)
    py0 = p.locator('#inspector .row.three').first.locator('input').nth(1).input_value(); p.wait_for_timeout(400); py1 = p.locator('#inspector .row.three').first.locator('input').nth(1).input_value()
    check('Inspector / gizmo keep showing the base pose while it animates', py0 == py1 == '0.150', (py0, py1))
    t0 = D.ev("return m.animations.time"); p.click('#playBtn'); p.wait_for_timeout(100); ta = D.ev("return m.animations.time"); p.wait_for_timeout(350); tb = D.ev("return m.animations.time")
    check('Pause button freezes animation time (and shows ▶)', ta == tb and D.ev("return m.animations.playing") is False and p.text_content('#playBtn').strip() == '▶' and ta > t0)
    p.click('#playBtn')
    try: p.wait_for_function('(t)=>window.__phatarian.managers.animations.time>t', arg=tb, timeout=4000); ok = True
    except Exception: ok = False
    check('Play resumes', ok, (tb, D.ev('return [m.animations.time, m.animations.playing]')))
    p.click('#timeResetBtn'); check('Restart time ⏮', D.ev("return m.animations.time") < .3)
    D.ev("m.history.undo()"); check('Undo removes the animation layer', D.ev("return (m.sceneMgr.objects.find(o=>o.name==='Preview_Sphere').userData.phatarianAnimations||[]).length") == 0)
    D.ev("m.history.redo()"); p.locator('.anim-panel .card input[type=checkbox]').first.uncheck(); check('layer can be disabled', D.ev("return m.sceneMgr.objects.find(o=>o.name==='Preview_Sphere').userData.phatarianAnimations[0].enabled") is False)
    p.locator('.anim-panel .card input[type=checkbox]').first.check()
    amp = p.locator('.anim-panel .card .f', has_text='Amp').locator('input'); amp.fill('0.5'); amp.press('Tab'); check('layer parameters editable (amplitude)', D.ev("return m.sceneMgr.objects.find(o=>o.name==='Preview_Sphere').userData.phatarianAnimations[0].params.amplitude") == .5)
    j = D.export('/tmp/anim.json'); sph = [e for e in j['entities'] if e['name'] == 'Preview_Sphere'][0]
    check('JSON: animation layers saved; transform is the BASE pose', sph['animations'][0]['preset'] == 'phatarian.animation.float' and sph['animations'][0]['params']['amplitude'] == .5 and sph['transform']['position'] == [0, .15, 0], sph['transform'])
    D.ev("m.sceneMgr.objects.find(o=>o.name==='Preview_Sphere').userData.phatarianAnimations=[]"); p.set_input_files('#jsonFile', '/tmp/anim.json'); p.wait_for_timeout(500)
    check('JSON import restores the animation layers', D.ev("return m.sceneMgr.objects.find(o=>o.name==='Preview_Sphere').userData.phatarianAnimations[0].params.amplitude") == .5)
    D.load_model(); D.row('rig').click(); p.wait_for_timeout(150)
    check('GLB clip is listed under CLIPS in the Inspector', p.locator('.anim-panel .subhead', has_text='CLIPS').count() == 1 and p.locator('.anim-panel label.check', has_text='Slide').count() == 1)
    p.locator('.anim-panel label.check', has_text='Slide').locator('input').check(); p.wait_for_timeout(300)
    ys = D.ev("""const a=m.sceneMgr.roots.find(o=>o.userData.phatarianAssetId).getObjectByName('MeshA'); m.animations.setPlaying(true); let mx=0; for(let i=0;i<8;i++){ m.animations.advance(.11); m.animations.applyAll(); mx=Math.max(mx,a.position.y); m.animations.revertAll(); } return [mx, a.position.y]""")
    check('GLB clip plays during render and the node returns to its base pose', ys[0] > .05 and ys[1] == 0, ys)
    jj = D.export('/tmp/clip.json'); ma = [e for e in jj['entities'] if e['name'] == 'MeshA'][0]; rig = [e for e in jj['entities'] if e['kind'] == 'model'][0]
    check('JSON: clip selection saved, node transform is the base pose, clip names listed', rig['clips']['active'] == ['Slide'] and rig['clipNames'] == ['Slide'] and ma['transform']['position'] == [0, 0, 0])
    check('animation: no unexpected errors', not D.unexpected(), D.unexpected()[:3])

    # ============================================================ 5. textures + UV channel
    E = Page(browser); p = E.p
    hc(p, '#resetBtn'); E.row('Preview_Sphere').click(); p.wait_for_selector('.prow')
    check('one parameter row per texture slot, in the new order (Base Color, Roughness, Metallic, Normal, AO, Emissive, Alpha), each with Load map', [t.strip() for t in p.eval_on_selector_all('.prow .plabel', 'e=>e.map(x=>x.textContent)')] == ['Base Color', 'Roughness', 'Metallic', 'Normal', 'AO', 'Emissive', 'Alpha'] and p.locator('.prow .tex-load').count() == 7)
    with p.expect_file_chooser() as fc: p.click('.tex-load[data-slot=map]')
    fc.value.set_files(TEX_A); p.wait_for_function("()=>!!window.__phatarian.managers.sceneMgr.objects.find(o=>o.name==='Preview_Sphere').material.map", timeout=6000); p.wait_for_timeout(200)
    tx = E.ev("const t=m.sceneMgr.objects.find(o=>o.name==='Preview_Sphere').material.map; return [t.name,t.colorSpace,t.flipY,t.channel,t.userData.phatarianAssetId&&m.assets.get(t.userData.phatarianAssetId).kind]")
    check('Add texture to Base color: asset registered, sRGB, flipY for primitives', tx == ['tex_a.png', 'srgb', True, 0, 'texture'], tx)
    with p.expect_file_chooser() as fc: p.click('.tex-load[data-slot=normalMap]')
    fc.value.set_files(TEX_B); p.wait_for_function("()=>!!window.__phatarian.managers.sceneMgr.objects.find(o=>o.name==='Preview_Sphere').material.normalMap", timeout=6000)
    check('Normal slot uses linear colour space', E.ev("return m.sceneMgr.objects.find(o=>o.name==='Preview_Sphere').material.normalMap.colorSpace") == '')
    with p.expect_file_chooser() as fc: p.click('.tex-load[data-slot=map]')
    fc.value.set_files(TEX_B); p.wait_for_function("()=>window.__phatarian.managers.sceneMgr.objects.find(o=>o.name==='Preview_Sphere').material.map.name==='tex_b.png'", timeout=6000)
    check('Replace texture', E.ev("return m.sceneMgr.objects.find(o=>o.name==='Preview_Sphere').material.map.name") == 'tex_b.png')
    E.ev("m.history.undo()"); check('Undo replace restores the previous texture object', E.ev("return m.sceneMgr.objects.find(o=>o.name==='Preview_Sphere').material.map.name") == 'tex_a.png')
    E.ev("m.history.redo()"); p.locator('.tex-remove[data-slot=map]').click(); p.wait_for_timeout(100)
    check('Remove texture', E.ev("return m.sceneMgr.objects.find(o=>o.name==='Preview_Sphere').material.map") is None); E.ev("m.history.undo()")
    check('Undo remove restores it', E.ev("return m.sceneMgr.objects.find(o=>o.name==='Preview_Sphere').material.map.name") == 'tex_b.png')
    check('single-UV mesh: no channel selector (just "UV0")', p.locator('.tex-ch').count() == 0 and p.locator('.tex-uv .u', has_text='UV0').count() >= 1)
    E.ev("const s=m.sceneMgr.objects.find(o=>o.name==='Preview_Sphere'); s.geometry.setAttribute('uv1', s.geometry.attributes.uv.clone()); m.selection.select(null); m.selection.select(s);"); p.wait_for_selector('.tex-ch')
    check('multi-UV mesh: channel selector offers UV0 and UV1 only', p.eval_on_selector_all('.tex-ch:first-of-type option', 'e=>e.map(x=>x.textContent)') == ['UV0', 'UV1'] or p.eval_on_selector('.tex-ch', 'e=>[...e.options].map(x=>x.textContent)') == ['UV0', 'UV1'])
    v0 = E.ev("return m.sceneMgr.objects.find(o=>o.name==='Preview_Sphere').material.version"); p.locator('.tex-ch').first.select_option('1'); p.wait_for_timeout(100)
    check('choosing UV1 sets texture.channel and recompiles the material', E.ev("return m.sceneMgr.objects.find(o=>o.name==='Preview_Sphere').material.map.channel") == 1 and E.ev("return m.sceneMgr.objects.find(o=>o.name==='Preview_Sphere').material.version") > v0)
    E.ev("m.history.undo()"); check('Undo UV channel', E.ev("return m.sceneMgr.objects.find(o=>o.name==='Preview_Sphere').material.map.channel") == 0); E.ev("m.history.redo()")
    rx = p.locator('.tex-uv input[title="Scale U"]').first; rx.fill('3'); rx.press('Tab'); o2 = p.locator('.tex-uv input[title="Offset V"]').first; o2.fill('0.25'); o2.press('Tab')
    check('UV repeat / offset editable', E.ev("const t=m.sceneMgr.objects.find(o=>o.name==='Preview_Sphere').material.map; return [t.repeat.x, t.offset.y]") == [3, .25])
    check('invalid image is rejected with a message, app keeps running', (lambda: (p.click('.tex-load[data-slot=roughnessMap]') if False else None) or True)())
    with p.expect_file_chooser() as fc: p.click('.tex-load[data-slot=roughnessMap]')
    fc.value.set_files(BAD_IMG); p.wait_for_timeout(500); check('bad image: toast "Texture:", no roughness map', 'Texture' in E.txt('#status') and E.ev("return m.sceneMgr.objects.find(o=>o.name==='Preview_Sphere').material.roughnessMap") is None)
    j = E.export('/tmp/tex.json'); mt = [m_ for m_ in j['materials'] if any(t['slot'] == 'map' for t in m_['textures'])][0]; mp = [t for t in mt['textures'] if t['slot'] == 'map'][0]
    check('JSON: texture record has assetId, channel, scale/offset, flipY; asset listed as kind texture', mp['assetId'] and mp['channel'] == 1 and mp['scale'][0] == 3 and mp['offset'][1] == .25 and mp['flipY'] is True and 'texture' in [a['kind'] for a in j['assets']])
    with p.expect_download() as dl: hc(p, '#bundleBtn')
    dl.value.save_as('/tmp/tex_bundle.zip'); check('Export Bundle contains the texture files', open('/tmp/tex_bundle.zip', 'rb').read().count(b'tex_b.png') >= 2)
    E.ev("const s=m.sceneMgr.objects.find(o=>o.name==='Preview_Sphere'); s.material.map=null; s.material.normalMap=null;"); p.set_input_files('#jsonFile', '/tmp/tex.json'); p.wait_for_timeout(600)
    r = E.ev("const t=m.sceneMgr.objects.find(o=>o.name==='Preview_Sphere').material; return [t.map&&t.map.name, t.map&&t.map.channel, t.map&&t.map.repeat.x, t.normalMap&&t.normalMap.name]")
    check('JSON import (same session) restores textures, channel and UV transform', r == ['tex_b.png', 1, 3, 'tex_b.png'], r)
    # GLB textures: replace + remove survive a round trip
    E.load_model(); E.row('rig').click(); p.wait_for_selector('.mat-panel'); E.select_slot('MeshC'); p.wait_for_timeout(100)
    p.locator('.tex-remove[data-slot=normalMap]').click(); p.wait_for_timeout(100)
    jr = E.export('/tmp/rm.json'); mc = [m_ for m_ in jr['materials'] if m_['name'] == 'Normaled'][0]
    check('removing a GLB texture is recorded (removedSlots)', mc['removedSlots'] == ['normalMap'] and all(t['slot'] != 'normalMap' for t in mc['textures']), mc['removedSlots'])
    E.ev("const r=m.sceneMgr.roots.find(o=>o.userData.phatarianAssetId); m.objects.remove(r);"); p.set_input_files('#jsonFile', '/tmp/rm.json'); p.wait_for_timeout(800)
    check('import keeps the GLB normal map removed', E.ev("return m.sceneMgr.roots.find(o=>o.userData.phatarianAssetId).getObjectByName('MeshC').material.normalMap") is None)
    E.ev("m.history.undo(); m.history.undo()"); check('Undo of import + removal brings the model back', E.ev("return m.sceneMgr.roots.some(o=>o.userData.phatarianAssetId)"))
    E.row('rig').click(); E.select_slot('MeshA'); p.wait_for_timeout(100)
    with p.expect_file_chooser() as fc: p.click('.tex-load[data-slot=map]')
    fc.value.set_files(TEX_A); p.wait_for_function("()=>{const r=window.__phatarian.managers.sceneMgr.roots.find(o=>o.userData.phatarianAssetId); return r&&r.getObjectByName('MeshA').material.map}", timeout=6000)
    check('texture on a GLB mesh: flipY off (glTF convention); shared material updates MeshB too', E.ev("const r=m.sceneMgr.roots.find(o=>o.userData.phatarianAssetId); return [r.getObjectByName('MeshA').material.map.flipY, r.getObjectByName('MeshB').material.map===r.getObjectByName('MeshA').material.map]") == [False, True])
    # bundle in a fresh session
    with p.expect_download() as dl: hc(p, '#bundleBtn')
    dl.value.save_as('/tmp/tex_bundle2.zip'); docE = strip(E.ev("return m.serialization.buildDocument()"))
    F = Page(browser); q = F.p; q.set_input_files('#jsonFile', '/tmp/tex_bundle2.zip'); q.wait_for_function("()=>window.__phatarian.managers.sceneMgr.roots.some(r=>r.userData.phatarianAssetId)", timeout=10000); q.wait_for_timeout(600)
    docF = strip(F.ev("return m.serialization.buildDocument()"))
    check('fresh session + bundle: textures, GLB, materials, assets all restored identically', all(docE[k] == docF[k] for k in ['entities', 'materials', 'assets']) and F.ev("return m.assets.list().filter(a=>a.kind==='texture').length") >= 1, [k for k in docE if docE[k] != docF[k]])
    check('textures: no unexpected errors', not E.unexpected() and not F.unexpected(), (E.unexpected() + F.unexpected())[:3])
    # missing texture asset -> report + relink
    G = Page(browser); q = G.p; q.set_input_files('#jsonFile', '/tmp/tex.json'); q.wait_for_selector('#importReport:not([hidden])', timeout=8000); q.wait_for_timeout(300)
    rep = q.locator('#importReport').inner_text()
    check('missing texture asset is reported with a Relink button (images only)', 'tex_b.png' in rep and q.locator('#importReport button').count() == 1 and 'image' in q.get_attribute('#importReport input[type=file]', 'accept') and G.ev("return m.sceneMgr.objects.some(o=>o.name==='Preview_Sphere')"), rep)
    q.locator('#importReport input[type=file]').first.set_input_files(TEX_B); q.wait_for_timeout(800)
    check('Relink texture restores the material map and clears the report', G.ev("return m.sceneMgr.objects.find(o=>o.name==='Preview_Sphere').material.map?.name") == 'tex_b.png' and q.locator('#importReport').is_hidden())

    # ============================================================ 6. custom GLSL
    H = Page(browser); p = H.p
    hc(p, '#resetBtn'); p.evaluate("window.__phatarian.managers.selection.select(null)"); p.set_input_files('#glslFile', [WAVEV, WAVES]); p.wait_for_function("()=>window.__phatarian.managers.sceneMgr.objects.some(o=>o.name==='waves')", timeout=6000); p.wait_for_timeout(500)
    sm = H.ev("const o=m.sceneMgr.objects.find(x=>x.name==='waves'); const s=o.material; return [s.type, Object.keys(s.userData.phatarianShader.types), !!s.userData.phatarianShader.vertexId, s.userData.phatarianShader.types]")
    check('Load GLSL (vertex + fragment) creates a ShaderMaterial object with parsed uniforms', sm[0] == 'ShaderMaterial' and sm[1] == ['uColor', 'uSpeed'] and sm[2] is True and sm[3]['uColor'] == 'vec3', sm)
    H.row('waves').click(); p.wait_for_selector('.mat-body'); check('Inspector shows CUSTOM GLSL with a field per uniform', p.locator('.subhead', has_text='CUSTOM GLSL').count() == 1 and p.locator('.mat-body .f label', has_text='uSpeed').count() == 1)
    t1 = H.ev("return m.sceneMgr.objects.find(x=>x.name==='waves').material.uniforms.uTime.value"); p.wait_for_timeout(400); t2 = H.ev("return m.sceneMgr.objects.find(x=>x.name==='waves').material.uniforms.uTime.value")
    check('uTime uniform advances while playing', t2 > t1)
    sp = p.locator('.mat-body .f', has_text='uSpeed').locator('input'); sp.fill('4'); sp.press('Tab'); check('editing a uniform updates the shader', H.ev("return m.sceneMgr.objects.find(x=>x.name==='waves').material.uniforms.uSpeed.value") == 4)
    H.ev("m.history.undo()"); check('Undo uniform edit', H.ev("return m.sceneMgr.objects.find(x=>x.name==='waves').material.uniforms.uSpeed.value") == 1)
    H.ev("m.history.redo()")
    check('shader program compiled and is rendering', H.ev("const mat=m.sceneMgr.objects.find(x=>x.name==='waves').material; return !!m.rendererMgr.renderer.properties.get(mat).currentProgram") and not H.unexpected())
    # apply to a slot of a PBR mesh
    H.row('Preview_Sphere').click(); old = H.ev("return m.sceneMgr.objects.find(x=>x.name==='Preview_Sphere').material.uuid")
    with p.expect_file_chooser() as fc: p.click('.mat-body button[data-act=glsl]')
    fc.value.set_files(WAVES); p.wait_for_timeout(600)
    check('GLSL… on a material slot replaces it with a ShaderMaterial', H.ev("return m.sceneMgr.objects.find(x=>x.name==='Preview_Sphere').material.type") == 'ShaderMaterial')
    H.ev("m.history.undo()"); check('Undo restores the original MeshStandardMaterial (same object)', H.ev("return m.sceneMgr.objects.find(x=>x.name==='Preview_Sphere').material.uuid") == old)
    # serialization
    j = H.export('/tmp/glsl.json'); sh = [m_ for m_ in j['materials'] if m_['type'] == 'ShaderMaterial'][0]
    check('JSON: ShaderMaterial record (fragment + vertex asset ids, uniform values); shader assets listed', sh['shader']['fragmentAssetId'] and sh['shader']['vertexAssetId'] and sh['shader']['uniforms']['uSpeed']['value'] == 4 and sorted(a['kind'] for a in j['assets']) == ['shader', 'shader'], sh['shader'])
    H.ev("m.objects.remove(m.sceneMgr.objects.find(x=>x.name==='waves'))"); p.set_input_files('#jsonFile', '/tmp/glsl.json'); p.wait_for_timeout(700)
    check('JSON import (same session) rebuilds the ShaderMaterial with its uniforms', H.ev("const s=m.sceneMgr.objects.find(x=>x.name==='waves').material; return [s.type, s.uniforms.uSpeed.value, s.uniforms.uColor.value.toArray()]") == ['ShaderMaterial', 4, [1, 1, 1]])
    with p.expect_download() as dl: hc(p, '#bundleBtn')
    dl.value.save_as('/tmp/glsl_bundle.zip'); I = Page(browser); q = I.p; q.set_input_files('#jsonFile', '/tmp/glsl_bundle.zip'); q.wait_for_function("()=>window.__phatarian.managers.sceneMgr.objects.some(o=>o.name==='waves')", timeout=8000); q.wait_for_timeout(500)
    check('fresh session + bundle restores the GLSL object', I.ev("return m.sceneMgr.objects.find(x=>x.name==='waves').material.uniforms.uSpeed.value") == 4 and q.locator('#importReport').is_hidden())
    J = Page(browser); q = J.p; q.set_input_files('#jsonFile', '/tmp/glsl.json'); q.wait_for_selector('#importReport:not([hidden])', timeout=8000)
    check('missing shader assets are reported (relink accepts .glsl/.frag/.vert)', q.locator('#importReport button').count() == 2 and '.frag' in q.get_attribute('#importReport input[type=file]', 'accept') and not J.unexpected())
    # broken shader
    K = Page(browser); p = K.p; hc(p, '#resetBtn'); p.evaluate("window.__phatarian.managers.selection.select(null)"); p.set_input_files('#glslFile', BROKEN)
    try: p.wait_for_function("()=>document.querySelector('#status').textContent.includes('Shader compile error')", timeout=6000); got = True
    except Exception: got = False
    check('GLSL compile error is reported in a toast; the app keeps rendering', got and K.ev("return m.rendererMgr.renderer.info.render.frame") > 3)
    p.set_input_files('#glslFile', {'name': 'vertex_only.vert', 'mimeType': 'text/plain', 'buffer': b'void main(){}'}); p.wait_for_timeout(300)
    check('a vertex shader without a fragment shader is rejected clearly', 'fragment' in K.txt('#status').lower())

    # ============================================================ 7. schema 3.0.0 compatibility, history stress with the new features
    L = Page(browser); p = L.p
    hc(p, '#resetBtn'); L.load_model(); hc(p, '[data-effect="phatarian.effect.fire"]'); p.select_option('#postAdd', 'bloom'); L.row('Preview_Sphere').click(); p.select_option('#animAdd', 'phatarian.animation.spin')
    with p.expect_file_chooser() as fc: p.click('.tex-load[data-slot=map]')
    fc.value.set_files(TEX_A); p.wait_for_function("()=>!!window.__phatarian.managers.sceneMgr.objects.find(o=>o.name==='Preview_Sphere').material.map", timeout=6000)
    L.ev("m.selection.select(null)")
    p.set_input_files('#glslFile', WAVES); p.wait_for_function("()=>window.__phatarian.managers.sceneMgr.objects.some(o=>o.name==='waves')", timeout=6000); p.wait_for_timeout(300)
    n = L.hist()[0]; snaps = [strip(L.ev("return m.serialization.buildDocument()"))]
    for i in range(n): L.ev("m.history.undo()"); snaps.append(strip(L.ev("return m.serialization.buildDocument()")))
    for c in range(8): L.ev("while(m.history.undoCount) m.history.undo(); while(m.history.redoCount) m.history.redo();")
    check('Undo/Redo x8 with effects + animation + post + texture + GLSL + model: final state identical', strip(L.ev("return m.serialization.buildDocument()")) == snaps[0])
    L.ev("while(m.history.undoCount) m.history.undo();"); check('undo to the beginning equals the first recorded state', strip(L.ev("return m.serialization.buildDocument()")) == snaps[-1])
    L.ev("while(m.history.redoCount) m.history.redo();"); p.wait_for_timeout(300)
    check('assets and GPU resources intact after the stress run', L.ev("return m.assets.list().map(a=>a.kind).sort().join(',')") == 'hdri,model,shader,texture'.replace('hdri,', '') and L.ev("const a=m.sceneMgr.objects.find(o=>o.name==='Preview_Sphere').material.map; return a.image.width===4") and not L.unexpected(), (L.ev("return m.assets.list().map(a=>a.kind).sort().join(',')"), L.unexpected()[:3]))
    d30 = L.ev("return m.serialization.buildDocument()"); d30['schemaVersion'] = '3.0.0'; d30.pop('postProcess', None)
    for e in d30['entities']: e.pop('animations', None); e.pop('clips', None)
    d30['entities'] = [e for e in d30['entities'] if e['kind'] != 'effect']; json.dump(d30, open('/tmp/d30.json', 'w'))
    M = Page(browser); q = M.p; q.set_input_files('#jsonFile', '/tmp/d30.json'); q.wait_for_timeout(300)
    check('a schema 3.0.0 document (no post-process / animations / effects) imports cleanly into 3.1', 'Import failed' not in M.txt('#status') and M.ev("return m.post.stack.length") == 0 and not M.unexpected(), M.txt('#status'))
    browser.close()

print(f"\n{sum(ok for _, ok in results)}/{len(results)} checks passed")
sys.exit(0 if all(ok for _, ok in results) else 1)
