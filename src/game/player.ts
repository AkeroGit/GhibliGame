import * as THREE from 'three';
import { blockedAt, camLimits, groundAt, heightAt, inBrook, slopeAt } from '../world/terrain';
import { InputController } from './input';
import { createCharacter, animateCharacter } from './character';
import { clamp } from '../lib/noise';

/** Player: the hand-built tea-keeper rig (see character.ts) plus movement on the terrain. */
export function createPlayer() {
  const root = new THREE.Group();
  const rig = createCharacter();
  root.add(rig.root);
  // small soft contact shadow (ambient occlusion under the shoes); the sun casts her real shadow
  const blobTex = (() => {
    const cv = document.createElement('canvas'); cv.width = cv.height = 64;
    const g = cv.getContext('2d')!;
    const grd = g.createRadialGradient(32, 32, 2, 32, 32, 32);
    grd.addColorStop(0, 'rgba(40,38,44,0.30)'); grd.addColorStop(0.55, 'rgba(40,38,44,0.10)'); grd.addColorStop(1, 'rgba(40,38,44,0)');
    g.fillStyle = grd; g.fillRect(0, 0, 64, 64);
    return new THREE.CanvasTexture(cv);
  })();
  const blobShadow = new THREE.Mesh(new THREE.CircleGeometry(0.3, 20), new THREE.MeshBasicMaterial({ map: blobTex, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 }));
  blobShadow.rotation.x = -Math.PI / 2;
  blobShadow.position.y = 0.03;
  blobShadow.scale.set(1, 0.8, 1);
  root.add(blobShadow);
  const anim = { phase: 0, blink: 2, lean: 0 };
  let lastHeading = 0;
  return {
    root,
    rig,
    position: root.position,
    velocity: new THREE.Vector3(),
    heading: 0,
    speed: 0,
    update(input: InputController, dt: number, cameraYaw: number, time: number) {
      input.update();
      const s = input.state;
      const desired = new THREE.Vector3(s.move.x, 0, s.move.y);
      desired.applyAxisAngle(new THREE.Vector3(0, 1, 0), cameraYaw);
      if (desired.lengthSq() > 0.001) {
        const maxSpeed = s.sprint ? 6.2 : 3.6;
        const target = desired.multiplyScalar(maxSpeed);
        this.velocity.lerp(target, 1 - Math.exp(-dt * 12));
        this.heading = Math.atan2(this.velocity.x, this.velocity.z);
      } else {
        this.velocity.lerp(new THREE.Vector3(), 1 - Math.exp(-dt * 15));
      }
      const next = this.position.clone().addScaledVector(this.velocity, dt);
      const edge = 106;
      next.x = clamp(next.x, -edge, edge); next.z = clamp(next.z, -edge, edge);
      // walls and furniture: slide along whichever axis is still free
      // (also: no stepping up more than a stair's height at once)
      const y0 = this.position.y;
      const blocked = (x: number, z: number) => blockedAt(x, z) || groundAt(x, z) - y0 > 0.42;
      if (blocked(next.x, next.z) && !blockedAt(this.position.x, this.position.z)) {
        if (!blocked(next.x, this.position.z)) next.z = this.position.z;
        else if (!blocked(this.position.x, next.z)) next.x = this.position.x;
        else { next.x = this.position.x; next.z = this.position.z; }
      }
      // avoid walking into steep rock faces / water; stay on the playable meadow
      const slope = slopeAt(next.x, next.z);
      const onDeck = groundAt(next.x, next.z) > heightAt(next.x, next.z) + 0.05;
      if (!onDeck && (heightAt(next.x, next.z) < 0.15 || slope > 1.15 || inBrook(next.x, next.z))) this.velocity.multiplyScalar(0.05);
      else this.position.copy(next);
      this.position.y = groundAt(this.position.x, this.position.z) + 0.02;
      this.speed = this.velocity.length();
      root.rotation.y = THREE.MathUtils.damp(root.rotation.y, this.heading, 11, dt);

      const turnRate = THREE.MathUtils.euclideanModulo(this.heading - lastHeading + Math.PI, Math.PI * 2) - Math.PI;
      lastHeading = this.heading;
      animateCharacter(rig, time, this.speed, dt > 0 ? turnRate / dt : 0, dt, anim);
    },
  };
}

export interface FollowCamera {
  camera: THREE.PerspectiveCamera;
  yaw: number;
  pitch: number;
  indoor: number; // 0 outdoors .. 1 inside a building (smoothed)
  update(player: THREE.Object3D, input: InputController, dt: number): void;
  reset(player: THREE.Object3D): void;
}

/** Camera from behind: shoulder-height framing, collision-free spring, mouse/touch orbit. */
export function createFollowCamera(camera: THREE.PerspectiveCamera): FollowCamera {
  const target = new THREE.Vector3();
  const desired = new THREE.Vector3();
  const look = new THREE.Vector3();
  const pivot = new THREE.Vector3();
  const state: FollowCamera = {
    camera, yaw: 0, pitch: 0.28, indoor: 0,
    update(player, input, dt) {
      this.yaw -= input.state.look.x * 0.0025;
      this.pitch = clamp(this.pitch - input.state.look.y * 0.002, -0.15, 0.85);
      input.state.look.set(0, 0);
      target.copy(player.position).add(new THREE.Vector3(0, 1.15, 0));
      let w = 0;
      for (const f of camLimits) w = Math.max(w, f.weight(player.position.x, player.position.z));
      const ind = (this.indoor = THREE.MathUtils.damp(this.indoor, w, 5, dt));
      const dist = 6.6 - 3.3 * ind;
      // indoors: lower, closer, and over the right shoulder so the hat doesn't fill the frame
      const side = 0.75 * Math.max(0, ind - 0.7) / 0.3;
      target.add(new THREE.Vector3(Math.cos(this.yaw), 0, -Math.sin(this.yaw)).multiplyScalar(side));
      // the shoulder offset must not push the pivot through a wall (she may stand right beside one)
      if (side > 0) { pivot.copy(player.position).y += 1.15; for (const f of camLimits) f.collide(pivot, target, true); }
      desired.set(
        Math.sin(this.yaw) * Math.cos(this.pitch) * dist,
        Math.sin(this.pitch) * dist * (1 - 0.75 * ind) + 1.6 - 1.45 * ind,
        Math.cos(this.yaw) * Math.cos(this.pitch) * dist,
      ).add(target);
      for (const f of camLimits) f.collide(target, desired);
      camera.position.lerp(desired, 1 - Math.exp(-dt * 9));
      for (const f of camLimits) f.collide(target, camera.position); // the smoothed path may still swing through a wall
      look.copy(target).add(new THREE.Vector3(0, 0.2, 0));
      camera.lookAt(look);
    },
    reset(player) {
      this.yaw = player.rotation.y;
      this.pitch = 0.28;
    },
  };
  return state;
}
