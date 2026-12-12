import { useEffect, useRef, useState } from "react";
import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";

const MODEL_URL = "./Keseluruhan%20Gedung%20USM.glb";

export default function App() {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [selectedBuilding, setSelectedBuilding] = useState<string | null>(null);
  const [statusText, setStatusText] = useState<string>("Memuat model 3D kampus...");

  const resetCameraRef = useRef<(() => void) | null>(null);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    const scene = new THREE.Scene();
    scene.background = new THREE.Color("#dbeafe");

    const width = container.clientWidth || window.innerWidth;
    const height = container.clientHeight || window.innerHeight;

    const camera = new THREE.PerspectiveCamera(50, width / height, 0.1, 2000);
    const defaultCamPos = new THREE.Vector3(25, 20, 25);
    const defaultTarget = new THREE.Vector3(0, 0, 0);
    camera.position.copy(defaultCamPos);

    const renderer = new THREE.WebGLRenderer({ antialias: true });
    renderer.setSize(width, height);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    container.appendChild(renderer.domElement);

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.target.copy(defaultTarget);

    // Pencahayaan agar gedung terlihat jelas
    scene.add(new THREE.AmbientLight(0xffffff, 1.1));
    const dirLight = new THREE.DirectionalLight(0xffffff, 1.5);
    dirLight.position.set(30, 50, 30);
    scene.add(dirLight);

    let campusRoot: THREE.Object3D | null = null;
    let targetCamPos: THREE.Vector3 | null = null;
    let targetLookAt: THREE.Vector3 | null = null;
    let currentFocusedName: string | null = null;

    const zoomOutToOverview = () => {
      currentFocusedName = null;
      setSelectedBuilding(null);
      if (campusRoot) {
        const box = new THREE.Box3().setFromObject(campusRoot);
        const center = box.getCenter(new THREE.Vector3());
        const size = box.getSize(new THREE.Vector3());
        const maxDim = Math.max(size.x, size.y, size.z, 10);
        targetLookAt = center.clone();
        targetCamPos = center.clone().add(new THREE.Vector3(maxDim * 1.1, maxDim * 0.8, maxDim * 1.1));
      } else {
        targetLookAt = defaultTarget.clone();
        targetCamPos = defaultCamPos.clone();
      }
    };

    resetCameraRef.current = zoomOutToOverview;

    const loader = new GLTFLoader();
    loader.load(
      MODEL_URL,
      (gltf) => {
        campusRoot = gltf.scene;
        scene.add(campusRoot);
        setStatusText("Klik bangunan untuk zoom in & lihat nama • Klik lagi atau tekan Zoom Out untuk kembali");
        zoomOutToOverview();
        if (targetCamPos && targetLookAt) {
          camera.position.copy(targetCamPos);
          controls.target.copy(targetLookAt);
          targetCamPos = null;
          targetLookAt = null;
        }
      },
      undefined,
      () => {
        setStatusText("Gagal memuat file .glb. Pastikan nama file di repository sesuai.");
      }
    );

    const raycaster = new THREE.Raycaster();
    const pointer = new THREE.Vector2();
    let downX = 0;
    let downY = 0;

    const onPointerDown = (e: PointerEvent) => {
      downX = e.clientX;
      downY = e.clientY;
    };

    const onPointerUp = (e: PointerEvent) => {
      // Abaikan jika user sedang menggeser/memutar kamera (drag)
      const moveDist = Math.hypot(e.clientX - downX, e.clientY - downY);
      if (moveDist > 6 || !campusRoot) return;

      const rect = renderer.domElement.getBoundingClientRect();
      pointer.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
      pointer.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;

      raycaster.setFromCamera(pointer, camera);
      const hits = raycaster.intersectObjects(campusRoot.children, true);

      if (hits.length === 0) return;

      // Cari nama object/parent terdekat yang bermakna
      let obj: THREE.Object3D | null = hits[0].object;
      let buildingName = obj.name || "Bangunan Kampus";
      while (obj && obj !== campusRoot) {
        if (obj.name && !obj.name.toLowerCase().includes("mesh")) {
          buildingName = obj.name;
          break;
        }
        obj = obj.parent;
      }

      // Jika gedung yang sama diklik lagi -> zoom out
      if (currentFocusedName === buildingName) {
        zoomOutToOverview();
        return;
      }

      // Zoom in ke titik/gedung yang diklik
      currentFocusedName = buildingName;
      setSelectedBuilding(buildingName.replaceAll("_", " "));

      const hitPoint = hits[0].point.clone();
      const box = new THREE.Box3().setFromObject(hits[0].object);
      const center = box.isEmpty() ? hitPoint : box.getCenter(new THREE.Vector3());
      const size = box.getSize(new THREE.Vector3());
      const radius = Math.max(size.x, size.y, size.z, 4);

      const dir = camera.position.clone().sub(controls.target).normalize();
      targetLookAt = center;
      targetCamPos = center.clone().add(dir.multiplyScalar(radius * 1.4 + 4));
    };

    renderer.domElement.addEventListener("pointerdown", onPointerDown);
    renderer.domElement.addEventListener("pointerup", onPointerUp);

    const onResize = () => {
      if (!container) return;
      const w = container.clientWidth || window.innerWidth;
      const h = container.clientHeight || window.innerHeight;
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    };
    window.addEventListener("resize", onResize);

    let animId = 0;
    const animate = () => {
      animId = requestAnimationFrame(animate);
      if (targetCamPos && targetLookAt) {
        camera.position.lerp(targetCamPos, 0.08);
        controls.target.lerp(targetLookAt, 0.08);
        if (camera.position.distanceTo(targetCamPos) < 0.08 && controls.target.distanceTo(targetLookAt) < 0.08) {
          camera.position.copy(targetCamPos);
          controls.target.copy(targetLookAt);
          targetCamPos = null;
          targetLookAt = null;
        }
      }
      controls.update();
      renderer.render(scene, camera);
    };
    animate();

    return () => {
      cancelAnimationFrame(animId);
      window.removeEventListener("resize", onResize);
      renderer.domElement.removeEventListener("pointerdown", onPointerDown);
      renderer.domElement.removeEventListener("pointerup", onPointerUp);
      controls.dispose();
      renderer.dispose();
      if (renderer.domElement.parentNode === container) {
        container.removeChild(renderer.domElement);
      }
    };
  }, []);

  return (
    <div style={{ position: "relative", width: "100vw", height: "100vh", overflow: "hidden" }}>
      <div ref={containerRef} style={{ width: "100%", height: "100%" }} />

      <div
        style={{
          position: "absolute",
          top: 16,
          left: 16,
          background: "rgba(15, 23, 42, 0.82)",
          color: "#ffffff",
          padding: "10px 14px",
          borderRadius: 10,
          fontFamily: "sans-serif",
          fontSize: 13,
        }}
      >
        {statusText}
      </div>

      {selectedBuilding && (
        <div
          style={{
            position: "absolute",
            bottom: 24,
            left: "50%",
            transform: "translateX(-50%)",
            background: "rgba(15, 23, 42, 0.9)",
            color: "#ffffff",
            padding: "12px 18px",
            borderRadius: 12,
            fontFamily: "sans-serif",
            display: "flex",
            alignItems: "center",
            gap: 12,
          }}
        >
          <strong style={{ fontSize: 16 }}>{selectedBuilding}</strong>
          <button
            type="button"
            onClick={() => resetCameraRef.current?.()}
            style={{
              padding: "6px 12px",
              borderRadius: 8,
              border: "none",
              cursor: "pointer",
              background: "#38bdf8",
              color: "#0f172a",
              fontWeight: 600,
            }}
          >
            Zoom Out
          </button>
        </div>
      )}
    </div>
  );
}
