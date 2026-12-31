// Minimal offline GLB viewer for 3D Asset Studio results. Drag to turn, scroll to zoom, double-click to reset.
const COMPONENTS={5120:Int8Array,5121:Uint8Array,5122:Int16Array,5123:Uint16Array,5125:Uint32Array,5126:Float32Array};
const SIZES={SCALAR:1,VEC2:2,VEC3:3,VEC4:4,MAT4:16};

function parseGLB(buffer){
 const view=new DataView(buffer);
 if(view.getUint32(0,true)!==0x46546c67)throw new Error('This is not a GLB file.');
 let offset=12,json=null,bin=null;
 while(offset<buffer.byteLength){const length=view.getUint32(offset,true),type=view.getUint32(offset+4,true),start=offset+8;
  if(type===0x4e4f534a)json=JSON.parse(new TextDecoder().decode(new Uint8Array(buffer,start,length)));
  else if(type===0x004e4942)bin=new Uint8Array(buffer,start,length);
  offset=start+length;}
 if(!json)throw new Error('The GLB file has no scene data.');
 return {json,bin};
}
function readAccessor(gltf,bin,index){
 const a=gltf.accessors[index],bv=gltf.bufferViews[a.bufferView],Type=COMPONENTS[a.componentType],size=SIZES[a.type];
 const count=a.count*size,start=(bv.byteOffset||0)+(a.byteOffset||0),elementBytes=Type.BYTES_PER_ELEMENT*size;
 let out;
 if(bv.byteStride&&bv.byteStride!==elementBytes){out=new Type(count);const src=new DataView(bin.buffer,bin.byteOffset);for(let i=0;i<a.count;i++)for(let c=0;c<size;c++){const at=start+i*bv.byteStride+c*Type.BYTES_PER_ELEMENT;out[i*size+c]=Type===Float32Array?src.getFloat32(at,true):Type===Uint16Array?src.getUint16(at,true):Type===Uint32Array?src.getUint32(at,true):Type===Int16Array?src.getInt16(at,true):Type===Uint8Array?src.getUint8(at):src.getInt8(at);}}
 else out=new Type(bin.buffer.slice(bin.byteOffset+start,bin.byteOffset+start+count*Type.BYTES_PER_ELEMENT));
 if(a.normalized&&Type!==Float32Array){const max={5120:127,5121:255,5122:32767,5123:65535}[a.componentType];out=Float32Array.from(out,v=>Math.max(v/max,-1));}
 return {data:out,size};
}
const m4={
 identity:()=>[1,0,0,0,0,1,0,0,0,0,1,0,0,0,0,1],
 mul(a,b){const o=new Array(16);for(let c=0;c<4;c++)for(let r=0;r<4;r++){let s=0;for(let k=0;k<4;k++)s+=a[k*4+r]*b[c*4+k];o[c*4+r]=s;}return o;},
 trs(t=[0,0,0],q=[0,0,0,1],s=[1,1,1]){const [x,y,z,w]=q,[sx,sy,sz]=s;return [(1-2*(y*y+z*z))*sx,2*(x*y+z*w)*sx,2*(x*z-y*w)*sx,0,2*(x*y-z*w)*sy,(1-2*(x*x+z*z))*sy,2*(y*z+x*w)*sy,0,2*(x*z+y*w)*sz,2*(y*z-x*w)*sz,(1-2*(x*x+y*y))*sz,0,t[0],t[1],t[2],1];},
 perspective(fov,aspect,near,far){const f=1/Math.tan(fov/2),nf=1/(near-far);return [f/aspect,0,0,0,0,f,0,0,0,0,(far+near)*nf,-1,0,0,2*far*near*nf,0];},
 lookAt(e,c,u){let zx=e[0]-c[0],zy=e[1]-c[1],zz=e[2]-c[2];let l=Math.hypot(zx,zy,zz);zx/=l;zy/=l;zz/=l;let xx=u[1]*zz-u[2]*zy,xy=u[2]*zx-u[0]*zz,xz=u[0]*zy-u[1]*zx;l=Math.hypot(xx,xy,xz);xx/=l;xy/=l;xz/=l;const yx=zy*xz-zz*xy,yy=zz*xx-zx*xz,yz=zx*xy-zy*xx;return [xx,yx,zx,0,xy,yy,zy,0,xz,yz,zz,0,-(xx*e[0]+xy*e[1]+xz*e[2]),-(yx*e[0]+yy*e[1]+yz*e[2]),-(zx*e[0]+zy*e[1]+zz*e[2]),1];}
};
function transformPoint(m,x,y,z){return [m[0]*x+m[4]*y+m[8]*z+m[12],m[1]*x+m[5]*y+m[9]*z+m[13],m[2]*x+m[6]*y+m[10]*z+m[14]];}
function computeNormals(pos,idx){const n=new Float32Array(pos.length);for(let i=0;i<idx.length;i+=3){const a=idx[i]*3,b=idx[i+1]*3,c=idx[i+2]*3;const ux=pos[b]-pos[a],uy=pos[b+1]-pos[a+1],uz=pos[b+2]-pos[a+2],vx=pos[c]-pos[a],vy=pos[c+1]-pos[a+1],vz=pos[c+2]-pos[a+2];const nx=uy*vz-uz*vy,ny=uz*vx-ux*vz,nz=ux*vy-uy*vx;for(const k of [a,b,c]){n[k]+=nx;n[k+1]+=ny;n[k+2]+=nz;}}for(let i=0;i<n.length;i+=3){const l=Math.hypot(n[i],n[i+1],n[i+2])||1;n[i]/=l;n[i+1]/=l;n[i+2]/=l;}return n;}

async function loadImage(gltf,bin,imageIndex){
 const img=gltf.images?.[imageIndex];if(!img)return null;let blob;
 if(img.bufferView!==undefined){const bv=gltf.bufferViews[img.bufferView];blob=new Blob([bin.subarray(bv.byteOffset||0,(bv.byteOffset||0)+bv.byteLength)],{type:img.mimeType||'image/png'});}
 else if(img.uri?.startsWith('data:'))blob=await fetch(img.uri).then(r=>r.blob());
 else return null;
 return createImageBitmap(blob);
}

// Flattens every triangle primitive in the default scene into world space.
async function buildScene(buffer){
 const {json:gltf,bin}=parseGLB(buffer);const parts=[];const min=[Infinity,Infinity,Infinity],max=[-Infinity,-Infinity,-Infinity];
 const visit=async(nodeIndex,parent)=>{const node=gltf.nodes[nodeIndex];const local=node.matrix||m4.trs(node.translation,node.rotation,node.scale);const world=m4.mul(parent,local);
  if(node.mesh!==undefined)for(const prim of gltf.meshes[node.mesh].primitives){if(prim.mode!==undefined&&prim.mode!==4)continue;const attrs=prim.attributes;if(attrs.POSITION===undefined)continue;
   const raw=readAccessor(gltf,bin,attrs.POSITION).data,vertexCount=raw.length/3;
   const indices=prim.indices!==undefined?Uint32Array.from(readAccessor(gltf,bin,prim.indices).data):Uint32Array.from({length:vertexCount},(_,i)=>i);
   const position=new Float32Array(raw.length);for(let i=0;i<raw.length;i+=3){const p=transformPoint(world,raw[i],raw[i+1],raw[i+2]);position.set(p,i);for(let k=0;k<3;k++){min[k]=Math.min(min[k],p[k]);max[k]=Math.max(max[k],p[k]);}}
   let normal;if(attrs.NORMAL!==undefined){const src=readAccessor(gltf,bin,attrs.NORMAL).data;normal=new Float32Array(src.length);for(let i=0;i<src.length;i+=3){const x=src[i],y=src[i+1],z=src[i+2];const nx=world[0]*x+world[4]*y+world[8]*z,ny=world[1]*x+world[5]*y+world[9]*z,nz=world[2]*x+world[6]*y+world[10]*z,l=Math.hypot(nx,ny,nz)||1;normal[i]=nx/l;normal[i+1]=ny/l;normal[i+2]=nz/l;}}else normal=computeNormals(position,indices);
   const uv=attrs.TEXCOORD_0!==undefined?Float32Array.from(readAccessor(gltf,bin,attrs.TEXCOORD_0).data):null;
   let color=null;if(attrs.COLOR_0!==undefined){const c=readAccessor(gltf,bin,attrs.COLOR_0);color=new Float32Array(vertexCount*4);for(let i=0;i<vertexCount;i++){color[i*4]=c.data[i*c.size];color[i*4+1]=c.data[i*c.size+1];color[i*4+2]=c.data[i*c.size+2];color[i*4+3]=c.size===4?c.data[i*c.size+3]:1;}}
   const material=gltf.materials?.[prim.material]?.pbrMetallicRoughness||{};const texIndex=material.baseColorTexture?.index;
   const image=uv&&texIndex!==undefined?await loadImage(gltf,bin,gltf.textures[texIndex].source).catch(()=>null):null;
   parts.push({position,normal,uv,color,indices,image,factor:material.baseColorFactor||[1,1,1,1]});}
  for(const child of node.children||[])await visit(child,world);};
 const scene=gltf.scenes?.[gltf.scene||0];const roots=scene?.nodes||gltf.nodes.map((_,i)=>i);
 for(const root of roots)await visit(root,m4.identity());
 if(!parts.length)throw new Error('The model has no visible surfaces.');
 const center=[0,1,2].map(k=>(min[k]+max[k])/2),radius=Math.max(1e-4,Math.hypot(max[0]-min[0],max[1]-min[1],max[2]-min[2])/2);
 return {parts,center,radius,triangles:parts.reduce((n,p)=>n+p.indices.length/3,0)};
}

const VS=`#version 300 es
in vec3 aPos;in vec3 aNormal;in vec2 aUv;in vec4 aColor;uniform mat4 uView;uniform mat4 uProj;out vec3 vNormal;out vec2 vUv;out vec4 vColor;
void main(){vNormal=aNormal;vUv=aUv;vColor=aColor;gl_Position=uProj*uView*vec4(aPos,1.0);}`;
const FS=`#version 300 es
precision mediump float;in vec3 vNormal;in vec2 vUv;in vec4 vColor;uniform sampler2D uTex;uniform bool uHasTex;uniform vec4 uFactor;out vec4 outColor;
void main(){vec4 base=uFactor*vColor;if(uHasTex)base*=texture(uTex,vUv);vec3 n=normalize(vNormal);if(!gl_FrontFacing)n=-n;
float key=max(dot(n,normalize(vec3(0.5,0.8,0.6))),0.0),fill=max(dot(n,normalize(vec3(-0.6,0.2,-0.4))),0.0);
outColor=vec4(base.rgb*(0.38+0.72*key+0.25*fill),base.a);}`;

function compile(gl,type,src){const s=gl.createShader(type);gl.shaderSource(s,src);gl.compileShader(s);if(!gl.getShaderParameter(s,gl.COMPILE_STATUS))throw new Error(gl.getShaderInfoLog(s));return s;}

export function mountModelViewer(host,url){
 host.classList.add('model-view');host.innerHTML='<canvas aria-label="3D preview. Drag to turn, scroll to zoom, double-click to reset."></canvas><span class="model-view-note">Loading 3D preview…</span>';
 const canvas=host.querySelector('canvas'),note=host.querySelector('.model-view-note');
 let disposed=false,frame=0,resize;const dispose=()=>{disposed=true;cancelAnimationFrame(frame);resize?.disconnect();};
 const gl=canvas.getContext('webgl2',{antialias:true,alpha:true});
 if(!gl){note.textContent='3D preview needs WebGL, which is unavailable here. The GLB file is still saved.';return dispose;}
 (async()=>{
  const buffer=await fetch(url).then(r=>{if(!r.ok)throw new Error('Could not load the model.');return r.arrayBuffer();});
  const scene=await buildScene(buffer);if(disposed)return;
  const program=gl.createProgram();gl.attachShader(program,compile(gl,gl.VERTEX_SHADER,VS));gl.attachShader(program,compile(gl,gl.FRAGMENT_SHADER,FS));gl.linkProgram(program);
  if(!gl.getProgramParameter(program,gl.LINK_STATUS))throw new Error(gl.getProgramInfoLog(program));
  const loc=n=>gl.getAttribLocation(program,n),uni=n=>gl.getUniformLocation(program,n);
  const draws=scene.parts.map(part=>{const vao=gl.createVertexArray();gl.bindVertexArray(vao);
   const attr=(name,data,size,fallback)=>{const l=loc(name);if(l<0)return;if(data){const b=gl.createBuffer();gl.bindBuffer(gl.ARRAY_BUFFER,b);gl.bufferData(gl.ARRAY_BUFFER,data,gl.STATIC_DRAW);gl.enableVertexAttribArray(l);gl.vertexAttribPointer(l,size,gl.FLOAT,false,0,0);}else{gl.disableVertexAttribArray(l);gl.vertexAttrib4f(l,...fallback);}};
   attr('aPos',part.position,3);attr('aNormal',part.normal,3);attr('aUv',part.uv,2,[0,0,0,0]);attr('aColor',part.color,4,[1,1,1,1]);
   const ib=gl.createBuffer();gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER,ib);gl.bufferData(gl.ELEMENT_ARRAY_BUFFER,part.indices,gl.STATIC_DRAW);
   let texture=null;if(part.image){texture=gl.createTexture();gl.bindTexture(gl.TEXTURE_2D,texture);gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL,false);gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,gl.RGBA,gl.UNSIGNED_BYTE,part.image);gl.generateMipmap(gl.TEXTURE_2D);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR_MIPMAP_LINEAR);}
   gl.bindVertexArray(null);return {vao,count:part.indices.length,texture,factor:part.factor};});
  note.textContent=`Drag to turn · scroll to zoom · ${scene.triangles.toLocaleString()} triangles`;
  let yaw=0.6,pitch=0.25,distance=scene.radius*2.6,auto=true,drag=null;
  const reset=()=>{yaw=0.6;pitch=0.25;distance=scene.radius*2.6;auto=true;};
  canvas.onpointerdown=e=>{auto=false;drag={x:e.clientX,y:e.clientY,yaw,pitch};canvas.setPointerCapture(e.pointerId);};
  canvas.onpointermove=e=>{if(!drag)return;yaw=drag.yaw-(e.clientX-drag.x)*0.01;pitch=Math.max(-1.45,Math.min(1.45,drag.pitch+(e.clientY-drag.y)*0.01));};
  canvas.onpointerup=canvas.onpointercancel=()=>{drag=null;};
  canvas.onwheel=e=>{e.preventDefault();auto=false;distance=Math.max(scene.radius*0.6,Math.min(scene.radius*12,distance*Math.exp(e.deltaY*0.001)));};
  canvas.ondblclick=reset;
  const fit=()=>{const w=Math.max(1,Math.round(canvas.clientWidth*devicePixelRatio)),h=Math.max(1,Math.round(canvas.clientHeight*devicePixelRatio));if(canvas.width!==w||canvas.height!==h){canvas.width=w;canvas.height=h;}};
  resize=new ResizeObserver(fit);resize.observe(canvas);fit();
  gl.enable(gl.DEPTH_TEST);gl.enable(gl.BLEND);gl.blendFunc(gl.SRC_ALPHA,gl.ONE_MINUS_SRC_ALPHA);
  let last=performance.now();
  const draw=now=>{if(disposed)return;if(!host.isConnected){dispose();return;}
   if(auto)yaw+=(now-last)*0.00035;last=now;
   gl.viewport(0,0,canvas.width,canvas.height);gl.clearColor(0,0,0,0);gl.clear(gl.COLOR_BUFFER_BIT|gl.DEPTH_BUFFER_BIT);
   const c=scene.center,eye=[c[0]+distance*Math.cos(pitch)*Math.sin(yaw),c[1]+distance*Math.sin(pitch),c[2]+distance*Math.cos(pitch)*Math.cos(yaw)];
   gl.useProgram(program);gl.uniformMatrix4fv(uni('uView'),false,m4.lookAt(eye,c,[0,1,0]));gl.uniformMatrix4fv(uni('uProj'),false,m4.perspective(0.7,canvas.width/canvas.height,scene.radius*0.01,scene.radius*40));
   for(const d of draws){gl.bindVertexArray(d.vao);gl.uniform4fv(uni('uFactor'),d.factor);gl.uniform1i(uni('uHasTex'),d.texture?1:0);if(d.texture){gl.activeTexture(gl.TEXTURE0);gl.bindTexture(gl.TEXTURE_2D,d.texture);gl.uniform1i(uni('uTex'),0);}gl.drawElements(gl.TRIANGLES,d.count,gl.UNSIGNED_INT,0);}
   frame=requestAnimationFrame(draw);};
  frame=requestAnimationFrame(draw);
 })().catch(error=>{if(!disposed)note.textContent=`3D preview unavailable: ${error.message} The GLB file is still saved.`;});
 return dispose;
}

// Any element with data-glb gets a live viewer once it is on the page.
export function watchModelViewers(root=document.body){
 const hydrate=()=>root.querySelectorAll('[data-glb]:not([data-glb-ready])').forEach(el=>{el.dataset.glbReady='1';mountModelViewer(el,el.dataset.glb);});
 new MutationObserver(hydrate).observe(root,{childList:true,subtree:true});hydrate();
}
