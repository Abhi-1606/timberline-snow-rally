// glTF models in the renderer: a generated car model (compressed like npm run assets makes them) becomes the car's
// body in place of the procedural one, its wheels turn, the four Blender cars load from the manifest, and LODs
// switch with distance.
const { args, launch } = require('./support/browser.cjs');
const { loose } = require('./support/loose.cjs');
const { readFileSync } = require('node:fs');
const { pathToFileURL } = require('node:url');
const assert = require('node:assert/strict');

// A magenta box body with a morph target and four dark wheel nodes, as docs/ART.md describes.
async function carModel(wheelColor = [0.05, 0.05, 0.05, 1]) {
  const { Document, NodeIO } = await import('@gltf-transform/core');
  const { ALL_EXTENSIONS } = await import('@gltf-transform/extensions');
  const { meshopt } = await import('@gltf-transform/functions');
  const { MeshoptEncoder } = await import('meshoptimizer');
  const d = new Document(),
    buffer = d.createBuffer();
  const box = (sx, sy, sz, y) => {
    const p = [],
      index = [];
    for (let i = 0; i < 8; i++) p.push((i & 1 ? 1 : -1) * sx, y + (i & 2 ? 1 : -1) * sy, (i & 4 ? 1 : -1) * sz);
    for (const [a, b, c, e] of [
      [0, 2, 3, 1],
      [4, 5, 7, 6],
      [0, 1, 5, 4],
      [2, 6, 7, 3],
      [0, 4, 6, 2],
      [1, 3, 7, 5]
    ])
      index.push(a, b, c, a, c, e);
    return { position: new Float32Array(p), index: new Uint16Array(index) };
  };
  const acc = (type, array) => d.createAccessor().setType(type).setBuffer(buffer).setArray(array);
  const part = (shape, color, target) => {
    const primitive = d
      .createPrimitive()
      .setAttribute('POSITION', acc('VEC3', shape.position))
      .setIndices(acc('SCALAR', shape.index))
      .setMaterial(d.createMaterial().setBaseColorFactor(color));
    if (target) primitive.addTarget(d.createPrimitiveTarget().setAttribute('POSITION', acc('VEC3', target)));
    return d.createMesh().addPrimitive(primitive);
  };
  const body = box(0.9, 0.45, 2.1, 0.75);
  const dent = new Float32Array(body.position.length);
  for (let i = 0; i < 8; i++) if (i & 4) dent[i * 3 + 2] = -0.4;
  const bodyMesh = part(body, [1, 0, 1, 1], dent).setWeights([0.5]);
  const wheel = part(box(0.12, 0.32, 0.32, 0), wheelColor);
  const root = d.createNode('car').addChild(d.createNode('body').setMesh(bodyMesh));
  for (const [name, x, z] of [
    ['wheel-fl', -0.85, 1.3],
    ['wheel-fr', 0.85, 1.3],
    ['wheel-rl', -0.85, -1.3],
    ['wheel-rr', 0.85, -1.3]
  ])
    root.addChild(d.createNode(name).setTranslation([x, 0.34, z]).setMesh(wheel));
  d.createScene().addChild(root);
  await d.transform(meshopt({ encoder: MeshoptEncoder, level: 'medium' }));
  const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.encoder': MeshoptEncoder });
  return Buffer.from(await io.writeBinary(d)).toString('base64');
}

(async () => {
  const browser = await launch({ args });
  try {
    const page = await browser.newPage({ viewport: { width: 640, height: 360 } });
    const errors = [];
    page.on('pageerror', e => errors.push(e.message));
    page.on('console', m => m.type() === 'error' && errors.push(m.text()));
    const source = readFileSync('game.js', 'utf8').replace(
      loose('  resize(); setupSavedRace();'),
      `
    window.qaModels={
      open(){
        loop=()=>{};mode='practice';opponents=0;garageSave.selected=0;selectTrack(0);weatherMode=0;dayMode=0;options.damage=0;
        camera.mode='chase';state='racing';resetRace();
        Object.assign(player,{distance:course.length*.06,x:0,yaw:0,speed:0});
      },
      draw(){
        for(let i=0;i<3;i++)scene3D.render({player,racers,recovery:null,state:'racing',options:{...options,world:0,res:100,snow:0,shadow:0,detail:0},width:640,height:360,dt:1/60,
          elapsed,now:elapsed,day:trackData.daylight[0],conditions:weatherNow,roadState,cameraCut:i===0,motion:true,shake:0,camera,steering:0,renderScale:1});
        const gl=sceneCanvas.getContext('webgl')||sceneCanvas.getContext('experimental-webgl');
        const w=gl.drawingBufferWidth,h=gl.drawingBufferHeight,px=new Uint8Array(w*h*4);
        gl.readPixels(0,0,w,h,gl.RGBA,gl.UNSIGNED_BYTE,px);
        let magenta=0;for(let i=0;i<px.length;i+=4)if(px[i]>120&&px[i+2]>120&&px[i+1]<90)magenta++;
        return {magenta,error:gl.getError(),draws:scene3D.draws()};
      },
      async add(files){
        const bytes=files.map(b=>Uint8Array.from(atob(b),c=>c.charCodeAt(0)).buffer);
        await scene3D.models.add('alpine-works',bytes);
        return scene3D.models.has('alpine-works');
      },
      lod:(radius,distance)=>scene3D.models.lodFor(radius,distance),
      drive(frames){for(let i=0;i<frames;i++){player.speed=60;player.steer=.5;this.draw();}},
      carModels:()=>scene3D.carModels(),
      sky(detail){
        scene3D.render({player,racers,recovery:null,state:'racing',options:{...options,world:2,res:100,snow:2,shadow:2,detail},width:640,height:360,dt:1/60,
          elapsed,now:elapsed,day:trackData.daylight[1],conditions:trackData.weather[0],roadState,cameraCut:true,motion:true,shake:0,camera,steering:0,renderScale:1});
        const gl=sceneCanvas.getContext('webgl')||sceneCanvas.getContext('experimental-webgl');
        return {...scene3D.sky(),error:gl.getError()};
      },
      info:()=>({has:scene3D.models.has('alpine-works'),name:player.spec?.name,ready:scene3D.ready})
    };
    resize(); setupSavedRace();`
    );
    await page.route('**/game.js', r => r.fulfill({ contentType: 'text/javascript', body: source }));
    await page.goto(pathToFileURL(process.cwd() + '/index.html').href + '?dev');
    await page.evaluate(() => qaModels.open());
    // The four Blender cars (task 30) are the cars' bodies, near and far.
    await page.waitForFunction(() => qaModels.carModels().length === 4, null, { timeout: 60000 });
    const built = await page.evaluate(() => qaModels.carModels());
    assert.deepEqual(
      built.map(m => m.index),
      [0, 1, 2, 3],
      'every car has its Blender body: ' + JSON.stringify(built)
    );
    assert(
      built.every(m => m.faces > 20000 && m.simple > 2000 && m.simple < m.faces / 4),
      JSON.stringify(built)
    );
    // Real skies (task 33) light Medium and up, and Low keeps the procedural sky.
    await page.waitForFunction(() => qaModels.sky(2).loaded.length === 5, null, { timeout: 60000 });
    const lit = await page.evaluate(() => qaModels.sky(2));
    assert.deepEqual([lit.strength, lit.a, lit.b, lit.mix, lit.error], [1, 'sky-midday', 'sky-overcast', 0, 0], JSON.stringify(lit));
    assert.equal((await page.evaluate(() => qaModels.sky(0))).strength, 0, 'Low keeps cheap shading');
    const before = await page.evaluate(() => qaModels.draw());
    assert.equal(before.error, 0);
    assert(before.magenta < 50, 'the procedural car is not magenta: ' + before.magenta);
    const model = await carModel();
    assert(await page.evaluate(files => qaModels.add(files), [model, model, model]));
    const after = await page.evaluate(() => qaModels.draw());
    assert.equal(after.error, 0, 'no WebGL error while drawing the model');
    assert(after.magenta > 2000, 'the model is drawn in place of the car: ' + after.magenta + ' magenta pixels');
    // Turning the wheels every frame keeps working.
    await page.evaluate(() => qaModels.drive(30));
    assert.equal((await page.evaluate(() => qaModels.draw())).error, 0);
    // Far cars use lighter LODs.
    assert.deepEqual(await page.evaluate(() => [qaModels.lod(2.5, 10), qaModels.lod(2.5, 150), qaModels.lod(2.5, 600)]), [0, 1, 2]);
    assert.deepEqual(errors, []);
    console.log('PASS Blender cars are the bodies; a glTF car replaces the procedural one, wheels turn, LOD choice, no errors');
  } finally {
    await browser.close();
  }
})().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
