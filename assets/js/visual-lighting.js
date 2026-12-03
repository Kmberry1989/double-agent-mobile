export function enableSoftShadows(THREE, renderer) {
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.shadowMap.autoUpdate = true;
}

export function addSoftKeyLight(THREE, scene, {
  color = 0xffe4bd, intensity = 0.7, position = [-18, 24, 12],
  bounds = 38, mapSize = 1024, far = 180,
} = {}) {
  const light = new THREE.DirectionalLight(color, intensity);
  light.position.set(...position);
  light.castShadow = true;
  light.shadow.mapSize.set(mapSize, mapSize);
  light.shadow.camera.left = -bounds;
  light.shadow.camera.right = bounds;
  light.shadow.camera.top = bounds;
  light.shadow.camera.bottom = -bounds;
  light.shadow.camera.near = 0.5;
  light.shadow.camera.far = far;
  light.shadow.bias = -0.00025;
  light.shadow.normalBias = 0.025;
  light.shadow.radius = 4;
  light.shadow.camera.updateProjectionMatrix();
  scene.add(light);
  return light;
}
