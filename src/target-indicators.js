import * as THREE from "three";

function makeMarker(color, accent) {
  const marker = new THREE.Group();
  const cone = new THREE.ConeGeometry(.22, .42, 6);
  cone.rotateZ(Math.PI);
  const body = new THREE.Mesh(cone, new THREE.MeshStandardMaterial({
    color, emissive: color, emissiveIntensity: .32, flatShading: true, roughness: .72,
  }));
  const edges = new THREE.LineSegments(new THREE.EdgesGeometry(cone), new THREE.LineBasicMaterial({ color: accent }));
  body.add(edges);
  body.position.y = .26;
  const circle = new THREE.Mesh(new THREE.TorusGeometry(.126, .035, 5, 18),
    new THREE.MeshBasicMaterial({ color: accent }));
  circle.position.y = .59;
  marker.add(body, circle);
  marker.visible = false;
  return { marker, body, circle };
}

export function createTargetIndicators(scene, camera, canvas) {
  const selection = makeMarker(0xf8a640, 0xffedab);
  const focus = makeMarker(0x25c7dc, 0xb3fff8);
  const outline = new THREE.Group();
  const bounds = new THREE.Box3();
  selection.marker.name = "Selected object marker";
  focus.marker.name = "Ground focus marker";
  outline.name = "Selected object outline";
  const material = new THREE.ShaderMaterial({
    uniforms: { viewport: { value: new THREE.Vector2(1, 1) } },
    side: THREE.BackSide,
    depthWrite: false,
    vertexShader: `
      uniform vec2 viewport;
      void main() {
        vec4 viewPosition = modelViewMatrix * vec4(position, 1.0);
        vec4 clip = projectionMatrix * viewPosition;
        vec3 viewNormal = normalMatrix * normal;
        vec2 projectedNormal = (projectionMatrix * vec4(viewNormal, 0.0)).xy;
        vec2 pixelDirection = projectedNormal * viewport;
        pixelDirection /= max(length(pixelDirection), 0.0001);
        clip.xy += pixelDirection * (5.4 / viewport) * clip.w;
        gl_Position = clip;
      }
    `,
    fragmentShader: `
      void main() {
        gl_FragColor = vec4(1.0, 0.81, 0.32, 1.0);
      }
    `,
  });
  let selected;
  const meshes = [];
  const anchor = new THREE.Vector3();
  scene.add(selection.marker, focus.marker, outline);

  function syncOutline(object) {
    if (object === selected) return;
    selected = object;
    outline.clear();
    meshes.length = 0;
    object?.traverse(source => {
      if (!source.isMesh || !source.geometry.attributes.normal) return;
      const shell = new THREE.Mesh(source.geometry, material);
      shell.matrixAutoUpdate = false;
      shell.frustumCulled = false;
      shell.renderOrder = 3;
      outline.add(shell);
      meshes.push({ source, shell });
    });
  }

  function animate({ marker, body, circle }, position, time, phase) {
    const scale = THREE.MathUtils.clamp(position.distanceTo(camera.position) * .14, .65, 4);
    marker.visible = true;
    marker.position.copy(position);
    marker.position.y += scale * (.18 + .10 * Math.sin(time * 4 + phase));
    marker.scale.setScalar(scale);
    body.rotation.y = time * 1.8 + phase;
    circle.quaternion.copy(camera.quaternion);
  }

  function update(object, groundPoint, now) {
    syncOutline(object);
    selection.marker.visible = false;
    const time = now / 1000;
    if (object) {
      bounds.setFromObject(object);
      if (!bounds.isEmpty()) {
        bounds.getCenter(anchor);
        anchor.y = bounds.max.y;
        animate(selection, anchor, time, 0);
      }
      material.uniforms.viewport.value.set(Math.max(1, canvas.clientWidth), Math.max(1, canvas.clientHeight));
      for (const { source, shell } of meshes) {
        shell.matrix.copy(source.matrixWorld);
        shell.matrixWorldNeedsUpdate = true;
        shell.visible = source.visible;
        for (let parent = source.parent; shell.visible && parent && parent !== object; parent = parent.parent) {
          shell.visible = parent.visible;
        }
      }
    }
    focus.marker.visible = !!groundPoint;
    if (groundPoint) animate(focus, groundPoint, time, Math.PI);
  }

  return { update };
}
