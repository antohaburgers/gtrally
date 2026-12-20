import * as T from './vendor/three.module.min.js';
import {LENGTH,WIDTH,random,clamp} from './sim.js';

const terrainColumns=[-134,-99,-69,-49,-34,-23,-15,-9,-6,-5.7,0,5.7,6,9,15,23,34,49,69,99,134];

function groundHeight(track,x,s){
  const row=Math.floor(s/4)*4, v=(s-row)/4;
  const near=track.center(row), far=track.center(row+4);
  const offset=x-near-(far-near)*v;
  const right=terrainColumns.findIndex(column=>column>=offset);
  if(right<=0) return track.height(x,s);
  const a=terrainColumns[right-1], b=terrainColumns[right];
  const u=(offset-a)/(b-a);
  const h0=track.height(near+a,row), h1=track.height(near+b,row);
  const h2=track.height(far+a,row+4), h3=track.height(far+b,row+4);
  return u+v<=1 ? h0+(h1-h0)*u+(h2-h0)*v : h3+(h2-h3)*(1-u)+(h1-h3)*(1-v);
}

const color = value => new T.Color(value);
const flat = (value, extra={}) => new T.MeshLambertMaterial({color:value, flatShading:true, ...extra});
const addMesh = (parent, geometry, material, x=0,y=0,z=0) => {
  const mesh=new T.Mesh(geometry,material);
  mesh.position.set(x,y,z);
  parent.add(mesh);
  return mesh;
};
const box = (parent,mat,w,h,d,x,y,z) => addMesh(parent,new T.BoxGeometry(w,h,d),mat,x,y,z);

function surface(parent, vertices, indices, colors, material) {
  const geometry=new T.BufferGeometry();
  geometry.setAttribute('position',new T.Float32BufferAttribute(vertices,3));
  if(colors) geometry.setAttribute('color',new T.Float32BufferAttribute(colors,3));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return addMesh(parent,geometry,material);
}

function stage(track) {
  const group=new T.Group();
  const {biome,center,height,altitude,seed}=track;
  const rand=random(seed^0x40cc75b0);
  const columns=terrainColumns;
  const points=[], colors=[], indices=[];
  const base=color(biome.ground);
  for(let s=-48,row=0;s<=LENGTH+64;s+=4,row++){
    for(let i=0;i<columns.length;i++){
      const offset=columns[i], x=center(s)+offset;
      points.push(x,height(x,s),-s);
      const shade=base.clone().multiplyScalar(.84+.23*rand());
      colors.push(shade.r,shade.g,shade.b);
      if(row&&i){
        const n=row*columns.length+i, p=n-columns.length;
        indices.push(p-1,p,n-1,p,n,n-1);
      }
    }
  }
  surface(group,points,indices,colors,flat(0xffffff,{vertexColors:true}));

  const road=[], roadColors=[], roadFaces=[];
  const gravel=color(biome.road), verge=gravel.clone().multiplyScalar(1.18);
  const roadColumns=[-WIDTH/2-.4,-WIDTH/2,-3.3,-1.7,-.5,.5,1.7,3.3,WIDTH/2,WIDTH/2+.4];
  for(let s=-44,row=0;s<=LENGTH+52;s+=2,row++){
    const shoulder=1/Math.cos(track.heading(s));
    for(let i=0;i<roadColumns.length;i++){
      const offset=roadColumns[i];
      road.push(center(s)+offset*shoulder,altitude(s)+.055,-s);
      const edge=i===0||i===roadColumns.length-1;
      const ruts=i===2||i===3||i===6||i===7;
      const shade=(edge?verge:gravel).clone().multiplyScalar((ruts?.87:1)*(.95+rand()*.10)*(track.alternate(s)?.82:1));
      roadColors.push(shade.r,shade.g,shade.b);
      if(row&&i){
        const n=row*roadColumns.length+i, p=n-roadColumns.length;
        roadFaces.push(p-1,p,n-1,p,n,n-1);
      }
    }
  }
  surface(group,road,roadFaces,roadColors,flat(0xffffff,{vertexColors:true}));
  decorate(group,track,rand);
  gate(group,track,0,'START');
  gate(group,track,LENGTH,'FINISH');
  return group;
}

function decorate(group,track,rand){
  const {biome,center,heading}=track;
  const height=(x,s)=>groundHeight(track,x,s);
  const snow=biome.region==='FROST PASS', field=biome.region==='GOLDEN VALLEY';
  const trees=[], trunks=[], rocks=[], posts=[], reflectors=[];
  for(let s=-20;s<LENGTH+44;s+=field?10:4){
    for(const sign of [-1,1]){
      const x=center(s)+sign*(10+rand()*65);
      const h=2+rand()*(snow?6:9);
      if(!field||rand()<.42){
        trunks.push([x,height(x,s)+h*.19,-s,.29,h*.44,.29,0]);
        trees.push([x,height(x,s)+h*.59,-s,h*.43,h*.8,h*.43,rand()*6]);
        if(!field) trees.push([x,height(x,s)+h*.88,-s,h*.28,h*.57,h*.28,rand()*6]);
      }
      const rx=center(s)+sign*(8+rand()*44);
      if(rand()<.38) rocks.push([rx,height(rx,s)+.20,-s,1+rand()*2,.45+rand(),.8+rand(),rand()*6]);
    }
  }
  for(let s=14;s<LENGTH;s+=21){
    for(const side of [-1,1]){
      const x=center(s)+side*(WIDTH/2+.52)/Math.cos(heading(s));
      const y=height(x,s);
      posts.push([x,y+.42,-s,.14,.84,.13,0]);
      reflectors.push([x,y+.69,-s,.153,.17,.14,0]);
    }
  }
  instances(group,field?new T.IcosahedronGeometry(.55,0):new T.ConeGeometry(.58,1,6),flat(biome.tree),trees,rand,.24);
  instances(group,new T.BoxGeometry(),flat(0x585043),trunks,rand);
  instances(group,new T.DodecahedronGeometry(.62,0),flat(snow?0x78838b:0x79796a),rocks,rand,.25);
  instances(group,new T.BoxGeometry(),flat(0xe4ddca),posts,rand);
  instances(group,new T.BoxGeometry(),flat(0xd34f33),reflectors,rand);
  const distant=[];
  for(let s=5;s<LENGTH+200;s+=29){
    for(const side of [-1,1]){
      const x=center(s)+side*(102+rand()*55);
      distant.push([x,-7,-s,35+rand()*47,(snow?40:21)+rand()*(snow?55:33),28+rand()*65,rand()*4]);
    }
  }
  instances(group,new T.ConeGeometry(1,1,5),flat(biome.ridge),distant,rand,.2);
  if(snow){
    const peaks=distant.map(([x,y,z,w,h,d,r])=>[x,y+h*.32,z,w*.38,h*.38,d*.38,r]);
    instances(group,new T.ConeGeometry(1,1,5),flat(0xe5eaf0),peaks,rand,.1);
  }
  const chevrons=[];
  for(let s=25;s<LENGTH-20;s+=18){
    const curve=heading(s+9)-heading(s-9);
    if(Math.abs(curve)<.21) continue;
    const edge=-Math.sign(curve), x=center(s)+edge*(WIDTH/2+1.15)/Math.cos(heading(s));
    chevrons.push([x,height(x,s)+1,-s,.8,.44,.12,-heading(s)]);
  }
  instances(group,new T.BoxGeometry(),flat(0xe5b33b),chevrons,rand);
}

function instances(group, geometry, material, items, rand, tint=0){
  const batch=new T.InstancedMesh(geometry,material,items.length);
  const dummy=new T.Object3D();
  for(let i=0;i<items.length;i++){
    const [x,y,z,w,h,d,r]=items[i];
    dummy.position.set(x,y,z);
    dummy.rotation.y=r;
    dummy.scale.set(w,h,d);
    dummy.updateMatrix();
    batch.setMatrixAt(i,dummy.matrix);
    if(tint) batch.setColorAt(i,color(0xffffff).multiplyScalar(1-rand()*tint));
  }
  group.add(batch);
}

function gate(group,track,s,label){
  const gate=new T.Group(), dark=flat(0x252921), yellow=flat(0xf4d746);
  gate.position.set(track.center(s),track.altitude(s),-s);
  gate.rotation.y=-track.heading(s);
  group.add(gate);
  for(const x of [-5.9,5.9]){
    box(gate,dark,.24,5.25,.25,x,2.6,0);
    for(let n=0;n<3;n++) box(gate,yellow,.29,.45,.29,x,.5+n*.68,0);
  }
  box(gate,dark,12.05,.94,.24,0,4.84,0);
  const canvas=document.createElement('canvas');
  canvas.width=512;
  canvas.height=64;
  const ctx=canvas.getContext('2d');
  ctx.fillStyle='#252921';ctx.fillRect(0,0,512,64);
  ctx.fillStyle='#f4d746';ctx.font='italic 900 46px Arial';ctx.textAlign='center';ctx.textBaseline='middle';
  ctx.fillText(label,256,33);
  for(const left of [20,427]){
    for(let y=0;y<2;y++) for(let x=0;x<3;x++) if((x+y)%2===0) ctx.fillRect(left+x*20,13+y*20,20,20);
  }
  const map=new T.CanvasTexture(canvas); map.colorSpace=T.SRGBColorSpace;
  const sign=new T.MeshBasicMaterial({map});
  addMesh(gate,new T.PlaneGeometry(11.9,.92),sign,0,4.84,.13);
  addMesh(gate,new T.PlaneGeometry(11.9,.92),sign,0,4.84,-.13).rotation.y=Math.PI;
  for(let n=0;n<14;n++){
    box(gate,n%2===0?yellow:dark,.78,.02,.4,-5.1+n*.78,.104,0);
  }
}

function bodyShell(parent,mat,rows){
  const points=[], faces=[];
  for(const [z,y,w] of rows) points.push(-w,y,z,w,y,z,-w,.44,z,w,.44,z);
  for(let i=0;i<rows.length-1;i++){
    const p=i*4, q=p+4;
    faces.push(p,q,p+1,p+1,q,q+1,p+2,q+2,p,p,q+2,q,p+1,q+1,p+3,p+3,q+1,q+3);
  }
  const end=(rows.length-1)*4;
  faces.push(0,1,2,2,1,3,end,end+2,end+1,end+1,end+2,end+3);
  return surface(parent,points,faces,null,mat);
}

function carModel(car){
  const group=new T.Group(), shell=new T.Group();
  group.add(shell);
  const paint=flat(car.color,{side:T.DoubleSide}), glass=flat(0x253d42,{side:T.DoubleSide});
  const rubber=flat(0x202221), guard=flat(0x30332e), chrome=flat(0xb9c0b9), light=flat(0xffefd0), red=flat(0xff4630), white=flat(0xece9d3);
  const coupe=car.type==='RWD', awd=car.type==='AWD';
  const rear=coupe?2.16:1.93, nose=coupe?2.28:2.05;
  bodyShell(shell,paint,[[-nose,.68,.80],[-nose+.18,.91,.94],[-.83,.98,.97],[.93,1.0,.97],[rear-.12,.92,.94],[rear,.71,.83]]);
  const roof=awd?1.67:coupe?1.43:1.57, start=coupe?-.8:-1.05, end=coupe?1.11:1.65;
  const verts=[-.88,1.0,start,.88,1.0,start,-.66,roof,start+.52,.66,roof,start+.52,
    -.65,roof,end-.32,.65,roof,end-.32,-.87,1.0,end,.87,1.0,end];
  surface(shell,verts,[0,1,2,1,3,2,0,2,6,2,4,6,1,7,3,3,7,5,4,5,6,5,7,6],null,glass);
  box(shell,paint,1.35,.07,end-start-.76,0,roof+.01,(start+end+.2)/2);
  box(shell,guard,1.76,.17,.29,0,.49,-nose+.05);
  box(shell,guard,1.76,.17,.25,0,.49,rear-.025);
  box(shell,rubber,.76,.17,.05,0,.69,-nose-.015);
  box(shell,white,.43,.12,.028,0,.67,rear+.014);
  for(const side of [-1,1]){
    box(shell,light,.37,.17,.046,.64*side,.75,-nose-.015);
    box(shell,red,.44,.16,.045,.62*side,.76,rear+.012);
    box(shell,paint,.22,.11,.24,side*.91,1.17,start+.47);
    box(shell,white,.011,.13,1.95,side*.975,.66,.05);
    box(shell,guard,.04,.055,.25,side*.954,1.02,.37);
    for(const z of [-1.29,1.23]){
      box(shell,guard,.10,.25,.82,side*.97,.62,z);
      box(shell,guard,.24,.31,.06,side*.84,.51,z+.42);
    }
  }
  for(const x of [-.30,.30]){
    box(shell,white,.13,.022,.81,x,.955,-1.39);
    box(shell,white,.13,.018,end-start-.82,x,roof+.051,(start+end+.2)/2);
  }
  if(!coupe){
    box(shell,guard,1.46,.08,.28,0,roof-.05,end-.15);
    box(shell,paint,1.51,.062,.28,0,roof,end-.16);
  }
  const wheels=[];
  for(const x of [-.9,.9]) for(const z of [-1.29,1.23]){
    const pivot=new T.Group(), axle=new T.Group();
    group.add(pivot); pivot.add(axle);
    pivot.position.set(x,.375,z);
    const tire=addMesh(axle,new T.CylinderGeometry(.375,.375,.31,12),rubber);
    tire.rotation.z=Math.PI/2;
    const rim=addMesh(axle,new T.CylinderGeometry(.235,.235,.32,10),chrome,Math.sign(x)*.013);
    rim.rotation.z=Math.PI/2;
    for(let i=0;i<5;i++){
      const spoke=box(axle,guard,.025,.085,.043,x>0?.181:-.181,Math.cos(i*1.257)*.145,Math.sin(i*1.257)*.145);
      spoke.rotation.x=i*1.257;
    }
    wheels.push({pivot,axle,front:z<0,index:(z<0?0:2)+Number(x>0)});
  }
  const shadow=addMesh(group,new T.CircleGeometry(1,20),new T.MeshBasicMaterial({color:0x211d16,transparent:true,opacity:.27,depthWrite:false}),0,.043,0);
  shadow.rotation.x=-Math.PI/2;
  shadow.scale.set(1.21,2.18,1);
  return {group,shell,wheels};
}

function dispose(root){
  const materials=new Set();
  root.traverse(obj=>{
    obj.geometry?.dispose();
    if(obj.isInstancedMesh) obj.dispose();
    if(obj.material) materials.add(obj.material);
  });
  for(const material of materials){
    material.map?.dispose();
    material.dispose();
  }
}

export function createView(canvas){
  const renderer=new T.WebGLRenderer({canvas,antialias:false,powerPreference:'high-performance'});
  renderer.setClearColor(0xaac0c0);
  renderer.outputColorSpace=T.SRGBColorSpace;
  const scene=new T.Scene();
  scene.add(new T.HemisphereLight(0xfff7dc,0x73796a,2.25));
  const sun=new T.DirectionalLight(0xffebcc,2.05);
  sun.position.set(-5,12,6);
  scene.add(sun);
  const camera=new T.PerspectiveCamera(54,1,.25,240);
  let environment, model, route, ratio=1.25, elapsedWindow=0, slowFrames=0;
  let snap=true, cameraHeading=0;
  const target=new T.Vector3(), look=new T.Vector3(), position=new T.Vector3();

  function resize(){
    renderer.setPixelRatio(Math.min(window.devicePixelRatio||1,ratio));
    renderer.setSize(canvas.clientWidth,canvas.clientHeight,false);
    camera.aspect=canvas.clientWidth/Math.max(1,canvas.clientHeight);
    camera.updateProjectionMatrix();
  }
  window.addEventListener('resize',resize);
  resize();

  function setCar(car){
    if(model){scene.remove(model.group);dispose(model.group);}
    model=carModel(car);
    scene.add(model.group);
    snap=true;
  }

  return {
    setTrack(track){
      if(environment){scene.remove(environment);dispose(environment);}
      route=track;
      environment=stage(track);
      scene.add(environment);
      scene.background=color(track.biome.sky);
      scene.fog=new T.FogExp2(track.biome.sky,.0082);
      snap=true;
    },
    setCar,
    resetCamera(){snap=true;},
    render(state,menu,dt){
      const {x,s,yaw,speed,side,steer}=state;
      const height=Math.abs(x-route.center(s))*Math.cos(route.heading(s))<WIDTH/2
        ? route.altitude(s)+.055 : groundHeight(route,x,s);
      const pitch=menu?(route.height(x+Math.sin(yaw)*1.2,s+Math.cos(yaw)*1.2)
        -route.height(x-Math.sin(yaw)*1.2,s-Math.cos(yaw)*1.2))/2.4:state.pitch;
      model.group.position.set(x,(menu?height:state.ride+.055)+.02,-s);
      model.group.rotation.set(pitch,-yaw,menu?0:state.roll,'YXZ');
      for(const wheel of model.wheels){
        wheel.pivot.position.y=.375+(state.contacts?.[wheel.index].travel??0);
        const wheelSpeed=state.contacts?.[wheel.index].locked?0:speed;
        wheel.axle.rotation.x-=wheelSpeed*dt/.375;
        if(wheel.front) wheel.pivot.rotation.y=-(state.steerAngle??steer*.36);
      }
      if(menu){
        camera.fov=49;
        const wide=camera.aspect>1.3;
        camera.setViewOffset(canvas.clientWidth,canvas.clientHeight,wide?-canvas.clientWidth*.19:0,
          wide?0:-canvas.clientHeight*.18,canvas.clientWidth,canvas.clientHeight);
        position.set(x-6.1,height+2.35,-s-5.8);
        target.set(x,height+.83,-s);
      }else{
        camera.clearViewOffset();
        const blend=1-Math.exp(-dt*5);
        const slip=Math.atan2(side,Math.max(5,Math.abs(speed)));
        const desired=yaw+clamp(slip,-.65,.65)*.51;
        const delta=desired-cameraHeading;
        cameraHeading=snap?desired:cameraHeading+Math.atan2(Math.sin(delta),Math.cos(delta))*blend;
        const pace=Math.max(0,speed), pullback=8+Math.min(pace*.05,1.8);
        const peek=6+Math.min(pace*.32,9);
        camera.fov+=(56+Math.min(pace*.32,12)-camera.fov)*(snap?1:blend);
        position.set(x-Math.sin(cameraHeading)*pullback,height+3.6,-s+Math.cos(cameraHeading)*pullback);
        position.y=Math.max(position.y,route.height(position.x,-position.z)+2.5);
        target.set(x+Math.sin(cameraHeading)*peek,height+1.12,-s-Math.cos(cameraHeading)*peek);
        if(pace>4 && Math.abs(x-route.center(s))<WIDTH*.65 && Math.cos(cameraHeading-route.heading(s))>.6){
          const ahead=s+Math.cos(cameraHeading)*peek;
          target.x+=(route.center(ahead)-target.x)*.29;
          target.y+=(route.altitude(ahead)-height)*.35;
        }
      }
      camera.updateProjectionMatrix();
      if(menu||snap){camera.position.copy(position);look.copy(target);}
      else{
        camera.position.lerp(position,1-Math.exp(-dt*9));
        look.lerp(target,1-Math.exp(-dt*8));
      }
      camera.lookAt(look);
      snap=false;
      renderer.render(scene,camera);
      if(!menu && dt>0 && dt<.15){
        elapsedWindow+=dt;
        if(dt>.034) slowFrames+=dt;
        if(elapsedWindow>3){
          if(slowFrames>2 && ratio>.85){ratio=.85;resize();}
          slowFrames=0;
          elapsedWindow=0;
        }
      }
    },
  };
}
