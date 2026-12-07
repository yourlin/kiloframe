import { useEffect, useRef, useState } from 'react';
import { Spin, Typography } from 'antd';
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';

/**
 * Real-time WebGL viewer for a saved 3D asset (model.glb, initial pose): drag to orbit, wheel / pinch to zoom,
 * right-drag to pan, double-click to reset. Lighting follows the asset's studio look (product: light seamless studio,
 * animation: dark blue with warm / cool rim lights), like the rendered views.
 */
export default function GlbViewer({ url, look, height = 520 }: { url: string; look: 'product' | 'animation'; height?: number }) {
  const host = useRef<HTMLDivElement>(null);
  const [state, setState] = useState<'loading' | 'ready' | 'error'>('loading');
  const [error, setError] = useState('');

  useEffect(() => {
    const el = host.current;
    if (!el) return;
    const dark = look === 'animation';
    const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false });
    renderer.setPixelRatio(Math.min(2, window.devicePixelRatio));
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.NeutralToneMapping;
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    el.appendChild(renderer.domElement);
    renderer.domElement.style.display = 'block';
    renderer.domElement.style.borderRadius = '6px';

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(dark ? '#1b2436' : '#e9e8e4');
    const pmrem = new THREE.PMREMGenerator(renderer);
    const env = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    scene.environment = env;
    scene.environmentIntensity = dark ? 0.55 : 0.9;

    const key = new THREE.DirectionalLight('#ffffff', dark ? 1.6 : 2.2);
    key.castShadow = true;
    key.shadow.mapSize.set(2048, 2048);
    key.shadow.radius = 6;
    scene.add(key, key.target);
    if (dark) {
      const warm = new THREE.DirectionalLight('#ffb36b', 1.4);
      const cool = new THREE.DirectionalLight('#6fb3ff', 1.6);
      scene.add(warm, cool);
      warm.position.set(-3, 2, -3);
      cool.position.set(3, 2.5, -2.5);
    } else scene.add(new THREE.HemisphereLight('#ffffff', '#cfcac0', 0.6));

    const camera = new THREE.PerspectiveCamera(32, 1, 0.01, 1000);
    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.dampingFactor = 0.08;

    const ground = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.ShadowMaterial({ opacity: dark ? 0.45 : 0.22 }));
    ground.rotation.x = -Math.PI / 2;
    ground.receiveShadow = true;
    scene.add(ground);

    let home: { pos: THREE.Vector3; target: THREE.Vector3 } | null = null;
    const resize = () => {
      const w = el.clientWidth || 600;
      renderer.setSize(w, height, false);
      renderer.domElement.style.width = '100%';
      renderer.domElement.style.height = `${height}px`;
      camera.aspect = w / height;
      camera.updateProjectionMatrix();
    };
    resize();
    const ro = new ResizeObserver(resize);
    ro.observe(el);

    let disposed = false;
    new GLTFLoader().load(
      url,
      (gltf) => {
        if (disposed) return;
        const root = gltf.scene;
        root.traverse((o) => {
          if ((o as THREE.Mesh).isMesh) o.castShadow = o.receiveShadow = true;
        });
        scene.add(root);
        // Frame the model: stand it on the ground, aim at its centre, fit its height
        const box = new THREE.Box3().setFromObject(root);
        const size = box.getSize(new THREE.Vector3());
        const centre = box.getCenter(new THREE.Vector3());
        ground.position.set(centre.x, box.min.y, centre.z);
        const r = Math.max(size.x, size.y, size.z) || 1;
        ground.scale.setScalar(r * 6);
        const dist = (r / 2 / Math.tan((camera.fov * Math.PI) / 360)) * 1.6;
        const dir = new THREE.Vector3(Math.sin(0.6), 0.32, Math.cos(0.6)).normalize();
        home = { pos: centre.clone().addScaledVector(dir, dist), target: centre.clone() };
        camera.position.copy(home.pos);
        camera.near = dist / 100;
        camera.far = dist * 100;
        camera.updateProjectionMatrix();
        controls.target.copy(centre);
        controls.minDistance = r * 0.4;
        controls.maxDistance = dist * 4;
        controls.update();
        key.position.copy(centre).add(new THREE.Vector3(r * 1.5, r * 2.5, r * 1.8));
        key.target.position.copy(centre);
        const s = key.shadow.camera as THREE.OrthographicCamera;
        s.left = s.bottom = -r * 1.5;
        s.right = s.top = r * 1.5;
        s.near = 0.01;
        s.far = r * 10;
        s.updateProjectionMatrix();
        setState('ready');
      },
      undefined,
      (e) => {
        if (disposed) return;
        setError(String((e as Error)?.message ?? e));
        setState('error');
      },
    );

    const reset = () => {
      if (!home) return;
      camera.position.copy(home.pos);
      controls.target.copy(home.target);
      controls.update();
    };
    renderer.domElement.addEventListener('dblclick', reset);
    renderer.setAnimationLoop(() => {
      controls.update();
      renderer.render(scene, camera);
    });

    return () => {
      disposed = true;
      ro.disconnect();
      renderer.setAnimationLoop(null);
      renderer.domElement.removeEventListener('dblclick', reset);
      controls.dispose();
      scene.traverse((o) => {
        const m = o as THREE.Mesh;
        m.geometry?.dispose();
        const mats = Array.isArray(m.material) ? m.material : m.material ? [m.material] : [];
        for (const mat of mats) {
          for (const v of Object.values(mat)) if (v instanceof THREE.Texture) v.dispose();
          mat.dispose();
        }
      });
      env.dispose();
      pmrem.dispose();
      renderer.dispose();
      renderer.domElement.remove();
    };
  }, [url, look, height]);

  return (
    <div style={{ position: 'relative', minHeight: height }}>
      <div ref={host} style={{ cursor: 'grab', touchAction: 'none' }} />
      {state === 'loading' && (
        <div style={{ position: 'absolute', inset: 0, display: 'grid', placeItems: 'center' }}>
          <Spin />
        </div>
      )}
      {state === 'error' && (
        <div style={{ position: 'absolute', inset: 0, display: 'grid', placeItems: 'center' }}>
          <Typography.Text type="danger">{error}</Typography.Text>
        </div>
      )}
    </div>
  );
}
