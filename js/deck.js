import * as THREE from '../vendor/three.module.min.js';

// One unit is the height of the image. The screw is the local origin.
const W = 5 / 8, R = .009, STOCK = .0037, PULL = .044;
const NECK = .34 * W / 2, BATCH = 8;
const RADIUS = 28, STACK = RADIUS*2+1;
const clamp = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v));
const mix = (a, b, u) => a + (b - a) * u;
const smooth = v => (v = clamp(v), v * v * (3 - 2 * v));
const ease = v => (v = clamp(v), v * v * v * (10 + v * (6 * v - 15)));
const { sin, cos, abs, exp, sign } = Math;

// The tangent cap keeps the same width through the screw across layouts.
function profile(pin) {
  const slope = (W/2-NECK)/pin;
  const normal = 1/Math.hypot(1,slope);
  const radius = NECK*normal;
  return new THREE.Vector4(pin,slope,normal,radius);
}

function cutStock(shape) {
  const {x:pin,y:slope,w:radius} = shape;
  const xyz=[], surfaces=[], indices=[], rows=[];
  const arc = Math.atan2(1,slope);
  for (let i=0; i<=16; i++) {
    const a=arc*i/16;
    rows.push([radius*sin(a),-radius*cos(a)]);
  }
  const foot=rows.at(-1)[1];
  for (let i=1; i<=8; i++) {
    const y=mix(foot,pin,i/8);
    rows.push([NECK+slope*y,y]);
  }
  const handleEnd=rows.length;
  for (let i=1; i<20; i++) rows.push([W/2,pin+(1-R)*i/20]);
  for (let i=0; i<=6; i++) {
    const a=i*Math.PI/12;
    rows.push([W/2-R+R*cos(a),pin+1-R+R*sin(a)]);
  }
  function quad(a,b,c,d) { indices.push(a,b,c,a,c,d); }
  rows.forEach(([x,y], i) => {
    const n=xyz.length/3;
    xyz.push(-x,y,0, x,y,0, -x,y,0, x,y,0, -x,y,-STOCK, x,y,-STOCK, 0,y,0);
    surfaces.push(0,0,1,1,1,1,0);
    if (i) {
      quad(n-7,n-1,n+6,n);
      quad(n-1,n-6,n+1,n+6);
      quad(n-5,n+2,n+4,n-3);
      quad(n-4,n-2,n+5,n+3);
    }
    if (i===rows.length-1) quad(n+2,n+3,n+5,n+4);
  });
  const mesh = new THREE.InstancedBufferGeometry();
  mesh.setAttribute('position',new THREE.Float32BufferAttribute(xyz,3));
  mesh.setAttribute('edge',new THREE.Float32BufferAttribute(surfaces,1));
  mesh.setIndex(indices);
  return {mesh,handleIndices:(handleEnd-1)*24};
}

const constants = `
  uniform vec4 shape; // handle length, slope, normal.x, cap radius
  const float halfWidth = ${W/2};
  const float neck = ${NECK};
  float outline(vec2 p) {
    if (p.y < -shape.y*shape.z*shape.w) return length(p)-shape.w;
    float side = abs(p.x)-halfWidth;
    if (p.y < shape.x) side = (abs(p.x)-neck-p.y*shape.y)*shape.z;
    return max(side,p.y-shape.x-1.);
  }
`;

// Pass only the two nearest occluders to each fragment.
const stockVertex = `
  attribute float edge;
  uniform vec4 shape;
  uniform vec4 pose[${BATCH}], flex[${BATCH}], ink[${BATCH}];
  uniform vec4 tile[${BATCH}], paper[${BATCH}];
  uniform vec4 over[${2*BATCH}], gap[${2*BATCH}];
  centroid out vec3 local;
  out vec3 world;
  flat out float side;
  flat out int blade;
  flat out vec4 swatch, caster[2], spacing[2];
  flat out vec4 region, stockColor;
  void main() {
    int i = gl_InstanceID;
    blade = i;
    local = position;
    side = edge;
    swatch = ink[i];
    region = tile[i];
    stockColor = paper[i];
    for (int j=0; j<2; j++) {
      caster[j] = over[2*i+j];
      spacing[j] = gap[2*i+j];
    }
    vec4 t = pose[i], f = flex[i];
    float s = max(0.,position.y/(1.+shape.x));
    vec3 p = position;
    p.xz += f.zw*s*s;
    world = vec3(t.xy + mat2(t.z,-t.w,t.w,t.z)*p.xy,p.z+f.x);
    gl_Position = projectionMatrix * viewMatrix * vec4(world,1.);
    // Reserve a depth interval per sheet, even when the tips curl.
    gl_Position.z = (f.y - position.z) * gl_Position.w;
  }
`;

const stockFragment = constants + `
  uniform sampler2D photo[${BATCH}];
  uniform sampler2D sheet;
  uniform float detail[${BATCH}];
  uniform vec3 seam;
  centroid in vec3 local;
  in vec3 world;
  flat in float side;
  flat in int blade;
  flat in vec4 swatch, caster[2], spacing[2];
  flat in vec4 region, stockColor;

  vec3 thumbnail(vec2 uv, vec2 dx, vec2 dy) {
    if (region.z<=0.) return swatch.rgb;
    // 180 x 288 divides evenly through level 2. Keep both trilinear taps inside.
    vec2 size = vec2(textureSize(sheet,0));
    vec2 span = region.zw * size;
    float lod = clamp(log2(max(length(dx*span),length(dy*span))),0.,2.);
    vec2 inset = (.501*exp2(ceil(lod))) / span;
    return textureLod(sheet,region.xy+clamp(uv,inset,1.-inset)*region.zw,lod).rgb;
  }

  // WebGL requires constant sampler indices.
  vec3 printAt(vec2 uv, vec2 dx, vec2 dy) {
    ${Array.from({length:BATCH},(_,i)=>
      `if (blade==${i}) return textureGrad(photo[${i}],uv,dx,dy).rgb;`).join('\n    ')}
    return vec3(0.);
  }
  float grain(vec2 p) {
    vec3 a = fract(p.xyx * vec3(.1031,.1030,.0973));
    a += dot(a, a.yzx + 33.33);
    return fract((a.x + a.y)*a.z) - .5;
  }
  float contact(vec4 t, vec4 h) {
    mat2 inv = mat2(t.z,t.w,-t.w,t.z);
    vec2 q = inv * (world.xy-t.xy);
    float f = max(0.,q.y/(1.+shape.x));
    q.x -= h.y * f*f;
    float dz = max(.003, h.x + h.z * f*f - world.z);
    float ao = outline(q);
    float blur = .003 + .83*dz;
    if (ao > 3.5*blur+.012) return 0.;
    float d = outline(q - inv*vec2(.49,-.62)*dz);
    float key = 1. - smoothstep(-blur,blur*1.26,d);
    float ambient = exp(-max(ao,0.) / (.004 + .45*dz));
    return h.w * (.56 * key + .38 * ambient) / (1. + 4. * dz);
  }
  void main() {
    vec2 uv = vec2(local.x / ${W} + .5, local.y - shape.x);
    vec2 dx = dFdx(uv)*.86, dy = dFdy(uv)*.86;
    vec3 rgb;
    if (side > .5) {
      float core = smoothstep(.26,.77,-local.z / ${STOCK});
      rgb = mix(swatch.rgb,vec3(.72,.70,.65),core*(uv.y < 0. ? .28 : .87));
    } else if (uv.y < 0.) {
      float n = grain(floor(local.xy*1340.));
      rgb = swatch.rgb*(1.+.045*n)+.0015*n;
    } else {
      float t = detail[blade];
      if (t>=1.) rgb = printAt(uv,dx,dy);
      else {
        rgb = thumbnail(uv,dx,dy);
        if (t>0.) rgb = mix(rgb,printAt(uv,dx,dy),t);
      }
    }
    float shade = 0.;
    for (int j=0; j<2; j++) {
      if (spacing[j].w>0.) shade=max(shade,contact(caster[j],spacing[j]));
    }
    if (side>.5) shade *= .46;
    float coverage = 1.;
    if (seam.x!=0. && blade==0) {
      float width = min(halfWidth,neck+max(0.,world.y)*shape.y);
      float edgeX = max(.0,width+.038-.18*max(0.,world.y));
      float d = seam.x*world.x - (1.-seam.y)*edgeX;
      if (seam.z>.5) coverage = smoothstep(-.008,.008,d);
      shade = max(shade,.57*seam.y*exp(-abs(d)*49.));
    }
    vec3 edgeInk = mix(stockColor.rgb,vec3(.72,.70,.65),uv.y<0. ? .12 : .36);
    gl_FragColor = vec4(mix(rgb*swatch.a*(1.-shade),edgeInk,stockColor.a),coverage);
    #include <colorspace_fragment>
  }
`;

// MAX blending keeps overlapping shadows from turning black.
const shadowVertex = `
  attribute vec4 castPose;
  attribute float castLift;
  uniform vec4 shape;
  uniform float floorZ;
  varying vec2 v;
  varying vec2 bounds;
  varying float lift;
  void main() {
    float pad=.04+castLift*.86;
    bounds=position.xy*2.;
    lift=castLift;
    v.x=position.x*(${W}+2.*pad);
    v.y=mix(-shape.w-pad,1.+shape.x+pad,position.y+.5);
    vec4 t=castPose;
    vec2 p=t.xy+mat2(t.z,-t.w,t.w,t.z)*v;
    gl_Position=projectionMatrix*viewMatrix*vec4(p,floorZ,1.);
  }
`;
const shadowFragment = constants + `
  varying vec2 v;
  varying vec2 bounds;
  varying float lift;
  void main() {
    float a=.008+lift*.31;
    float d=outline(v);
    if (v.y>shape.x) {
      float r=${R}+.6*a;
      vec2 q=vec2(abs(v.x)-halfWidth,v.y-shape.x-1.)+r;
      d=length(max(q,0.))+min(max(q.x,q.y),0.)-r;
    }
    float soft=1.-smoothstep(-a*2.,a*2.3,d);
    float near=1.-smoothstep(-a*.75,a*.83,d);
    float fade=1.-smoothstep(.37,.68,lift);
    fade*=1.-smoothstep(.94,.995,max(abs(bounds.x),abs(bounds.y)));
    gl_FragColor=vec4(0.,0.,0.,fade*(.21*soft+.22*near)/(1.+lift*2.));
  }
`;

// Coordinates are in screw radii.
const screwFragment = `
  varying vec2 v;
  uniform float reveal;
  void main() {
    vec2 p = v * 2.;
    float r = length(p);
    float aa = fwidth(r)*.62;
    vec2 l = vec2(-.58,.815);
    float a = dot(p,l) / max(.001,r);
    float shadow = length(p - vec2(.09,-.17));
    float alpha = .64 * (1.-smoothstep(.87,1.47,shadow));
    float metal = .49 + .19*a + .25*cos(6.*a+.7) + .10*sin(a*12.);
    metal += sin(139.*r)*.038 + sin(75.*r)*.022;
    metal = mix(metal,.43+.41*a,smoothstep(.78,.85,r));
    metal = mix(metal,.075,smoothstep(.9,.99,r));
    vec2 q = vec2(dot(p,vec2(.866,.5)),dot(p,vec2(-.5,.866)));
    float slot = max(abs(q.x)-.69, abs(q.y)-.087);
    metal = mix(metal, .56 - .41*sign(q.y), 1.-smoothstep(.0,aa*1.7,slot));
    metal = mix(metal, .022, 1.-smoothstep(-aa,aa,slot));
    float head = 1.-smoothstep(1.-aa,1.+aa,r);
    gl_FragColor = vec4(vec3(.97,.995,1.)*metal*head, reveal*mix(alpha,1.,head));
    #include <colorspace_fragment>
  }
`;
const planeVertex = `
  varying vec2 v;
  void main() {
    v = position.xy;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.);
  }
`;

function makeStudio(canvas,items) {
  const options={alpha:true,antialias:true};
  const context=canvas.getContext('webgl2',options);
  if (!context) throw new Error('The swatch deck requires WebGL2, which is unavailable on this device.');
  const renderer=new THREE.WebGLRenderer({canvas,context,...options});
  const scene=new THREE.Scene(), floor=new THREE.Scene();
  const camera=new THREE.PerspectiveCamera(16,1,.1,30);
  const shape=profile(1);
  const gl=renderer.getContext();

  // Some browsers ignore the MSAA request.
  let target, resolve;
  if (gl.getParameter(gl.SAMPLES)<2 && renderer.capabilities.maxSamples>=2) {
    target=new THREE.WebGLRenderTarget(1,1,{samples:Math.min(4,renderer.capabilities.maxSamples)});
    resolve=new THREE.Mesh(new THREE.PlaneGeometry(2,2),new THREE.ShaderMaterial({
      uniforms:{frame:{value:target.texture}},depthTest:false,depthWrite:false,
      vertexShader:`varying vec2 st;
        void main(){ st=uv; gl_Position=vec4(position.xy,0.,1.); }`,
      fragmentShader:`varying vec2 st; uniform sampler2D frame;
        void main(){ gl_FragColor=texture2D(frame,st); }`
    }));
    resolve.frustumCulled=false;
  }
  function output(shader) {
    return target ? shader.replace('#include <colorspace_fragment>',
      'gl_FragColor=sRGBTransferOETF(gl_FragColor);') : shader;
  }

  const shadowMap=new THREE.WebGLRenderTarget(1,1,{depthBuffer:false});
  const floorZ=-STOCK*STACK-.034;
  const silhouette=new THREE.InstancedBufferGeometry();
  const plane=new THREE.PlaneGeometry(1,1);
  silhouette.setIndex(plane.index);
  silhouette.setAttribute('position',plane.attributes.position);
  const poses=new THREE.InstancedBufferAttribute(new Float32Array(items.length*4),4);
  const lifts=new THREE.InstancedBufferAttribute(new Float32Array(items.length),1);
  silhouette.setAttribute('castPose',poses.setUsage(THREE.DynamicDrawUsage));
  silhouette.setAttribute('castLift',lifts.setUsage(THREE.DynamicDrawUsage));
  const shadows=new THREE.Mesh(silhouette,new THREE.ShaderMaterial({
    vertexShader:shadowVertex,fragmentShader:shadowFragment,
    uniforms:{shape:{value:shape},floorZ:{value:floorZ}},
    transparent:true,depthWrite:false,depthTest:false,
    blending:THREE.CustomBlending,blendEquation:THREE.MaxEquation,
    blendSrc:THREE.OneFactor,blendDst:THREE.OneFactor
  }));
  shadows.frustumCulled=false;
  floor.add(shadows);
  const backdrop=new THREE.Mesh(new THREE.PlaneGeometry(2,2),new THREE.ShaderMaterial({
    uniforms:{mask:{value:shadowMap.texture}},transparent:true,depthWrite:false,
    vertexShader:`varying vec2 st;
      void main(){ st=uv; gl_Position=vec4(position.xy,.99,1.); }`,
    fragmentShader:`varying vec2 st; uniform sampler2D mask;
      void main(){ gl_FragColor=vec4(.055,.045,.035,texture2D(mask,st).a); }`
  }));
  backdrop.frustumCulled=false;
  backdrop.renderOrder=-1;
  scene.add(backdrop);
  const screw=new THREE.Mesh(new THREE.PlaneGeometry(4,4),
    new THREE.ShaderMaterial({vertexShader:planeVertex,fragmentShader:output(screwFragment),
      uniforms:{reveal:{value:1}},depthTest:false,depthWrite:false,transparent:true}));
  screw.scale.setScalar(.036);
  screw.renderOrder=10;
  scene.add(screw);

  const sheet={value:null};
  const cards=items.map((item,i)=>({
    item,i,texture:null,detail:0,ink:new THREE.Color(item.color),hover:0,theta:0,
    bend:0,curl:0,dx:0,dy:0,z:0,base:{gone:1},from:{gone:1}
  }));

  function batch(overlay=false) {
    const records=n=>({value:new Float32Array(n*4*BATCH)});
    const mesh=new THREE.Mesh(new THREE.InstancedBufferGeometry(),new THREE.ShaderMaterial({
      vertexShader:stockVertex,fragmentShader:output(stockFragment),
      side:THREE.DoubleSide,forceSinglePass:true,transparent:overlay,depthWrite:!overlay,
      uniforms:{
        shape:{value:shape},sheet,photo:{value:Array(BATCH).fill(null)},
        tile:records(1),paper:records(1),detail:{value:new Float32Array(BATCH)},
        pose:records(1),flex:records(1),ink:records(1),over:records(2),gap:records(2),
        seam:{value:new THREE.Vector3()}
      }
    }));
    mesh.frustumCulled=false;
    scene.add(mesh);
    return mesh;
  }
  const batches=Array.from({length:Math.ceil(items.length/BATCH)},(_,i)=>{
    const mesh=batch();
    mesh.renderOrder=i;
    return mesh;
  });
  const transfer=batch(true);
  transfer.renderOrder=1;

  let width,height,scale,cx,cy,stock,dirty=true;
  const distance=5.8;
  function resize(w,h) {
    width=w; height=h;
    const ratio=Math.min(2,window.devicePixelRatio || 1);
    if (renderer.getPixelRatio()!==ratio) renderer.setPixelRatio(ratio);
    renderer.setSize(w,h,false);
    target?.setSize(canvas.width,canvas.height);
    shadowMap.setSize(Math.ceil(w*.27),Math.ceil(h*.27));
    dirty=true;
  }
  function frame(x,y,pixels,pin,open,present) {
    if (!stock || abs(shape.x-pin)>1e-7) {
      shape.copy(profile(pin));
      stock=cutStock(shape);
      for (const mesh of [...batches,transfer]) {
        // Share buffers while keeping per-batch draw ranges.
        mesh.geometry.dispose();
        const g=mesh.geometry=new THREE.InstancedBufferGeometry();
        g.setIndex(stock.mesh.index);
        g.setAttribute('position',stock.mesh.attributes.position);
        g.setAttribute('edge',stock.mesh.attributes.edge);
      }
      dirty=true;
    }
    const eyeX=mix(-4.5,-1.14,open)*(1-present), eyeY=mix(1.54,1.32,open);
    if (x!==cx || y!==cy || pixels!==scale ||
        eyeX!==camera.position.x || eyeY!==camera.position.y) dirty=true;
    cx=x; cy=y; scale=pixels;
    camera.position.set(eyeX,eyeY,distance);
    camera.aspect=width/height;
    camera.fov=360/Math.PI*Math.atan(height/(2*scale*distance));
    camera.updateProjectionMatrix();
    const m=camera.projectionMatrix.elements;
    m[8]=1-2*(cx+scale*eyeX)/width;
    m[9]=2*(cy-scale*eyeY)/height-1;
    camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert();
    camera.updateMatrixWorld();
  }

  function pixels(z) { return scale*distance/(distance-z); }
  function point(x,y,z) {
    const k=pixels(z);
    return {x:cx+x*k+camera.position.x*(scale-k),
            y:cy-y*k-camera.position.y*(scale-k)};
  }
  function locate(x,y,z) {
    const origin=point(0,0,z);
    return [(x-origin.x)/pixels(z),(origin.y-y)/pixels(z)];
  }
  function project(card,x,y) {
    const s=Math.max(0,y/(1+shape.x))**2;
    x+=card.bend*s;
    return point(card.dx+card.c*x+card.s*y,card.dy-card.s*x+card.c*y,card.z+card.curl*s);
  }
  function rect(card) {
    if (!card) return {x:0,y:0,width:0,height:0};
    const pts=[];
    for (const x of [-W/2,W/2]) for (const y of [shape.x,shape.x+1]) pts.push(project(card,x,y));
    const xs=pts.map(p=>p.x),ys=pts.map(p=>p.y);
    const x=Math.min(...xs),y=Math.min(...ys);
    return {x,y,width:Math.max(...xs)-x,height:Math.max(...ys)-y};
  }
  function inside(card,x,y) {
    const [u,v]=locate(x,y,card.z);
    const a=u-card.dx,b=v-card.dy;
    const along=a*card.s+b*card.c;
    const across=a*card.c-b*card.s-card.bend*Math.max(0,along/(1+shape.x))**2;
    if (along < -shape.y*shape.z*shape.w) return across*across+along*along<shape.w**2;
    return abs(across)<Math.min(W/2,NECK+shape.y*along) && along<shape.x+1;
  }

  // Project the support bounds of an oriented section, padded for curl.
  function inView(b,x,y,z,low,high,pad) {
    const k=pixels(z), mid=(low+high)*.5, half=(high-low)*.5;
    const px=cx+k*(x+b.s*mid)+camera.position.x*(scale-k);
    const py=cy-k*(y+b.c*mid)-camera.position.y*(scale-k);
    const rx=k*(abs(b.c)*W/2+abs(b.s)*half+pad);
    const ry=k*(abs(b.s)*W/2+abs(b.c)*half+pad);
    return px+rx>=0 && px-rx<=width && py+ry>=0 && py-ry<=height;
  }

  function write(array,i,x,y,z,w) {
    const j=i*4;
    array[j]=x; array[j+1]=y; array[j+2]=z; array[j+3]=w;
  }
  function place(mesh,j,b,layer,first,second,next) {
    const u=mesh.material.uniforms;
    u.photo.value[j]=b.texture;
    u.detail.value[j]=b.detail;
    const tile=b.item.tile, atlas=sheet.value?.image;
    if (atlas && tile) {
      const w=atlas.width,h=atlas.height;
      write(u.tile.value,j,tile.x/w,1-(tile.y+tile.h)/h,tile.w/w,tile.h/h);
    } else u.tile.value[j*4+2]=0;
    // Filter across adjacent sheet edges when their projected pitch is small.
    const ink=b.ink, left=first?.ink || ink, right=next?.ink || ink;
    const t=clamp(1/(scale*renderer.getPixelRatio()*STOCK*1.8),.09,.32);
    write(u.paper.value,j,
      ink.r+t*(left.r+right.r-2*ink.r),ink.g+t*(left.g+right.g-2*ink.g),
      ink.b+t*(left.b+right.b-2*ink.b),first ? b.edgeMix : 0);
    write(u.pose.value,j,b.dx,b.dy,b.c,b.s);
    write(u.flex.value,j,b.z,layer,b.bend,b.curl);
    write(u.ink.value,j,b.ink.r,b.ink.g,b.ink.b,b.light);
    for (let i=0;i<2;i++) {
      const p=i===0 ? first : second;
      const slot=j*2+i;
      if (p) {
        write(u.over.value,slot,p.dx,p.dy,p.c,p.s);
        write(u.gap.value,slot,p.z,p.bend,p.curl,p.weight);
      } else u.gap.value[slot*4+3]=0;
    }
  }

  // Compare against the last rendered mask to catch accumulated sub-texel motion.
  const cache=new Float32Array(cards.length*5);
  let shadowCount=0;
  function updateShadows(n) {
    const epsilon=.28*width/(shadowMap.width*scale);
    let changed=dirty || n!==shadowCount;
    for (let i=0;!changed && i<n;i++) {
      const j=4*i,k=5*i,a=poses.array;
      const shift=abs(cache[k]-a[j])+abs(cache[k+1]-a[j+1]);
      const spin=abs(cache[k+2]-a[j+2])+abs(cache[k+3]-a[j+3]);
      changed=shift+spin*(1+shape.x)+abs(cache[k+4]-lifts.array[i])>epsilon;
    }
    backdrop.visible=n!==0;
    if (!changed) return;
    dirty=false;
    shadowCount=n;
    if (!n) return;
    for (let i=0;i<n;i++) {
      for (let j=0;j<4;j++) cache[5*i+j]=poses.array[4*i+j];
      cache[5*i+4]=lifts.array[i];
    }
    poses.needsUpdate=lifts.needsUpdate=true;
    silhouette.instanceCount=n;
    renderer.setRenderTarget(shadowMap);
    renderer.render(floor,camera);
  }

  function draw(order,blend,pinY,reveal) {
    let count=0,n=0,first,second;
    const tip=shape.x+1;
    for (const mesh of batches) {
      mesh.visible=false;
      mesh.material.uniforms.photo.value.fill(null);
      mesh.geometry.setDrawRange(0,stock.handleIndices);
      mesh.material.uniforms.seam.value.set(0,0,0);
    }
    for (let i=0;i<order.length;i++) {
      const b=order[i];
      const lift=Math.max(.008,b.z-floorZ);
      const sx=b.dx+lift*.365, sy=b.dy-lift*.44;
      if (lift<.68 && inView(b,sx,sy,floorZ,-shape.w,tip,.04+lift*.86)) {
        poses.setXYZW(n,sx,sy,b.c,b.s);
        lifts.setX(n++,lift);
      }
      const pad=.005+abs(b.bend)+b.curl;
      b.inView=inView(b,b.dx,b.dy,b.z,-shape.w,tip,pad);
      if (!b.inView) continue;
      const mesh=batches[Math.floor(count/BATCH)], j=count%BATCH;
      mesh.visible=true;
      mesh.geometry.instanceCount=j+1;
      if (mesh.geometry.drawRange.count!==Infinity && inView(b,b.dx,b.dy,b.z,shape.x,tip,pad))
        mesh.geometry.setDrawRange(0,Infinity);
      place(mesh,j,b,-.8+count*1.65/Math.max(STACK,order.length),first,second,order[i+1]);
      second=first;
      first=b;
      count++;
    }
    transfer.visible=blend>0 && count>1;
    transfer.material.uniforms.photo.value[0]=null;
    if (transfer.visible) {
      place(transfer,0,order[1],-.9);
      transfer.geometry.instanceCount=1;
      const side=sign(order[1].theta-order[0].theta);
      batches[0].material.uniforms.seam.value.set(side,blend*2,0);
      transfer.material.uniforms.seam.value.set(side,blend*2,1);
    }
    screw.visible=reveal>0 && count>0;
    screw.material.uniforms.reveal.value=reveal;
    screw.position.set(0,pinY,.003);
    updateShadows(n);
    renderer.setRenderTarget(target || null);
    renderer.render(scene,camera);
    if (target) {
      renderer.setRenderTarget(null);
      renderer.render(resolve,camera);
    }
  }
  function dispose() {
    for (const mesh of [...scene.children,shadows,resolve]) {
      mesh?.material.dispose();
      mesh?.geometry.dispose();
    }
    for (const mesh of [...batches,transfer]) mesh.material.uniforms.photo.value.fill(null);
    target?.dispose();
    shadowMap.dispose();
    renderer.dispose();
  }
  return {cards,renderer,sheet,resize,frame,locate,rect,inside,draw,dispose,distance};
}

// Friction holds the inner leaves back at the start of the flick.
function peel(t,d) {
  if (t===0 || t===1) return t;
  const delay = .38*exp(-abs(d)*.12) + (d<0 ? .038 : 0);
  const u = clamp((t-delay)/(.97-delay));
  return ease(u*1.32) + .018 * sin(Math.PI*smooth((u-.51)/.49));
}

function fanAngle(d,count) {
  const n=abs(d);
  // Small selections keep a modest pitch even with only two neighbours.
  const sparse = .25*n+.025*smooth(n);
  const dense = .146*smooth(n)+1.88*(1-exp(-.081*n));
  return sign(d)*mix(sparse,dense,smooth((count-9)/9));
}

// Exact solution of a critically damped spring, independent of refresh rate.
function spring(x,v,target,speed,dt) {
  const offset=x-target, k=v+speed*offset, fall=exp(-speed*dt);
  const next=target+(offset+k*dt)*fall, velocity=(v-k*speed*dt)*fall;
  return abs(next-target)<.0001 && abs(velocity)<.002 ? [target,0] : [next,velocity];
}

function makePrints(studio,sheet,wake) {
  const atlas={item:{img:sheet}};
  const cache=new Set(), decoding=new Map(), fading=new Set();
  const anisotropy=studio.renderer.capabilities.getMaxAnisotropy();
  // Phones show fewer blades and have less texture memory.
  const far=matchMedia('(max-width: 760px)').matches ? 9 : 19, capacity=far*2+10;
  let wanted=[], list, center, reach=4, disposed=false;

  function focus(cards,index) {
    const i=Math.round(index);
    if (list===cards && center===i) return;
    list=cards; center=i;
    const previous=wanted;
    const span=reach*2+1, start=clamp(i-reach,0,Math.max(0,cards.length-span));
    wanted=cards.slice(start,start+span).sort((a,b)=>abs(a.slot-i)-abs(b.slot-i));
    for (let j=wanted.length-1;j>=0;j--) {
      const b=wanted[j];
      if (cache.delete(b)) cache.add(b);
    }
    if (sheet) wanted.unshift(atlas);
    for (const b of previous) if (!wanted.includes(b)) b.decoded=null;
  }

  async function decode(b) {
    const image=new Image();
    decoding.set(b,image);
    try {
      if (/^(https?:)?\/\//i.test(b.item.img)) image.crossOrigin='anonymous';
      image.decoding='async';
      image.src=b.item.img;
      await image.decode();
      if (!disposed && wanted.includes(b)) b.decoded=image;
    } catch {
      b.failed=true;
    } finally {
      decoding.delete(b);
      if (!disposed) wake();
    }
  }

  function release(b) {
    cache.delete(b);
    fading.delete(b);
    b.texture.dispose();
    b.texture=null;
    b.detail=0;
  }
  function upload(b,instant) {
    const texture=new THREE.Texture(b.decoded);
    b.decoded=null;
    texture.colorSpace=THREE.SRGBColorSpace;
    if (b!==atlas) texture.anisotropy=anisotropy;
    texture.needsUpdate=true;
    try {
      studio.renderer.initTexture(texture);
    } catch {
      texture.dispose();
      b.failed=true;
      return;
    }
    b.texture=texture;
    if (b===atlas) {
      studio.sheet.value=texture;
    } else {
      if (cache.size>=capacity) release(cache.values().next().value);
      cache.add(b);
      if (instant) b.detail=1;
      else fading.add(b);
    }
  }
  function update(dt,slow,instant) {
    for (const b of fading) {
      b.detail=Math.min(1,b.detail+dt/.14);
      if (b.detail===1) fading.delete(b);
    }
    if (!slow) return fading.size>0;
    let uploaded=false;
    for (const b of wanted) {
      if (b.texture || b.failed || decoding.has(b)) continue;
      if (b.decoded) {
        if (uploaded) return true;
        upload(b,instant);
        uploaded=true;
      } else if (!b.item.img) b.failed=true;
      else if (decoding.size<3) decode(b);
    }
    return fading.size>0;
  }
  function progress() {
    return wanted.length ? wanted.filter(b=>b.texture || b.failed).length/wanted.length : 1;
  }
  function lost() {
    // Keep decoded sources nearby, but pace their uploads again after restoration.
    for (const b of cache) {
      if (wanted.includes(b)) b.decoded=b.texture.image;
      release(b);
    }
    if (atlas.texture) {
      atlas.decoded=atlas.texture.image;
      atlas.texture.dispose();
      atlas.texture=studio.sheet.value=null;
    }
  }
  function dispose() {
    disposed=true;
    for (const image of decoding.values()) image.removeAttribute('src');
    for (const b of cache) release(b);
    atlas.texture?.dispose();
    atlas.texture=studio.sheet.value=null;
    for (const b of wanted) b.decoded=null;
  }
  function restoreSheet() {
    if (atlas.decoded) upload(atlas,true);
  }
  // The loading screen waits for the front nine; the rest follow once it is done.
  function widen() {
    if (reach===far) return;
    reach=far;
    const i=center;
    center=undefined;
    if (list) focus(list,i);
    wake();
  }
  return {focus,widen,update,progress,lost,restoreSheet,dispose};
}

export async function createDeck(canvas, items, {
  anchor={}, top, pivot=.93, reducedMotion=false, onActive, onHover, onSelect, onProgress,
  sheet, initial=Math.floor(items.length/2)
}={}) {
  const studio=makeStudio(canvas,items);
  const cards=studio.cards;
  let visible=cards.slice();
  const order=cards.slice();
  let index=clamp(Number.isFinite(initial) ? Math.round(initial) : 0,0,Math.max(0,cards.length-1));
  let target=index, velocity=0, registration=0, sweeping=false;
  let active=null, hover=null, drag=null, snapTimer=0;
  let opening=0, frozen=false, playing=false, finishOpen, hold=.35;
  let filter=1, pending=null, chosen=null, presenting=0, direction=0, finishPresent, transition;
  let frameId=0, previous=0, dead=false;
  let paused=false, contextLost=false, ready=false, progress=0, finishLoading;
  const prints=makePrints(studio,sheet,request);
  const suspended=()=>dead || paused || contextLost || document.hidden;
  let w,h,layout={...anchor}, topEdge=top, pivotY=pivot;
  const oldAction=canvas.style.touchAction;
  canvas.style.touchAction='pan-y pinch-zoom';

  const limit = value => clamp(value,0,Math.max(0,visible.length-1));
  function announce() {
    const i=Math.round(index), current=visible[i] || null;
    if (active!==current) {
      active=current;
      if (active) onActive?.(active.item,i);
    }
  }

  function render(dt=0) {
    if (suspended()) return;
    const portrait = clamp((1.05-w/h)/.45);
    const imageH = Math.max(1,h*(layout.height ?? mix(.68,Math.min(.61,w/h*1.17),portrait)));
    const x = w*(layout.x ?? mix(.64,.5,portrait));
    const y = h*(topEdge ?? mix(.11,.17,portrait));
    const lift = ease(presenting);
    const close = ease((presenting-.09)/.91);
    const unfurl = ease((opening-.04)/.78);
    const pin = Math.max(.001,(pivotY*h-y)/imageH-1);
    const screwY = y+imageH*(1+pin);
    studio.frame(x,screwY,imageH,pin,unfurl,lift);
    const exit = Math.max(0,(h-screwY)/imageH)+.9;
    const sink = close*(1.8+pin+h/imageH);
    const pivot = -sink;
    const restZ = -STOCK*(STACK-1);
    // Register one upright print even when the target is fractional.
    const offset = abs(index-target)<.012 && !drag?.moved ? Math.round(index)-index : 0;
    if (dt) registration=mix(registration,offset,1-exp(-28*dt));
    else if (reducedMotion) registration=offset;
    if (abs(registration-offset)<.0001) registration=offset;
    const focus = index+registration;
    const frac = focus - Math.floor(focus);
    const crossing = smooth((Math.min(frac,1-frac)-.35)/.15);
    const weight = ease(filter);
    const count = Math.max(1,visible.length);
    // Clamp the outside leaves onto their neighbours before culling them.
    // Near either end the closed book borrows extra leaves from the longer side.
    const start=clamp(focus-RADIUS,0,Math.max(0,count-STACK));
    const end=Math.min(count-1,start+STACK-1);
    let moving=registration!==offset;
    order.length=0;
    for (const b of cards) {
      const k=b.slot, distance=k-focus;
      const hidden=k<0 || k<=start-1 || k>=end+1 ||
        (unfurl===1 && abs(distance)>=RADIUS+1);
      if (hidden && (filter===1 || b.from.gone===1)) {
        b.base.gone=1;
        b.hover=b.bend=b.curl=0;
        b.inView=false;
        continue;
      }
      const stackD=clamp(k,start,end)-focus;
      const d=clamp(stackD,-RADIUS,RADIUS), n=abs(d);
      const edge=smooth(RADIUS-n);
      const selected = chosen===b;
      const hoverTarget = hover===b && !hidden && b!==active && !chosen ? unfurl*edge : 0;
      b.hover = reducedMotion ? hoverTarget : mix(b.hover,hoverTarget,1-exp(-19*dt));
      if (abs(b.hover-hoverTarget)<.001) b.hover=hoverTarget;
      else moving=true;

      const pull = 1-smooth(n);
      const spread = hidden ? unfurl : peel(opening,d);
      const travel = d + registration*smooth(n);
      const parting = .085 * smooth(1-abs(n-.5)*2);
      const angle = fanAngle(travel,count) + sign(d)*parting;
      const reach = hidden ? -PULL*unfurl : -(1-pull)*PULL*unfurl + b.hover*.052*edge;
      // Interleave left and right leaves in depth when closed.
      const m=abs(stackD);
      const other = d<0 ? Math.min(Math.max(m-1,0),end-focus) : Math.min(m,focus-start);
      const rank = hidden ? STACK-1 : m+other;
      const stackZ = -STOCK*rank;
      const fanZ = hidden ? Math.max(restZ,stackZ-.04) : -.045*(1-pull)-STOCK*n*1.22;
      const z = Math.max(restZ,mix(stackZ,fanZ,unfurl));
      let theta=angle*spread, slide=reach, depth=z, priority=abs(distance), gone=0;
      if (filter<1) {
        const a=b.from;
        // Reverse the fold for leaves returning from below the binding.
        if (hidden || a.gone>0) {
          const clock=hidden ? filter : 1-filter;
          const u=clamp((clock-b.delay)/.76);
          const turn=ease(u/.82);
          const drop=ease((u-.52)/.48);
          const side=sign(hidden ? a.theta : theta) || b.foldSide;
          if (hidden) {
            theta=mix(a.theta,side*Math.PI,turn);
            slide=mix(a.slide,-PULL,turn);
            gone=mix(a.gone,1,drop);
            priority=mix(a.priority,rank,smooth(u*2));
          } else {
            const start=a.gone===1 ? side*Math.PI : a.theta;
            theta=mix(theta,start,turn);
            slide=mix(slide,-PULL,turn);
            gone=a.gone*drop;
            priority=mix(priority,STACK+b.i,smooth(u*2));
          }
        } else {
          theta=mix(a.theta,theta,weight);
          slide=mix(a.slide,slide,weight);
          priority=mix(a.priority,priority,weight);
        }
        const oldZ=a.gone===1 ? restZ : a.depth;
        depth=mix(oldZ,depth,weight);
      }
      const base=b.base;
      const entering=base.gone===1;
      base.theta=theta; base.slide=slide; base.depth=depth;
      base.priority=priority; base.gone=gone;
      if (gone===1) {
        b.theta=theta;
        b.inView=false;
        b.bend=b.curl=0;
        continue;
      }
      order.push(b);
      if (selected) {
        theta*=1-lift;
        depth=mix(depth,studio.distance*(1-imageH/Math.min(.85*h,1.4*w)),lift);
        priority=-1;
      } else {
        theta*=1-close;
        depth=mix(depth,stackZ,close);
      }
      // Bending follows angular speed, with a small delayed lift at the tip.
      const omega=dt && !reducedMotion ? clamp((theta-b.theta)/dt,-14,14) : 0;
      const bend = -.0046*omega;
      const curl = abs(omega)*(.004+.0018*sin(9*d));
      if (reducedMotion || entering) {
        b.bend=b.curl=0;
      } else if (dt) {
        const response=1-exp(-32*dt);
        const taper=filter===1 ? edge : 1;
        b.bend=mix(b.bend,bend,response)*taper;
        b.curl=mix(b.curl,curl,response)*taper;
        if (abs(b.bend)+b.curl<.00012) b.bend=b.curl=0;
        else moving=true;
      }
      b.theta=theta; b.c=cos(theta); b.s=sin(theta);
      b.dx=b.s*slide;
      b.dy=b.c*slide+pivot-gone*exit;
      if (selected) {
        const [centerX,centerY]=studio.locate(w/2,h*.49,depth);
        b.dx=mix(b.dx,centerX,lift);
        b.dy=mix(b.dy-pivot,centerY-pin-.5,lift);
      }
      b.z=depth;
      b.edgeMix=1-smooth(Math.max(abs(theta)*12,unfurl*2,gone));
      b.priority=priority;
      b.weight=selected ? 1-ease(presenting*2) : 1;
      b.light=1-(hidden ? .12 : .045*(1-pull))*unfurl*(selected ? 1-lift : 1);
    }
    order.sort((a,b)=>a.priority-b.priority || a.i-b.i);
    const blend=chosen || filter<1 ? 0 : crossing*.5;
    if (order[0]) order[0].weight*=1-2*blend;
    studio.draw(order,blend,pivot,1-smooth((presenting-.055)/.13));
    return moving;
  }

  function request() {
    if (!suspended() && !frameId) {
      if (!previous) previous=performance.now();
      frameId=requestAnimationFrame(tick);
    }
  }
  function tick(now) {
    frameId=0;
    if (suspended()) return;
    const dt=clamp((now-previous)/1000,.001,.08);
    previous=now;
    if (!ready) {
      const more=prints.update(dt,true,true);
      const next=prints.progress();
      if (next>progress) onProgress?.(progress=next);
      if (next===1) {
        ready=true;
        previous=0;
        finishLoading();
        prints.widen();
      } else if (more) request();
      return;
    }
    if (playing && !frozen) {
      const pause=Math.min(hold,dt);
      hold-=pause;
      if (pause===dt && filter===1 && !direction && !pending && index===target && !velocity) {
        request();
        return;
      }
      opening=Math.min(1,opening+(dt-pause)/2.2);
      if (opening===1) playing=false;
    }
    if (filter<1) filter=clamp(filter+dt/.9);
    if (index!==target || velocity) {
      // Limit the spring displacement on long jumps so whole fans don't skip past.
      const goal=sweeping ? index+clamp(target-index,-22,22) : target;
      const speed=drag?.moved ? 42 : sweeping ? 26 : pending ? 23 : 16;
      [index,velocity]=spring(index,velocity,goal,speed,dt);
      index=limit(index);
      announce();
    }
    if (pending && abs(index-target)<.008 && filter===1) {
      index=target;
      velocity=registration=0;
      chosen=pending;
      pending=null;
      direction=1;
    }
    if (direction) {
      presenting=clamp(presenting+direction*dt/.82);
      if (presenting===1 || presenting===0) {
        direction=0;
        if (!presenting) chosen=null;
      }
    }
    if (suspended()) return;
    const slow=abs(velocity)<3 && abs(target-index)<.5 && !drag?.moved;
    if (slow) prints.focus(visible,index);
    const printing=prints.update(dt,slow,reducedMotion);
    const moving=render(dt);
    if (opening===1 && finishOpen) { finishOpen(); finishOpen=null; }
    if (!pending && !direction && finishPresent) { finishPresent(); finishPresent=null; }
    if (printing || moving || pending || direction || filter<1 || (playing&&!frozen) || index!==target || velocity) request();
    else previous=0;
  }

  function resize() {
    if (suspended() || !ready) return;
    const bounds=canvas.getBoundingClientRect();
    w=Math.max(1,bounds.width);
    h=Math.max(1,bounds.height);
    studio.resize(w,h);
    render();
  }

  function sync() {
    cancelAnimationFrame(frameId);
    frameId=previous=0;
    if (suspended()) {
      if (drag && canvas.hasPointerCapture(drag.id)) canvas.releasePointerCapture(drag.id);
      drag=null;
      return;
    }
    if (ready) prints.restoreSheet();
    resize();
    request();
  }
  function pause() {
    if (dead || paused) return;
    paused=true;
    sync();
  }
  function resume() {
    if (dead || !paused) return;
    paused=false;
    sync();
  }
  function lost(event) {
    event.preventDefault();
    contextLost=true;
    sync();
    prints.lost();
  }
  function restored() {
    contextLost=false;
    sync();
  }

  function open() {
    if (dead || opening===1) return Promise.resolve();
    frozen=false;
    finishOpen?.();
    if (reducedMotion) {
      opening=1;
      render();
      return Promise.resolve();
    }
    playing=true;
    request();
    return new Promise(resolve=>{finishOpen=resolve;});
  }
  function debugPose(name) {
    if (dead) return;
    frozen=name!=null;
    if (frozen) {
      opening=({closed:0,half:.45,open:1})[name] ?? 1;
      hold=opening===0 ? .35 : 0;
      if (opening===1) { playing=false; finishOpen?.(); finishOpen=null; }
      render();
    } else if (opening<1 && reducedMotion) open();
    else if (opening<1) { playing=true; request(); }
  }
  function setLayout({anchor,top,pivot}={}) {
    if (dead) return;
    if (anchor) layout={...layout,...anchor};
    if (top!=null) topEdge=top;
    if (pivot!=null) pivotY=pivot;
    render();
  }
  function setHover(b) {
    if (dead || hover===b) return;
    hover=b;
    onHover?.(b?.item ?? null);
    if (reducedMotion) render();
    else request();
  }
  function go(f,immediate=false) {
    if (!Number.isFinite(f) || !visible.length || pending || chosen || dead) return;
    target=limit(f);
    sweeping=abs(target-index)>RADIUS;
    if (immediate || reducedMotion) {
      index=target; velocity=0; registration=Math.round(index)-index;
      for (const b of order) b.bend=b.curl=0;
      announce();
      render();
    }
    request();
  }
  function setIndex(f,{immediate=false}={}) {
    clearTimeout(snapTimer);
    setHover(null);
    go(f,immediate);
  }
  function step(delta) { setIndex(Math.round(target)+delta); }

  function assignSlots() {
    for (const b of cards) b.slot=-1;
    visible.forEach((b,i)=>{ b.slot=i; });
  }
  function setFilter(ids) {
    if (dead) return;
    drag=null;
    clearTimeout(snapTimer);
    setHover(null);
    if (chosen || pending) {
      chosen=pending=null; direction=presenting=0;
      finishPresent?.(); finishPresent=null;
    }
    const matches=ids==null ? null : new Set(ids);
    const next=matches ? cards.filter(b=>matches.has(b.item.id)) : cards.slice();
    const reference = active?.i ?? Math.floor(cards.length/2);
    for (const b of cards) {
      Object.assign(b.from,b.base);
      b.delay=b.from.gone===1 ? 0 : .24*(1-clamp(abs(b.base.theta)/2));
      b.foldSide=b.i<reference ? -1 : 1;
    }
    visible=next;
    assignSlots();
    index=0;
    for (let i=1;i<visible.length;i++) {
      if (abs(visible[i].i-reference)<abs(visible[index].i-reference)) index=i;
    }
    target=index; velocity=0; registration=0;
    filter=reducedMotion ? 1 : 0;
    announce();
    if (reducedMotion) render();
    request();
  }
  function present(id) {
    const i=visible.findIndex(b=>b.item.id===id);
    if (dead || i<0) return Promise.resolve();
    if (pending===visible[i] || (chosen===visible[i] && direction===1)) return transition;
    finishPresent?.();
    finishPresent=null;
    clearTimeout(snapTimer);
    setHover(null);
    drag=null;
    target=i;
    sweeping=abs(target-index)>RADIUS;
    if (reducedMotion || presenting===1 || chosen || (index===i && filter===1)) {
      pending=null;
      index=i;
      velocity=registration=0;
      chosen=visible[i];
      announce();
      if (reducedMotion || presenting===1) {
        presenting=1; direction=0;
        render();
        request();
        return Promise.resolve();
      }
      direction=1;
    } else {
      // Bring an arbitrary selection to the head of the book before lifting.
      pending=visible[i];
    }
    request();
    transition=new Promise(resolve=>{finishPresent=resolve;});
    return transition;
  }
  function dismiss() {
    if (dead || (!chosen && !pending)) return Promise.resolve();
    if (direction===-1) return transition;
    finishPresent?.();
    finishPresent=null;
    pending=null;
    if (reducedMotion || presenting===0) {
      chosen=null; direction=presenting=0;
      render();
      return Promise.resolve();
    }
    direction=-1;
    request();
    transition=new Promise(resolve=>{finishPresent=resolve;});
    return transition;
  }

  function hit(e) {
    const box=canvas.getBoundingClientRect();
    const b=order.find(b=>b.inView && studio.inside(b,e.clientX-box.left,e.clientY-box.top));
    return b?.slot>=0 ? b : null;
  }
  function wheel(e) {
    if (suspended() || chosen || pending || !visible.length || e.ctrlKey) return;
    const delta=abs(e.deltaX)>abs(e.deltaY) ? e.deltaX : e.deltaY;
    if (!delta) return;
    e.preventDefault();
    const pixels=delta*(e.deltaMode===1 ? 18 : e.deltaMode===2 ? h : 1);
    setIndex(target+clamp(pixels/108,-3,3));
    snapTimer=setTimeout(()=>go(Math.round(target)),125);
  }
  function down(e) {
    if (suspended() || chosen || pending || !e.isPrimary || e.button!==0) return;
    clearTimeout(snapTimer);
    drag={id:e.pointerId,x:e.clientX,y:e.clientY,start:index,last:e.clientX,
      t:e.timeStamp,v:0,moved:false,card:hit(e)};
    canvas.setPointerCapture(e.pointerId);
  }
  function move(e) {
    if (suspended() || chosen || pending || !e.isPrimary) return;
    if (!drag) {
      if (e.pointerType!=='touch' && !e.buttons) setHover(hit(e));
      return;
    }
    if (e.pointerId!==drag.id) return;
    const dx=e.clientX-drag.x;
    if (!drag.moved) {
      if (Math.max(abs(dx),abs(e.clientY-drag.y))<5) return;
      if (e.pointerType==='touch' && abs(dx)<abs(e.clientY-drag.y)) {
        drag=null;
        return;
      }
      drag.moved=true;
      setHover(null);
    }
    const stride=clamp(w*.145,68,170);
    const dt=Math.max(1,e.timeStamp-drag.t);
    drag.v=mix(drag.v,(drag.last-e.clientX)*1000/(stride*dt),1-exp(-dt/38));
    drag.t=e.timeStamp; drag.last=e.clientX;
    go(drag.start-dx/stride);
  }
  function up(e) {
    if (!drag || drag.id!==e.pointerId) return;
    const press=drag;
    drag=null;
    if (press.moved) {
      const inertia=e.type==='pointerup' ? press.v*.145*exp(-(e.timeStamp-press.t)/72) : 0;
      go(Math.round(target+clamp(inertia,-6,6)));
    } else if (e.type==='pointerup' && press.card && press.card===hit(e)) {
      if (press.card===active) onSelect?.(active.item);
      else setIndex(press.card.slot);
    }
  }
  function leave() { setHover(null); }
  const events={wheel,pointerdown:down,pointermove:move,pointerup:up,
    pointercancel:up,lostpointercapture:up,pointerleave:leave};
  function destroy() {
    if (dead) return;
    dead=true;
    cancelAnimationFrame(frameId);
    clearTimeout(snapTimer);
    if (drag && canvas.hasPointerCapture(drag.id)) canvas.releasePointerCapture(drag.id);
    drag=null;
    finishOpen?.(); finishPresent?.();
    observer.disconnect();
    window.removeEventListener('resize',resize);
    document.removeEventListener('visibilitychange',sync);
    canvas.removeEventListener('webglcontextlost',lost);
    canvas.removeEventListener('webglcontextrestored',restored);
    for (const [event,fn] of Object.entries(events)) canvas.removeEventListener(event,fn);
    canvas.style.touchAction=oldAction;
    prints.dispose();
    studio.dispose();
  }
  assignSlots();
  canvas.addEventListener('webglcontextlost',lost);
  canvas.addEventListener('webglcontextrestored',restored);
  document.addEventListener('visibilitychange',sync);
  prints.focus(visible,index);
  onProgress?.(0);
  await new Promise(resolve=>{finishLoading=resolve; request();});
  resize();
  announce();
  const observer=new ResizeObserver(resize);
  observer.observe(canvas);
  window.addEventListener('resize',resize);
  for (const [event,fn] of Object.entries(events)) canvas.addEventListener(event,fn,{passive:false});

  return {open,setIndex,getIndex:()=>index,step,setFilter,
    visibleItems:()=>visible.map(b=>b.item),setLayout,present,dismiss,
    getActiveRect:()=>studio.rect(active),debugPose,pause,resume,destroy};
}
