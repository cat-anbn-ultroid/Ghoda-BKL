import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';

const COLORS = { light: 0xd9c7a4, dark: 0x47645b, edge: 0x182923, white: 0xf2ead7, black: 0x202c28, selected: 0xd2a64d, target: 0x72b997 };

export class ThreeChessBoard {
  constructor(container, onSquare) {
    this.container = container;
    this.onSquare = onSquare;
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x101b17);
    this.camera = new THREE.PerspectiveCamera(34, 1, 0.1, 100);
    this.camera.position.set(0, 9.8, 10.8);
    this.renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.15;
    container.appendChild(this.renderer.domElement);
    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.07;
    this.controls.enablePan = false;
    this.controls.minDistance = 7.5;
    this.controls.maxDistance = 18;
    this.controls.maxPolarAngle = Math.PI * 0.47;
    this.controls.target.set(0, 0, 0);
    this.raycaster = new THREE.Raycaster();
    this.pointer = new THREE.Vector2();
    this.tiles = [];
    this.pieces = new THREE.Group();
    this.markers = new THREE.Group();
    this.scene.add(this.pieces, this.markers);
    this.makeLights();
    this.makeBoard();
    this.resizeObserver = new ResizeObserver(() => this.resize());
    this.resizeObserver.observe(container);
    this.pointerStart = null;
    this.onPointerDown = e => { this.pointerStart = { x: e.clientX, y: e.clientY }; };
    this.onPointerUp = e => {
      if (!this.pointerStart) return;
      const moved = Math.hypot(e.clientX - this.pointerStart.x, e.clientY - this.pointerStart.y);
      this.pointerStart = null;
      if (moved < 5) this.handlePointer(e);
    };
    this.renderer.domElement.addEventListener('pointerdown', this.onPointerDown);
    this.renderer.domElement.addEventListener('pointerup', this.onPointerUp);
    this.resize();
    this.animate();
  }

  makeLights() {
    this.scene.add(new THREE.HemisphereLight(0xf2ead7, 0x1b332b, 2.1));
    const key = new THREE.DirectionalLight(0xffedcf, 3.2);
    key.position.set(-4, 10, 6); key.castShadow = true;
    key.shadow.mapSize.set(1024, 1024);
    this.scene.add(key);
    const fill = new THREE.DirectionalLight(0x9acdb0, 1.3); fill.position.set(5, 5, -5); this.scene.add(fill);
  }

  makeBoard() {
    const slab = new THREE.Mesh(new THREE.BoxGeometry(8.35, 0.32, 8.35), new THREE.MeshStandardMaterial({ color: COLORS.edge, roughness: 0.56, metalness: 0.22 }));
    slab.position.y = -0.22; slab.receiveShadow = true; this.scene.add(slab);
    const border = new THREE.Mesh(new THREE.BoxGeometry(8.12, 0.08, 8.12), new THREE.MeshStandardMaterial({ color: 0x876f4e, roughness: 0.62 }));
    border.position.y = -0.035; this.scene.add(border);
    for (let rank = 8; rank >= 1; rank--) for (let file = 0; file < 8; file++) {
      const square = `${'abcdefgh'[file]}${rank}`;
      const light = (file + rank) % 2 === 0;
      const material = new THREE.MeshStandardMaterial({ color: light ? COLORS.light : COLORS.dark, roughness: 0.8, metalness: 0.02 });
      const tile = new THREE.Mesh(new THREE.BoxGeometry(0.99, 0.055, 0.99), material);
      tile.position.set(file - 3.5, 0.035, 3.5 - (rank - 1));
      tile.receiveShadow = true;
      tile.userData.square = square;
      this.scene.add(tile); this.tiles.push(tile);
    }
  }

  lathe(points, material, x, z, scale = 1) {
    const geometry = new THREE.LatheGeometry(points.map(([a,b]) => new THREE.Vector2(a,b)), 24);
    const mesh = new THREE.Mesh(geometry, material); mesh.scale.setScalar(scale); mesh.position.set(x, 0.08, z); mesh.castShadow = true; mesh.receiveShadow = true; return mesh;
  }

  pieceMesh(type, isWhite, x, z) {
    const group = new THREE.Group(); group.position.set(x, 0.08, z);
    const body = new THREE.MeshStandardMaterial({ color: isWhite ? COLORS.white : COLORS.black, roughness: 0.3, metalness: isWhite ? 0.18 : 0.42 });
    const accent = new THREE.MeshStandardMaterial({ color: isWhite ? 0xb69b6d : 0x61796e, roughness: 0.32, metalness: 0.52 });
    const add = (mesh, y = 0) => { mesh.position.y += y; mesh.castShadow = true; mesh.receiveShadow = true; group.add(mesh); };
    const basePts = [[0,0],[0.34,0],[0.36,0.07],[0.29,0.13],[0.25,0.2],[0.18,0.27]];
    add(new THREE.Mesh(new THREE.LatheGeometry(basePts.map(p => new THREE.Vector2(...p)), 24), accent));
    if (type === 'p') {
      add(this.lathe([[0,0],[0.2,0],[0.17,0.12],[0.12,0.25],[0.1,0.42],[0.17,0.56],[0.14,0.63],[0.1,0.7]], body, 0, 0, 1));
      const head = new THREE.Mesh(new THREE.SphereGeometry(0.135, 20, 16), body); head.position.y = 0.9; add(head);
    } else if (type === 'r') {
      add(this.lathe([[0,0],[0.27,0],[0.3,0.09],[0.22,0.18],[0.2,0.67],[0.3,0.74],[0.3,0.83],[0,0.83]], body, 0, 0));
      for (let n=0;n<4;n++) { const cap = new THREE.Mesh(new THREE.BoxGeometry(0.12,0.14,0.14), accent); cap.position.set(Math.cos(n*Math.PI/2)*0.2,0.91,Math.sin(n*Math.PI/2)*0.2); add(cap); }
    } else if (type === 'b') {
      add(this.lathe([[0,0],[0.26,0],[0.29,0.1],[0.17,0.23],[0.12,0.5],[0.1,0.78],[0.16,0.9],[0,0.9]], body, 0, 0));
      const orb = new THREE.Mesh(new THREE.SphereGeometry(0.14,20,18),accent); orb.position.y=1.04; add(orb);
      const slit = new THREE.Mesh(new THREE.BoxGeometry(0.055,0.26,0.06), new THREE.MeshStandardMaterial({color:isWhite?0x584d3d:0xd1c2a5})); slit.position.set(0,0.91,0.07); slit.rotation.z=-0.38; add(slit);
    } else if (type === 'n') {
      add(this.lathe([[0,0],[0.28,0],[0.31,0.1],[0.2,0.22],[0.16,0.38],[0.12,0.53]], body, 0, 0));
      const neck = new THREE.Mesh(new THREE.BoxGeometry(0.26,0.58,0.22),body); neck.position.set(0,0.65,-0.02); neck.rotation.z=-0.2; add(neck);
      const muzzle = new THREE.Mesh(new THREE.BoxGeometry(0.2,0.16,0.24),body); muzzle.position.set(0.04,0.88,-0.1); add(muzzle);
      const ear = new THREE.Mesh(new THREE.ConeGeometry(0.09,0.25,4),accent); ear.position.set(-0.08,1.06,0); ear.rotation.z=-0.18; add(ear);
      const eye = new THREE.Mesh(new THREE.SphereGeometry(0.025,8,8),new THREE.MeshBasicMaterial({color:isWhite?0x28231d:0xf2ead7})); eye.position.set(0.14,0.86,0.015); add(eye);
    } else if (type === 'q' || type === 'k') {
      add(this.lathe([[0,0],[0.29,0],[0.31,0.11],[0.2,0.23],[0.17,0.63],[0.22,0.75],[0.28,0.82],[0,0.82]], body, 0, 0));
      if (type === 'q') {
        for(let n=0;n<5;n++){const spike=new THREE.Mesh(new THREE.ConeGeometry(0.065,0.26,8),accent);const angle=n*Math.PI*2/5;spike.position.set(Math.cos(angle)*0.19,1.02,Math.sin(angle)*0.19);add(spike);}
        const ball=new THREE.Mesh(new THREE.SphereGeometry(0.11,16,12),accent);ball.position.y=1.13;add(ball);
      } else {
        const orb=new THREE.Mesh(new THREE.SphereGeometry(0.12,16,12),accent);orb.position.y=1.03;add(orb);
        const vertical=new THREE.Mesh(new THREE.BoxGeometry(0.09,0.38,0.09),accent);vertical.position.y=1.27;add(vertical);
        const horizontal=new THREE.Mesh(new THREE.BoxGeometry(0.32,0.08,0.09),accent);horizontal.position.y=1.34;add(horizontal);
      }
    }
    return group;
  }

  setPosition(fen, selected = null, targets = []) {
    this.fen = fen;
    for (const obj of [...this.pieces.children]) this.disposeObject(obj);
    for (const obj of [...this.markers.children]) this.disposeObject(obj);
    this.pieces.clear(); this.markers.clear();
    const [placement] = fen.split(' '), rows = placement.split('/');
    for (let r=0;r<8;r++) {
      let file=0;
      for (const token of rows[r]) {
        if (/\d/.test(token)) { file += Number(token); continue; }
        const square = `${'abcdefgh'[file]}${8-r}`;
        const mesh = this.pieceMesh(token.toLowerCase(),token===token.toUpperCase(),file-3.5,3.5-r);
        mesh.userData.square=square; this.pieces.add(mesh); file++;
      }
    }
    const markerMat = new THREE.MeshStandardMaterial({ color: COLORS.target, roughness: 0.35, emissive: 0x16382a });
    for (const square of targets) {
      const {x,z}=coords(square); const marker=new THREE.Mesh(new THREE.CylinderGeometry(0.16,0.16,0.025,24),markerMat.clone());marker.position.set(x,0.09,z);this.markers.add(marker);
    }
    markerMat.dispose();
    if (selected) {
      const {x,z}=coords(selected); const marker=new THREE.Mesh(new THREE.RingGeometry(0.36,0.46,32),new THREE.MeshBasicMaterial({color:COLORS.selected,side:THREE.DoubleSide}));marker.rotation.x=-Math.PI/2;marker.position.set(x,0.095,z);this.markers.add(marker);
    }
  }

  handlePointer(event) {
    const rect=this.renderer.domElement.getBoundingClientRect();
    this.pointer.x=((event.clientX-rect.left)/rect.width)*2-1;
    this.pointer.y=-((event.clientY-rect.top)/rect.height)*2+1;
    this.raycaster.setFromCamera(this.pointer,this.camera);
    const hit=this.raycaster.intersectObjects(this.tiles,false)[0];
    if(hit?.object?.userData?.square)this.onSquare?.(hit.object.userData.square);
  }

  resize() {
    if(!this.container.isConnected)return;
    const w=Math.max(1,this.container.clientWidth),h=Math.max(1,this.container.clientHeight);
    this.camera.aspect=w/h;this.camera.updateProjectionMatrix();this.renderer.setSize(w,h,false);
  }

  animate() {
    this.frame=requestAnimationFrame(()=>this.animate());
    this.controls.update();this.renderer.render(this.scene,this.camera);
  }

  disposeObject(object) {
    object.traverse?.(child=>{child.geometry?.dispose?.();if(Array.isArray(child.material))child.material.forEach(m=>m.dispose?.());else child.material?.dispose?.();});
  }

  dispose() {
    cancelAnimationFrame(this.frame);this.resizeObserver?.disconnect();this.renderer.domElement.removeEventListener('pointerdown',this.onPointerDown);this.renderer.domElement.removeEventListener('pointerup',this.onPointerUp);
    this.controls.dispose();this.disposeObject(this.scene);this.renderer.dispose();this.container.replaceChildren();
  }
}

function coords(square) { return { x:'abcdefgh'.indexOf(square[0])-3.5, z:3.5-(Number(square[1])-1) }; }
