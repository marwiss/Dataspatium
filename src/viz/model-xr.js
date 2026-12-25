// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The 3D view in VR glasses (P-431, WebXR): offered only where the browser says that it has glasses to show in, which no page can
 * know from the start, so the question is asked once and answered later. The person stands on the ground under the camera, in the
 * model's own size, looking the way the camera did; a stick of the controllers moves, and one pushed to the side turns by steps. The
 * section, what is hidden and the colours are as in the view. When the glasses are taken off the view is as it was.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('viz/model-xr', [], () => {
    /** The height of the eyes over the ground, for where the ground is put under the camera. */
    const EYES = 1.6;
    const SPEED = 2; const TURN = Math.PI / 6; const DEAD = 0.2;
    /** @type {boolean} */ let has = false; /** @type {Promise<boolean>|null} */ let asked = null;
    /** Asks the browser whether it has glasses; false where it cannot tell. @param {any} [xr] @returns {Promise<boolean>} */
    function ask(xr) {
      if (xr === undefined && asked) return asked;
      const from = xr === undefined ? /** @type {any} */ (navigator).xr : xr;
      const p = Promise.resolve().then(() => (from && from.isSessionSupported ? from.isSessionSupported('immersive-vr') : false)).then((ok) => { has = ok === true; return has; }, () => { has = false; return false; });
      asked = p;
      return p;
    }
    /** What the sticks say: ahead and to the side, and a turn. @param {any[]} sources the session's inputSources @param {{held: boolean}} state */
    function sticks(sources, state) {
      let ahead = 0; let side = 0; let turn = 0;
      for (const x of sources || []) {
        const a = x && x.gamepad && x.gamepad.axes; if (!a || a.length < 4) continue;
        const [h, v] = [Math.abs(a[2]) > DEAD ? a[2] : 0, Math.abs(a[3]) > DEAD ? a[3] : 0];
        ahead -= v; if (x.handedness === 'right') turn += h; else side += h;
      }
      const go = Math.abs(turn) > 0.6; const step = go && !state.held ? -Math.sign(turn) : 0; state.held = go;
      return { ahead: Math.max(-1, Math.min(1, ahead)), side: Math.max(-1, Math.min(1, side)), turn: step };
    }
    /**
     * Shows the view in the glasses. Call it straight from the person's press, or the browser refuses.
     * @param {{THREE: any, renderer: any, scene: any, camera: any, before: (camera: any) => void, done: () => void}} o camera: a perspective one
     * @returns {Promise<any>} the session, which ends when the person ends it
     */
    async function enter(o) {
      const { THREE, renderer, scene, camera } = o;
      const session = await /** @type {any} */ (navigator).xr.requestSession('immersive-vr', { requiredFeatures: ['local-floor'] });
      const kept = { position: camera.position.clone(), quaternion: camera.quaternion.clone() };
      const rig = new THREE.Group(); const d = camera.getWorldDirection(new THREE.Vector3());
      rig.position.copy(camera.position); rig.position.y -= EYES; rig.rotation.y = Math.atan2(-d.x, -d.z);
      scene.add(rig); rig.add(camera);
      const back = () => {
        renderer.setAnimationLoop(null); renderer.xr.enabled = false; rig.remove(camera); scene.remove(rig);
        camera.position.copy(kept.position); camera.quaternion.copy(kept.quaternion); camera.scale.set(1, 1, 1); camera.updateProjectionMatrix(); camera.updateMatrixWorld(true);
        o.done();
      };
      session.addEventListener('end', back);
      renderer.xr.enabled = true; renderer.xr.setReferenceSpaceType('local-floor');
      try { await renderer.xr.setSession(session); } catch (err) { await session.end().catch(() => {}); throw err; }
      const state = { held: false }; let last = 0; const up = new THREE.Vector3(0, 1, 0);
      renderer.setAnimationLoop((now) => {
        const dt = last ? Math.min(0.1, (now - last) / 1000) : 0; last = now;
        const s = sticks(Array.from(session.inputSources || []), state);
        if (s.ahead || s.side) {
          const to = camera.getWorldDirection(new THREE.Vector3()); to.y = 0; to.normalize();
          rig.position.addScaledVector(to, s.ahead * SPEED * dt).addScaledVector(to.clone().cross(up), s.side * SPEED * dt);
        }
        if (s.turn) { const at = camera.getWorldPosition(new THREE.Vector3()); rig.position.sub(at).applyAxisAngle(up, s.turn * TURN).add(at); rig.rotation.y += s.turn * TURN; }
        o.before(camera);
        renderer.render(scene, camera);
      });
      return session;
    }
    return { ask, has: () => has, sticks, enter };
  });
})();
