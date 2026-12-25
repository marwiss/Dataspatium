// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The sun over a model in the 3D view (P-329): the view's light comes from where the sun stands (data/sun) and casts shadows, on the
 * model itself and on level ground at its lowest point. The shadows are one picture of the model seen from the sun (a shadow map),
 * drawn again only when the sun, the elements shown or their places change, not for every picture. What a filter hides casts none;
 * what a section cuts away still does, so that a room looked into from above keeps the light it has. Glass and other see-through
 * surfaces cast none.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('viz/model-sun', [], () => {
    /** The side of the shadows' picture in pixels, where the graphics card has room for it. */
    const MAP = 4096;
    /** The light: the sun's strength and the sky's while the sun is shown. */
    const SUN = 2.6; const SKY = 1.3;

    /**
     * @param {{THREE: any, renderer: any, scene: any, light: any, sky: any, meshes: any, parts: any[], groups: any[], redraw: () => void}} view
     *   light and sky: the view's own lights, which get their strength and place back; parts: the drawn batches; groups: what is
     *   drawn over them (colours, the choice, ghosts), which takes the shadows too
     */
    function create(view) {
      const { THREE, renderer, light, sky } = view;
      const before = { at: light.position.clone(), sun: light.intensity, sky: sky.intensity };
      /** The ground the shadows fall on, made when first needed. @type {any} */ let ground = null;
      /** The direction to the sun in the view (Y up), or null without it. @type {any} */ let towards = null;
      const casting = (cast) => {
        for (const p of view.parts) { if (p.points) continue; p.mesh.castShadow = cast && !p.material.transparent; p.mesh.receiveShadow = cast; }
        for (const g of view.groups) for (const m of g.children) m.receiveShadow = cast;
      };
      function place() {
        const b = view.meshes.focus; const centre = new THREE.Vector3((b.min[0] + b.max[0]) / 2, (b.min[1] + b.max[1]) / 2, (b.min[2] + b.max[2]) / 2);
        const r = Math.max(1, Math.hypot(b.max[0] - b.min[0], b.max[1] - b.min[1], b.max[2] - b.min[2]) / 2) * 1.05;
        light.target.position.copy(centre); light.target.updateMatrixWorld();
        light.position.copy(centre).addScaledVector(towards, 2 * r);
        const c = light.shadow.camera; const texel = 2 * r / light.shadow.mapSize.x;
        c.left = -r; c.right = r; c.top = r; c.bottom = -r; c.near = 0.1 * r; c.far = 4 * r; c.updateProjectionMatrix();
        light.shadow.normalBias = texel * 1.5; light.shadow.bias = -(0.01 + texel) / (3.9 * r);
        if (!ground) {
          ground = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.ShadowMaterial({ opacity: 0.35, depthWrite: false }));
          ground.rotation.x = -Math.PI / 2; ground.receiveShadow = true;
          view.scene.add(ground);
        }
        ground.visible = towards.y > 0; ground.position.set(centre.x, b.min[1] - 0.01, centre.z); ground.scale.set(12 * r, 12 * r, 1);
      }
      function off() {
        if (!towards) return;
        towards = null; light.castShadow = false; light.position.copy(before.at); light.target.position.set(0, 0, 0); light.target.updateMatrixWorld();
        light.intensity = before.sun; sky.intensity = before.sky;
        casting(false);
        if (light.shadow.map) { light.shadow.map.dispose(); light.shadow.map = null; }
        if (ground) { view.scene.remove(ground); ground.geometry.dispose(); ground.material.dispose(); ground = null; }
      }
      return {
        /** Shows the sun from a direction of the view (length one), below the horizon as night; null takes it away. @param {number[]|null} dir */
        set(dir) {
          if (!dir) off();
          else {
            towards = new THREE.Vector3().fromArray(dir).normalize();
            const up = towards.y > 0; const size = Math.min(MAP, renderer.capabilities.maxTextureSize || MAP);
            if (light.shadow.mapSize.x !== size) light.shadow.mapSize.set(size, size);
            renderer.shadowMap.enabled = true; renderer.shadowMap.autoUpdate = false; renderer.shadowMap.needsUpdate = true;
            place();
            light.castShadow = up; light.intensity = up ? SUN : 0; sky.intensity = SKY;
            casting(up);
          }
          view.redraw();
          return !!dir;
        },
        /** Whether what is drawn now takes shadows. */
        on: () => !!towards && towards.y > 0,
        /** The elements shown, or their places, have changed. */
        changed() { if (!towards) return; place(); renderer.shadowMap.needsUpdate = true; },
        dispose() { off(); },
      };
    }
    return { create };
  });
})();
