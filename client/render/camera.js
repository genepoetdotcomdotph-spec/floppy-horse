import * as THREE from 'three';

// One shared camera, side-on from the near side of the track, slightly above.
// It follows the middle of the pack and pulls back when the horses spread out.
export function createCamera() {
  const camera = new THREE.PerspectiveCamera(40, 16 / 9, 0.1, 600);
  const look = new THREE.Vector3(0, 1, 0);
  let back = 14, first = true, lookY = 1.0;
  return {
    camera,
    resize(w, h) { camera.aspect = w / h; camera.updateProjectionMatrix(); },
    update(horses, dt) {
      const xs = horses.map(h => h.distance).filter(Number.isFinite);
      if (!xs.length) return;
      const min = Math.min(...xs), max = Math.max(...xs);
      const mid = (min + max) / 2;
      // fit the spread across the screen width, with margin for the horses' length
      const halfFov = THREE.MathUtils.degToRad(camera.fov / 2);
      const needed = ((max - min) / 2 + 4.5) / (Math.tan(halfFov) * camera.aspect);
      const wantBack = Math.max(13, needed + 5);
      const k = first ? 1 : 1 - Math.exp(-dt * 3);
      first = false;
      back += (wantBack - back) * k;
      look.x += (mid + 1.2 - look.x) * k;
      look.y = lookY;
      camera.position.set(look.x - 2, 2.6 + back * 0.22, -back - 2);
      camera.lookAt(look.x, look.y, 0);
    },
    snap() { first = true; },
    // aim lower to lift the horses above the typing panel
    setLookY(y) { lookY = y; },
  };
}
