import * as T from 'three';

// Softboxes surround the origin at a distance of 1. at is [turn, lift] in degrees: turn 0 is +z, 90 is +x.
// size is [width, height], power is linear brightness. The first box also casts the shadow.
export const studios = {
  Black: {
    room: .012, floor: 0x050506, boxes: [
      { at: [38, 52], size: [.75, .75], power: 7, tint: 0xfff4e6 },
      { at: [-74, 12], size: [.16, 1.5], power: 13, tint: 0xdfeaff },
      { at: [104, 14], size: [.12, 1.5], power: 10 },
      { at: [180, 34], size: [1.5, .16], power: 9, tint: 0xdfeaff },
      { at: [-18, 4], size: [.07, 1.1], power: 2.6 },
    ],
  },
  White: {
    room: .5, floor: 0x9a9c9e, boxes: [
      { at: [35, 60], size: [.9, .9], power: 4.5 },
      { at: [-62, 25], size: [.5, 1.3], power: 2.6 },
      { at: [84, 0], size: [.55, 1.7], power: .015 }, // black flags draw the dark edges that shape metal on white
      { at: [-14, -8], size: [.3, 1.5], power: .015 },
      { at: [-112, 0], size: [.4, 1.7], power: .015 },
      { at: [180, 10], size: [.5, 1.6], power: .015 },
    ],
  },
  Dusk: {
    room: .03, sky: 0x24406e, floor: 0x0b0d13, boxes: [
      { at: [82, 16], size: [.55, .8], power: 14, tint: 0xff9a4d },
      { at: [-70, 40], size: [1.2, .9], power: 1.7, tint: 0x6fa0ff },
      { at: [178, 18], size: [1.1, .1], power: 8, tint: 0xffb57a },
    ],
  },
};

const box = new T.ShaderMaterial({
  uniforms: { glow: { value: new T.Color() }, size: { value: new T.Vector2() } }, side: T.DoubleSide,
  vertexShader: 'varying vec2 at;void main(){at=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
  fragmentShader: `
    uniform vec3 glow;uniform vec2 size;varying vec2 at;
    void main(){
      vec2 edge=min(at,1.-at)*size;                     // a real softbox is brightest in the middle and fades at its rim
      float rim=smoothstep(0.,.035,min(edge.x,edge.y));
      gl_FragColor=vec4(glow*mix(.62,1.,smoothstep(.75,0.,length(at-.5)))*rim,1.);
    }`,
});

// Prefilters the softboxes into an environment, plus one shadow light in the same place as the main box.
// Shadows cover a sphere of radius reach around centre. soft is the width of the shadow light in degrees, for averaged pictures.
export function makeStudio(renderer, scene, { reach = 3, centre = [0, 0, 0], soft = 0 } = {}) {
  const generator = new T.PMREMGenerator(renderer);
  const key = new T.DirectionalLight();
  key.target.position.set(...centre);
  key.castShadow = true;
  key.shadow.mapSize.set(1024, 1024);
  key.shadow.radius = 5;
  key.shadow.blurSamples = 10;
  key.shadow.normalBias = .01 * reach;
  Object.assign(key.shadow.camera, { left: -reach, right: reach, top: reach, bottom: -reach, near: .1 * reach, far: 8 * reach });
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = T.VSMShadowMap;
  scene.add(key, key.target);
  let target, main;
  return {
    set(name) {
      const { room, sky = 0xffffff, floor, boxes } = studios[name], stage = new T.Scene();
      const tone = new T.Color(sky).multiplyScalar(room);
      stage.background = tone;
      for (const { at: [turn, lift], size, power, tint = 0xffffff } of boxes) {
        const mesh = new T.Mesh(new T.PlaneGeometry(...size), box.clone());
        mesh.material.uniforms.glow.value.set(tint).multiplyScalar(power);
        mesh.material.uniforms.size.value.set(...size);
        mesh.position.setFromSphericalCoords(1, T.MathUtils.degToRad(90 - lift), T.MathUtils.degToRad(turn));
        mesh.lookAt(0, 0, 0);
        stage.add(mesh);
      }
      const old = target;
      target = generator.fromScene(stage, 0, .1, 10, { size: 512 });
      old?.dispose();
      stage.traverse(o => { o.geometry?.dispose(); o.material?.dispose(); });
      scene.environment = target.texture;
      scene.background = tone;
      main = boxes[0];
      key.color.set(main.tint ?? 0xffffff);
      key.intensity = main.power * main.size[0] * main.size[1] * .35;
      this.turn(0);
      return { tone, floor };
    },
    // Swings every light around the subject: a sweep of reflections with no new render of the environment.
    // Given a sample number, the shadow comes from another spot on a wide light, so averaged samples add up to a soft shadow.
    turn(degrees, sample) {
      scene.environmentRotation.y = T.MathUtils.degToRad(degrees);
      const far = sample === undefined ? 0 : soft * Math.sqrt((sample * .7549 + .5) % 1), way = sample * 2.39996;
      const [across, lift] = far ? [far * Math.cos(way), far * Math.sin(way)] : [0, 0];
      key.position.setFromSphericalCoords(3 * reach, T.MathUtils.degToRad(T.MathUtils.clamp(90 - main.at[1] - lift, 3, 87)), T.MathUtils.degToRad(main.at[0] + degrees + across)).add(key.target.position);
    },
  };
}

// A floor at y = 0 that blurs a mirror image by roughness and distance, takes shadows and fades into the backdrop.
export function makeFloor({ radius, roughness = .25, reflect = .5 }) {
  const target = new T.WebGLRenderTarget(4, 4, { type: T.HalfFloatType, generateMipmaps: true, minFilter: T.LinearMipmapLinearFilter, samples: 4 });
  const camera = new T.PerspectiveCamera(), matrix = new T.Matrix4(), look = new T.Vector3(), eyeAt = new T.Vector3();
  const uniforms = { mirror: { value: target.texture }, mirrorMatrix: { value: matrix }, backdrop: { value: new T.Color() }, reach: { value: radius }, blur: { value: roughness }, reflective: { value: reflect } };
  const material = new T.MeshStandardMaterial({ roughness: .9 });
  material.onBeforeCompile = shader => {
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = shader.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 spot;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nspot=(modelMatrix*vec4(position,1.)).xyz;');
    shader.fragmentShader = shader.fragmentShader.replace('#include <common>', `#include <common>
      varying vec3 spot;uniform sampler2D mirror;uniform mat4 mirrorMatrix;uniform vec3 backdrop;uniform float reach,blur,reflective;`)
      .replace('#include <opaque_fragment>', `
        vec4 seat=mirrorMatrix*vec4(spot,1.);
        vec2 there=seat.xy/seat.w;
        float level=blur*7.;
        vec2 d=exp2(level)*.6/vec2(textureSize(mirror,0));
        vec3 image=(textureLod(mirror,there,level).rgb*2.+textureLod(mirror,there+d,level).rgb+textureLod(mirror,there-d,level).rgb
          +textureLod(mirror,there+vec2(d.x,-d.y),level).rgb+textureLod(mirror,there-vec2(d.x,-d.y),level).rgb)/6.;
        float graze=pow(1.-saturate(dot(normal,normalize(vViewPosition))),5.);
        outgoingLight=mix(totalDiffuse,image,mix(reflective*.35,1.,graze)*reflective);
        outgoingLight=mix(outgoingLight,backdrop,smoothstep(.35,1.,length(spot.xz)/reach));
        #include <opaque_fragment>`);
  };
  const floor = new T.Mesh(new T.CircleGeometry(radius, 96).rotateX(-Math.PI / 2), material);
  floor.receiveShadow = true;
  return {
    floor,
    resize(w, h) { target.setSize(Math.ceil(w / 2), Math.ceil(h / 2)); },
    set({ tone, floor: colour }) {
      material.color.set(colour);
      uniforms.backdrop.value.copy(tone);
    },
    render(renderer, scene, eye) {
      eye.getWorldDirection(look);
      eyeAt.setFromMatrixPosition(eye.matrixWorld);
      camera.position.set(eyeAt.x, -eyeAt.y, eyeAt.z);
      camera.up.setFromMatrixColumn(eye.matrixWorld, 1);
      camera.up.y *= -1;
      camera.lookAt(eyeAt.x + look.x, -eyeAt.y - look.y, eyeAt.z + look.z);
      camera.fov = 2 * Math.atan(Math.tan(eye.fov * Math.PI / 360) * 1.1) * 180 / Math.PI; // blur reads a little past the frame
      Object.assign(camera, { aspect: eye.aspect, near: eye.near, far: eye.far });
      camera.updateProjectionMatrix();
      camera.updateMatrixWorld();
      matrix.set(.5, 0, 0, .5, 0, .5, 0, .5, 0, 0, .5, .5, 0, 0, 0, 1).multiply(camera.projectionMatrix).multiply(camera.matrixWorldInverse);
      floor.visible = false;
      renderer.setRenderTarget(target);
      renderer.render(scene, camera);
      floor.visible = true;
    },
  };
}
