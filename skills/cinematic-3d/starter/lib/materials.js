import * as T from 'three';

// Every pattern is computed from object-space position, so procedural and imported meshes need no UVs.
// size is the width of one groove, flake or thread in the mesh's own units.
const noise = `
  float dice(vec3 p){p=fract(p*vec3(.1031,.1030,.0973));p+=dot(p,p.yxz+33.33);return fract((p.x+p.y)*p.z);}
  float cloud(vec3 p){
    vec3 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);
    return mix(mix(mix(dice(i),dice(i+vec3(1,0,0)),f.x),mix(dice(i+vec3(0,1,0)),dice(i+vec3(1,1,0)),f.x),f.y),
      mix(mix(dice(i+vec3(0,0,1)),dice(i+vec3(1,0,1)),f.x),mix(dice(i+vec3(0,1,1)),dice(i+vec3(1,1,1)),f.x),f.y),f.z);
  }`;

// How much a shadow also dims reflections, 0 to 1. Metal shows no ordinary shadow, so parts packed inside each other look flat at 0.
export const depth = { value: 0 };

// The softbox is already in the environment. A second highlight from its shadow light would sparkle.
const noGlint = coated => ['#include <lights_fragment_end>', `#include <lights_fragment_end>
  reflectedLight.directSpecular=vec3(0.);${coated ? 'clearcoatSpecularDirect=vec3(0.);' : ''}`];

// before runs once the surface normal is known and may change normal, roughnessFactor and diffuseColor.
// It can set grain (object space) to steer the anisotropic highlight.
export function pattern(material, uniforms, before) {
  const steer = material.anisotropy > 0;
  material.onBeforeCompile = shader => {
    for (const mark of ['#include <clearcoat_normal_fragment_begin>', '#include <lights_physical_fragment>', '#include <shadowmap_pars_fragment>', '#include <lights_fragment_end>'])
      if (!shader.fragmentShader.includes(mark)) throw new Error('Three.js moved ' + mark + '; update lib/materials.js');
    for (const [name, value] of Object.entries(uniforms)) shader.uniforms[name] = { value };
    shader.uniforms.depth = depth;
    shader.vertexShader = shader.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 spot,shape;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nspot=position;shape=normal;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>
        varying vec3 spot,shape;uniform mat3 normalMatrix;
        ${Object.entries(uniforms).map(([name, value]) => `uniform ${value.isVector3 ? 'vec3' : 'float'} ${name};`).join('')}${noise}`)
      .replace('#include <clearcoat_normal_fragment_begin>', `#include <clearcoat_normal_fragment_begin>
        vec3 grain=vec3(1.,0.,0.);
        {${before}}
        roughnessFactor=clamp(roughnessFactor,.03,1.);`)
      .replace('#include <lights_physical_fragment>', `#include <lights_physical_fragment>
        ${steer ? `vec3 lay=normalMatrix*grain;
        lay-=normal*dot(lay,normal);
        if(dot(lay,lay)>1e-8){material.anisotropyT=normalize(lay);material.anisotropyB=cross(normal,material.anisotropyT);}` : ''}`)
      .replace('#include <shadowmap_pars_fragment>', '#include <shadowmap_pars_fragment>\nuniform float depth;\n#include <shadowmask_pars_fragment>')
      .replace(...noGlint(material.clearcoat > 0))
      .replace('reflectedLight.directSpecular=vec3(0.);', `reflectedLight.directSpecular=vec3(0.);
        float open=mix(1.,getShadowMask(),depth);reflectedLight.indirectSpecular*=open;${material.clearcoat > 0 ? 'clearcoatSpecularIndirect*=open;' : ''}`);
  };
  // Three.js caches programs by this key; without it two patterns could share one shader.
  material.customProgramCacheKey = () => before + steer + (material.clearcoat > 0);
  return material;
}

export const metals = { steel: 0xc9cbcd, titanium: 0xa39c94, gold: 0xf2c36b, rose: 0xe8a98a, brass: 0xd6b778, copper: 0xe59a76, black: 0x2a2b2e };

// Fine grooves. about: axis of turned parts (dials, rotors, rings). along: direction of straight brushing.
export function brushed(metal, { about, along, size = .004, roughness = .3 } = {}) {
  const material = new T.MeshPhysicalMaterial({ color: metals[metal] ?? metal, metalness: 1, roughness, anisotropy: .75 });
  const axis = new T.Vector3(...(about ?? along ?? [0, 1, 0])).normalize();
  return pattern(material, { axis, size }, `
    ${about ? `float high=dot(spot,axis);vec3 out1=spot-axis*high;float far=length(out1);
      grain=cross(axis,out1);
      vec3 p=vec3(far/size,high/size,acos(clamp(dot(out1/max(far,1e-6),normalize(axis.yzx-axis*dot(axis.yzx,axis))),-1.,1.))*3.);`
    : `float run=dot(spot,axis);grain=axis;vec3 off=spot-axis*run;
      vec3 a=normalize(abs(axis.y)<.9?cross(axis,vec3(0,1,0)):cross(axis,vec3(1,0,0)));
      vec3 p=vec3(dot(off,a)/size,dot(off,cross(axis,a))/size,run/size*.012);`}
    float wide=max(length(dFdx(p.xy)),length(dFdy(p.xy)));   // grooves per pixel
    float fine=cloud(p)-.5,broad=cloud(p*vec3(.13,.13,1.)+9.)-.5;
    float near=smoothstep(1.2,.25,wide),middle=smoothstep(9.,2.,wide);
    ${about ? '' : 'float end=1.-smoothstep(.6,.95,abs(dot(normalize(shape),axis)));near*=end;middle*=end;  // no grooves where the brush would point into the surface'}
    vec3 across=cross(normal,normalize(normalMatrix*grain+1e-6));
    normal=normalize(normal+across*(fine*.16*near+broad*.10*middle));
    roughnessFactor+=broad*.12*middle+.05*(1.-near);          // grooves too small to see still scatter light
  `);
}

// Mirror finish with faint handling marks. Give it something bright to reflect.
export function polished(metal, { size = .5, roughness = .05 } = {}) {
  return pattern(new T.MeshPhysicalMaterial({ color: metals[metal] ?? metal, metalness: 1, roughness }), { size },
    'roughnessFactor+=smoothstep(.3,.9,cloud(spot/size*3.)*.6+cloud(spot/size*11.+4.)*.4)*.05;');
}

// Metallic paint: tilted flakes under a smooth clear coat. flake 0 gives solid paint.
export function paint(color, { flake = 1, size = .004, roughness = .42 } = {}) {
  const material = new T.MeshPhysicalMaterial({ color, metalness: .55 * flake, roughness, clearcoat: 1, clearcoatRoughness: .03 });
  return pattern(material, { size, flake }, `
    vec3 p=spot/size,c=floor(p);
    float near=smoothstep(1.4,.3,max(length(dFdx(p)),length(dFdy(p))));
    vec3 tilt=vec3(dice(c),dice(c+17.),dice(c+31.))-.5;
    normal=normalize(normal+normalMatrix*tilt*.55*near*flake);
    roughnessFactor=mix(roughnessFactor,.26,near*flake);
  `);
}

// 2x2 twill under lacquer. Threads run along the two object axes closest to the surface.
export function carbon({ size = .03, color = 0x15171a } = {}) {
  const material = new T.MeshPhysicalMaterial({ color, metalness: .6, roughness: .38, anisotropy: .8, clearcoat: 1, clearcoatRoughness: .04 });
  return pattern(material, { size }, `
    vec3 w=abs(shape);
    bool flatY=w.y>=w.x&&w.y>=w.z,flatX=!flatY&&w.x>=w.z;
    vec2 p=(flatY?spot.xz:flatX?spot.zy:spot.xy)/size;
    vec3 u=flatX?vec3(0,0,1):vec3(1,0,0),v=flatY?vec3(0,0,1):vec3(0,1,0);
    vec2 c=floor(p),f=fract(p)-.5;
    float phase=mod(c.x-c.y,4.);
    bool over=phase<2.;
    float near=smoothstep(.9,.25,max(length(dFdx(p)),length(dFdy(p))));
    grain=over?v:u;
    // Each visible thread bows over two cells and rounds off at its sides.
    float bow=over?(mod(phase,2.)<1.?.5-f.y:-.5-f.y):(mod(phase,2.)<1.?f.x-.5:f.x+.5);
    float roundness=over?f.x:f.y;
    normal=normalize(normal+normalMatrix*((over?v:u)*bow*.28+(over?u:v)*roundness*.35)*near);
    diffuseColor.rgb*=mix(1.,(1.-1.5*roundness*roundness)*(over?1.25:.8),near);
  `);
}

// Reflections stay at full strength while the body is clear, which plain opacity cannot do.
// shine below 1 is anti-reflective coating, which lets a cover glass show what is under it.
// refract bends what is behind it, at the cost of one more render of the scene.
export function glass({ tint = 0xffffff, density = .04, shine = 1, refract = false, thickness = .1, roughness = 0 } = {}) {
  const base = { color: tint, metalness: 0, roughness, ior: 1.52, side: T.DoubleSide };
  if (refract) {
    const clear = new T.MeshPhysicalMaterial({ ...base, transmission: 1, thickness, attenuationColor: tint, attenuationDistance: thickness / density / 10 });
    clear.onBeforeCompile = shader => { shader.fragmentShader = shader.fragmentShader.replace(...noGlint(false)); };
    return clear;
  }
  const material = new T.MeshPhysicalMaterial({ ...base, transparent: true, depthWrite: false, opacity: density, blending: T.CustomBlending, blendSrc: T.OneFactor, blendDst: T.OneMinusSrcAlphaFactor });
  material.onBeforeCompile = shader => {
    if (!shader.fragmentShader.includes('#include <opaque_fragment>')) throw new Error('Three.js moved opaque_fragment; update lib/materials.js');
    shader.fragmentShader = shader.fragmentShader.replace('#include <opaque_fragment>', `
      float coat=${shine.toFixed(3)},edge=pow(1.-saturate(abs(dot(normal,normalize(vViewPosition)))),5.);
      // Only the environment: a point light would add a hard white dot inside the softbox reflection.
      gl_FragColor=vec4(reflectedLight.indirectSpecular*coat+totalDiffuse*opacity,mix(opacity,1.,(.04+.96*edge)*coat));`);
  };
  material.customProgramCacheKey = () => 'glass' + shine;
  return material;
}

export const rubber = (color = 0x111213) => new T.MeshPhysicalMaterial({ color, roughness: .78, metalness: 0, specularIntensity: .6 });

export function fabric(color, { size = .01 } = {}) {
  const material = new T.MeshPhysicalMaterial({ color, roughness: 1, metalness: 0, sheen: 1, sheenRoughness: .45, sheenColor: new T.Color(color).lerp(new T.Color(1, 1, 1), .35) });
  return pattern(material, { size }, 'diffuseColor.rgb*=.8+.4*cloud(spot/size);');
}
