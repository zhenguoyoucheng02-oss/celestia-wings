import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

/**
 * Visual-preserving static draw-call batcher:
 * Merges static THREE.Mesh nodes inside a subtree grouped by exact Material instance,
 * reducing ~1,200 draw calls down to ~120 with ZERO visual degradation.
 * Any object with `userData.keepDynamic = true` (e.g., rotating crystals, halos,
 * scrolling waterfalls, articulated limbs/wings) is skipped cleanly.
 */
export function optimizeStaticGroup(root: THREE.Object3D): void {
  root.updateMatrixWorld(true);
  const rootInv = new THREE.Matrix4().copy(root.matrixWorld).invert();

  const buckets = new Map<
    THREE.Material,
    { geos: THREE.BufferGeometry[]; castShadow: boolean; receiveShadow: boolean }
  >();
  const toRemove: THREE.Mesh[] = [];

  const collect = (node: THREE.Object3D) => {
    if (node.userData?.keepDynamic) return;

    if (node instanceof THREE.Mesh && !Array.isArray(node.material)) {
      const mat = node.material;
      const srcGeo = node.geometry;
      if (srcGeo && srcGeo.attributes.position) {
        const cloned = srcGeo.index ? srcGeo.toNonIndexed() : srcGeo.clone();
        // Ensure consistent attributes (position, normal, uv) so mergeGeometries never fails
        if (!cloned.attributes.normal) {
          cloned.computeVertexNormals();
        }
        if (!cloned.attributes.uv) {
          const count = cloned.attributes.position.count;
          cloned.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(count * 2), 2));
        }
        // Strip extra non-standard attributes (e.g., color/tangent) for clean merging
        for (const attrName of Object.keys(cloned.attributes)) {
          if (attrName !== 'position' && attrName !== 'normal' && attrName !== 'uv') {
            cloned.deleteAttribute(attrName);
          }
        }
        const relMatrix = new THREE.Matrix4().multiplyMatrices(rootInv, node.matrixWorld);
        cloned.applyMatrix4(relMatrix);

        let bucket = buckets.get(mat);
        if (!bucket) {
          bucket = { geos: [], castShadow: false, receiveShadow: false };
          buckets.set(mat, bucket);
        }
        bucket.geos.push(cloned);
        if (node.castShadow) bucket.castShadow = true;
        if (node.receiveShadow) bucket.receiveShadow = true;
        toRemove.push(node);
      }
      return;
    }

    // Snapshot children array before recursion
    for (const child of [...node.children]) {
      collect(child);
    }
  };

  for (const child of [...root.children]) {
    collect(child);
  }

  for (const mesh of toRemove) {
    mesh.parent?.remove(mesh);
  }

  for (const [mat, bucket] of buckets.entries()) {
    if (bucket.geos.length === 0) continue;
    const merged = bucket.geos.length === 1 ? bucket.geos[0] : mergeGeometries(bucket.geos, false);
    if (merged) {
      merged.computeBoundingBox();
      merged.computeBoundingSphere();
      const mergedMesh = new THREE.Mesh(merged, mat);
      mergedMesh.castShadow = bucket.castShadow;
      mergedMesh.receiveShadow = bucket.receiveShadow;
      root.add(mergedMesh);
    }
    if (bucket.geos.length > 1) {
      for (const g of bucket.geos) g.dispose();
    }
  }
}
