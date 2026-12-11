"""Local fixture-only Island profile. Software WebGL/CPU throttle is NOT a phone.

QA_EXPORT=/absolute/export QA_CHROMIUM=/usr/bin/chromium python scripts/profile-island-browser.py
Optional QA_PROFILE_OUT writes JSON; QA_PROFILE_RUNS defaults to 3; QA_CPU_RATE to 4.
No remote requests, accounts, backend writes or rewards are used.
"""
import json
import os
from pathlib import Path
from playwright.sync_api import sync_playwright
from browser_export import exported_site

SETUP = """
// Anchor the palette at noon while retaining real advancing timers and RAF.
const RealDate = Date, epoch = Date.UTC(2026, 11, 10, 17), originTime = performance.now();
window.Date = class extends RealDate {
  constructor(...args) { super(...(args.length ? args : [epoch + performance.now() - originTime])); }
  static now() { return epoch + performance.now() - originTime; }
};
window.islandQA = { frames: [], created: 0, disposed: 0, released: 0, lost: 0, firstFrame: null,
  renderer: null, scene: null, longTasks: [] };
const qa = window.islandQA;
new PerformanceObserver(list => qa.longTasks.push(...list.getEntries().map(x => x.duration)))
  .observe({entryTypes: ['longtask']});
window.__THREE_DEVTOOLS__ = new EventTarget();
__THREE_DEVTOOLS__.addEventListener('observe', ({detail: object}) => {
  if (object.isScene) qa.scene = object;
  if (!object.isWebGLRenderer) return;
  qa.created++;
  qa.renderer = object;
  let released = false;
  const release = () => {
    if (!released) { qa.released++; released = true; }
    if (qa.renderer === object) { qa.renderer = null; qa.scene = null; }
  };
  const render = object.render;
  object.render = function(...args) {
    const start = performance.now();
    const result = render.apply(this, args);
    if (qa.firstFrame === null) qa.firstFrame = performance.now();
    qa.frames.push({start, duration: performance.now() - start,
      calls: this.info.render.calls, triangles: this.info.render.triangles});
    return result;
  };
  const dispose = object.dispose;
  object.dispose = function(...args) {
    qa.disposed++;
    release();
    return dispose.apply(this, args);
  };
  const lose = object.forceContextLoss;
  object.forceContextLoss = function(...args) {
    qa.lost++;
    release();
    return lose.apply(this, args);
  };
});
localStorage.setItem('@nova/islandGuide.v2:guest', 'seen');
localStorage.setItem('@nova/dailyGreeting.v1:guest', new Date().toLocaleDateString('sv-SE'));
"""

SNAPSHOT = """() => {
  const qa = islandQA, renderer = qa.renderer;
  const attrs = new Set(), clouds = new Set(); let bytes = 0, meshes = 0, cloudMeshes = 0;
  qa.scene?.traverse(node => {
    if (node.isMesh) meshes++;
    const geometry = node.geometry;
    if (!geometry) return;
    if (geometry.type === 'SphereGeometry' && geometry.parameters.radius === .78 &&
        node.material?.emissive?.getHexString() === 'dff6ff') {
      cloudMeshes += node.isInstancedMesh ? node.count : 1; clouds.add(geometry);
    }
    for (const attr of [...Object.values(geometry.attributes), geometry.index, node.instanceMatrix]) {
      if (!attr) continue;
      const buffer = (attr.isInterleavedBufferAttribute ? attr.data.array : attr.array).buffer;
      if (!attrs.has(buffer)) { attrs.add(buffer); bytes += buffer.byteLength; }
    }
  });
  return {created: qa.created, disposed: qa.disposed, released: qa.released, lost: qa.lost,
    activeRenderers: qa.created - qa.released, geometryBytes: bytes, meshes,
    cloudMeshes, cloudGeometries: clouds.size,
    geometries: renderer?.info.memory.geometries, textures: renderer?.info.memory.textures,
    programs: renderer?.info.programs?.length,
    progress: localStorage.getItem('@island/state.v2:guest')};
}"""


def percentile(values, p):
    ordered = sorted(values)
    return round(ordered[min(len(ordered) - 1, int((len(ordered) - 1) * p))], 2) if ordered else None


def sample(page):
    page.evaluate('islandQA.frames = []')
    page.wait_for_timeout(6000)
    frames = page.evaluate('islandQA.frames')
    gaps = [b['start'] - a['start'] for a, b in zip(frames, frames[1:])]
    return {**page.evaluate(SNAPSHOT), 'frames': len(frames),
            'fps': round(1000 * (len(frames) - 1) / sum(gaps), 2) if gaps else 0,
            'gapMsP50': percentile(gaps, .5), 'gapMsP95': percentile(gaps, .95),
            'submitMsP95': percentile([f['duration'] for f in frames], .95),
            'callsP50': percentile([f['calls'] for f in frames], .5),
            'trianglesP50': percentile([f['triangles'] for f in frames], .5)}


def tab(page, label):
    # Use navigation links so each cycle exercises retained tab focus/unfocus.
    page.get_by_role('button', name=label.upper() + ' tab', exact=True).click(no_wait_after=True)


def exercise(browser, origin, level, run):
    context = browser.new_context(viewport={'width': 390, 'height': 844},
                                  device_scale_factor=1, is_mobile=True, has_touch=True,
                                  service_workers='block', timezone_id='America/New_York')
    context.route('**/*', lambda r: r.continue_() if
                  r.request.url.startswith(origin + '/') and r.request.method in ('GET', 'HEAD')
                  else r.abort())
    context.route_web_socket('**/*', lambda ws: ws.close())
    context.add_init_script(SETUP + f"\nlocalStorage.setItem('@island/state.v2:guest', JSON.stringify({{level:{level},xp:35}}));")
    page = context.new_page()
    page.set_default_timeout(45000)
    errors = []
    page.on('pageerror', lambda error: errors.append(str(error)))
    cdp = context.new_cdp_session(page)
    cdp.send('Emulation.setCPUThrottlingRate', {'rate': float(os.environ.get('QA_CPU_RATE', '4'))})
    cdp.send('Performance.enable')
    page.goto(origin + '/island')
    page.wait_for_function('islandQA.firstFrame !== null', timeout=120000)
    first = page.evaluate('islandQA.firstFrame')
    # Compile shaders and finish provider hydration before the pacing sample.
    page.wait_for_timeout(2000)
    before = sample(page)
    result = {'level': level, 'run': run, 'firstFrameMs': round(first, 2), 'steady': before}
    print('SAMPLE ' + json.dumps(result), flush=True)
    if os.environ.get('QA_PROFILE_SCREENSHOTS') and run == 0:
        directory = Path(os.environ['QA_PROFILE_SCREENSHOTS'])
        directory.mkdir(parents=True, exist_ok=True)
        page.locator('canvas').first.scroll_into_view_if_needed()
        page.evaluate("Object.defineProperty(document, 'visibilityState', {configurable:true, value:'hidden'}); document.dispatchEvent(new Event('visibilitychange'))")
        page.wait_for_timeout(500)
        try:
            page.screenshot(path=str(directory / f'island-level-{level}.png'), timeout=5000)
        except Exception as error:
            print(f'Optional screenshot unavailable: {error}', flush=True)
        finally:
            page.evaluate("Object.defineProperty(document, 'visibilityState', {configurable:true, value:'visible'}); document.dispatchEvent(new Event('visibilitychange'))")
    if os.environ.get('QA_CLOUD_SHARING'):
        assert before['cloudMeshes'] > 0 and before['cloudGeometries'] * 6 == before['cloudMeshes'], before
    if run == 0 and level == 21 and int(os.environ.get('QA_CYCLES', '10')) > 0:
        original = before['progress']
        page.evaluate("Object.defineProperty(document, 'visibilityState', {configurable:true, value:'hidden'}); document.dispatchEvent(new Event('visibilitychange'))")
        page.wait_for_timeout(500)
        count = page.evaluate('islandQA.frames.length')
        page.wait_for_timeout(600)
        assert page.evaluate('islandQA.frames.length') == count, 'Island kept rendering in background'
        page.evaluate("Object.defineProperty(document, 'visibilityState', {configurable:true, value:'visible'}); document.dispatchEvent(new Event('visibilitychange'))")
        page.wait_for_function(f'islandQA.frames.length > {count}')
        assert page.evaluate(SNAPSHOT)['created'] == before['created'], 'Resume rebuilt the GL context'
        result['resume'] = 'PASS: visibility event pauses and resumes same context'
        print('RESUMED', flush=True)
        result['cycles'] = []
        for cycle in range(int(os.environ.get('QA_CYCLES', '10'))):
            tab(page, 'Discover')
            page.wait_for_timeout(1000)
            print('AWAY ' + json.dumps({'url': page.url, 'canvases': page.locator('canvas').count(), 'snapshot': page.evaluate(SNAPSHOT)}), flush=True)
            page.wait_for_function('islandQA.created === islandQA.released', timeout=30000)
            page.wait_for_timeout(600)
            assert page.evaluate('islandQA.renderer') is None
            created = page.evaluate('islandQA.created')
            page.evaluate('islandQA.frames = []; islandQA.longTasks = []')
            tab(page, 'Island')
            page.wait_for_function(f'islandQA.created > {created} && islandQA.renderer && islandQA.frames.length > 0', timeout=60000)
            page.wait_for_function('islandQA.lost >= islandQA.created - 1', timeout=30000)
            page.wait_for_timeout(800)
            assert page.evaluate(SNAPSHOT)['activeRenderers'] == 1
            assert page.evaluate(SNAPSHOT)['progress'] == original, 'Earned progress changed'
            cdp.send('HeapProfiler.collectGarbage')
            snap = page.evaluate(SNAPSHOT)
            metrics = {x['name']: x['value'] for x in cdp.send('Performance.getMetrics')['metrics']}
            snap['heapBytes'] = metrics['JSHeapUsedSize']
            snap['cycle'] = cycle + 1
            result['cycles'].append(snap)
            if os.environ.get('QA_PROFILE_OUT'):
                Path(os.environ['QA_PROFILE_OUT'] + '.checkpoint.json').write_text(json.dumps(result, indent=2) + '\n')
        result['afterCycles'] = sample(page)
        assert result['afterCycles']['geometryBytes'] == before['geometryBytes'], 'Scene buffers grew'
        # GPU uploads vary with animated frustum visibility. Context release
        # and equal complete scene buffers are the lifecycle invariants.
        assert result['afterCycles']['textures'] == before['textures'], 'GPU texture count grew'
        result['progress'] = f"PASS: synthetic level/XP unchanged after {len(result['cycles'])} tab cycles"
        # Lessons remain available without opening or walking through Island.
        tab(page, 'Discover')
        lesson = page.get_by_role('button', name='Start this lesson', exact=True)
        lesson.wait_for(state='visible')
        lesson.click(no_wait_after=True)
        page.get_by_text('Step 2 of 3', exact=False).first.wait_for()
        result['directLessons'] = 'PASS: lesson opened directly from Discover'
    assert not errors, errors
    context.close()
    return result


if __name__ == '__main__':
    results = []
    with exported_site() as origin, sync_playwright() as playwright:
        for level in [int(x) for x in os.environ.get('QA_LEVELS', '1,21').split(',')]:
            for run in range(int(os.environ.get('QA_PROFILE_RUNS', '3'))):
                browser = playwright.chromium.launch(executable_path=os.environ['QA_CHROMIUM'],
                    args=['--no-sandbox', '--enable-unsafe-swiftshader', '--use-gl=angle', '--use-angle=swiftshader']
                    + json.loads(os.environ.get('QA_BROWSER_ARGS', '[]')))
                try:
                    result = exercise(browser, origin, level, run)
                    results.append(result)
                    print(json.dumps(result), flush=True)
                finally:
                    browser.close()
    if os.environ.get('QA_PROFILE_OUT'):
        Path(os.environ['QA_PROFILE_OUT']).write_text(json.dumps(results, indent=2) + '\n')
