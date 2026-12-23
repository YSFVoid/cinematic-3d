import * as T from 'three';

const vertexShader = 'varying vec2 at;void main(){at=uv;gl_Position=vec4(position.xy,0.,1.);}';

// exposure and contrast act before the tone curve; cool and warm tint shadows and highlights.
export const looks = {
  Clean: { exposure: 1, contrast: 1, saturation: 1, cool: [1, 1, 1], warm: [1, 1, 1], bloom: .04, vignette: .25, grain: .008 },
  Commercial: { exposure: 1.02, contrast: 1.12, saturation: 1.06, cool: [.95, 1, 1.05], warm: [1.02, 1, .98], bloom: .07, vignette: .6, grain: .014 },
  Rain: { exposure: 1.3, contrast: 1.09, saturation: 1.1, cool: [.90, 1.02, 1.05], warm: [1.03, 1, .965], bloom: .10, vignette: .75, grain: .022 },
  Noir: { exposure: 1.1, contrast: 1.3, saturation: .12, cool: [.98, 1, 1.03], warm: [1, 1, 1], bloom: .08, vignette: .9, grain: .035 },
};

// Averages many instants on a linear target. Each gets its own moment, sub-pixel shift and spot on the lens,
// so motion blur, clean edges and depth of field all come from the same samples.
export function makeFilm(renderer) {
  const options = { type: T.HalfFloatType, minFilter: T.LinearMipmapLinearFilter, generateMipmaps: true };
  const instant = new T.WebGLRenderTarget(4, 4, { ...options, samples: 4 });
  const total = new T.WebGLRenderTarget(4, 4, { ...options, type: T.FloatType, depthBuffer: false });
  const quad = new T.Mesh(new T.PlaneGeometry(2, 2)), stage = new T.Scene().add(quad), flat = new T.Camera();
  const side = new T.Vector3(), rise = new T.Vector3(), home = new T.Vector3();
  let width = 4, height = 4, moved;
  quad.frustumCulled = false;
  const add = new T.ShaderMaterial({
    uniforms: { image: { value: instant.texture } }, vertexShader, depthTest: false,
    blending: T.CustomBlending, blendSrc: T.OneFactor, blendDst: T.OneFactor,
    // Alpha counts the samples. The clamp keeps one hot pixel from sparkling through the average.
    fragmentShader: 'uniform sampler2D image;varying vec2 at;void main(){gl_FragColor=vec4(min(texture2D(image,at).rgb,vec3(60.)),1.);}',
  });
  const develop = new T.ShaderMaterial({
    uniforms: {
      image: { value: null }, averaged: { value: 0 }, seed: { value: 0 }, exposure: { value: 1 }, contrast: { value: 1 }, saturation: { value: 1 }, bloom: { value: 0 },
      vignette: { value: 0 }, grain: { value: 0 }, cool: { value: new T.Vector3() }, warm: { value: new T.Vector3() },
    },
    vertexShader, depthTest: false,
    fragmentShader: `
      uniform sampler2D image;
      uniform float averaged,seed,exposure,contrast,saturation,bloom,vignette,grain;
      uniform vec3 cool,warm;
      varying vec2 at;
      // Only the average counts samples in alpha. In a single instant, additive lights pile alpha up too.
      vec3 read(vec2 p,float level){vec4 c=textureLod(image,p,level);return c.rgb/mix(1.,max(c.a,1.),averaged);}
      vec3 soft(float level){
        vec2 d=exp2(level)*.75/vec2(textureSize(image,0));
        return (read(at+d,level)+read(at-d,level)+read(at+vec2(d.x,-d.y),level)+read(at-vec2(d.x,-d.y),level))*.25;
      }
      vec3 curve(vec3 x){ // Stephen Hill's ACES fit
        x=mat3(.59719,.07600,.02840,.35458,.90834,.13383,.04823,.01566,.83777)*x;
        x=(x*(x+.0245786)-.000090537)/(x*(.983729*x+.4329510)+.238081);
        return clamp(mat3(1.60475,-.10208,-.00327,-.53108,1.10813,-.07276,-.07367,-.00605,1.07602)*x,0.,1.);
      }
      void main(){
        vec3 c=read(at,0.);
        vec3 halo=soft(2.)*.3+soft(3.)*.26+soft(4.)*.2+soft(5.)*.14+soft(6.)*.1;
        c=mix(c,halo,bloom)+max(halo-.8,0.)*bloom*2.;
        vec2 q=at-.5;
        c*=1.-dot(q,q)*vignette;
        c=curve(pow(max(c,0.)*exposure*1.6,vec3(contrast)));
        float l=dot(c,vec3(.2126,.7152,.0722));
        c=max(mix(vec3(l),c,saturation)*mix(cool,warm,smoothstep(.05,.6,l)),0.);
        c=mix(c*12.92,1.055*pow(c,vec3(1./2.4))-.055,step(.0031308,c));
        gl_FragColor=vec4(c+(fract(sin(dot(gl_FragCoord.xy,vec2(12.9898,78.233))+seed)*43758.5453)-.5)*grain,1.);
      }`,
  });
  function pass(material, target) {
    quad.material = material;
    renderer.setRenderTarget(target);
    renderer.render(stage, flat);
  }
  return {
    instant,
    resize(w, h) {
      [width, height] = [w, h];
      instant.setSize(w, h);
      total.setSize(w, h);
    },
    clear() {
      const colour = renderer.getClearColor(new T.Color()), alpha = renderer.getClearAlpha();
      renderer.setClearColor(0, 0);
      renderer.setRenderTarget(total);
      renderer.clear();
      renderer.setClearColor(colour, alpha);
    },
    // Moves the camera to sample i until expose() puts it back. lens is { radius, focus } in scene units; the focus plane stays put.
    lens(camera, i, { radius, focus }) {
      camera.setViewOffset(width, height, (i * .7549 + .5) % 1 - .5, (i * .5698 + .5) % 1 - .5, width, height);
      if (!(radius > 0)) return;
      const far = radius * Math.sqrt((i * .6180 + .5) % 1), turn = i * 2.39996 * 1.7;
      const x = Math.cos(turn) * far, y = Math.sin(turn) * far;
      side.setFromMatrixColumn(camera.matrixWorld, 0);
      rise.setFromMatrixColumn(camera.matrixWorld, 1);
      home.copy(camera.position);
      camera.position.addScaledVector(side, x).addScaledVector(rise, y);
      camera.updateMatrixWorld();
      moved = camera; // rendering recomputes the matrix from position, so it stays displaced until expose()
      const m = camera.projectionMatrix.elements;
      m[8] -= m[0] * x / focus;
      m[9] -= m[5] * y / focus;
      camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert();
    },
    expose() {
      moved?.position.copy(home);
      moved = undefined;
      renderer.autoClear = false;
      pass(add, total);
      renderer.autoClear = true;
    },
    develop(look, seed, averaged) {
      const u = develop.uniforms;
      for (const [name, value] of Object.entries(look)) Array.isArray(value) ? u[name].value.set(...value) : u[name].value = value;
      u.image.value = (averaged ? total : instant).texture;
      u.averaged.value = averaged ? 1 : 0;
      u.seed.value = seed;
      pass(develop, null);
    },
  };
}
