import test from 'node:test';
import assert from 'node:assert/strict';
import { Mesh, MeshBasicMaterial, MeshStandardMaterial, Scene, ShaderLib, ShaderMaterial } from 'three';

import { bendAll, bendMaterial, COURSE, layCourse } from '../drive/bend.js';
import { planCity } from '../drive/city-plan.js';
import { bendsBetween, offAt } from '../drive/course.js';
import { dress } from '../drive/surface.js';

const shaderOf = ({ vertexShader, fragmentShader }) => ({ uniforms: {}, vertexShader, fragmentShader });

test('the last thing done to a vertex is to shift it by the bend', () => {
  const material = bendMaterial(new MeshBasicMaterial());
  const shader = shaderOf(ShaderLib.basic);
  material.onBeforeCompile(shader);
  assert.equal(shader.uniforms.course, COURSE);
  assert.ok(shader.vertexShader.lastIndexOf('gl_Position +=') > shader.vertexShader.lastIndexOf('#include'));
  assert.match(shader.vertexShader, /\}\s*$/);
  // Once is enough, however often it is asked for.
  const { onBeforeCompile } = material;
  assert.equal(bendMaterial(material).onBeforeCompile, onBeforeCompile);
});

test('what was done to a material before stays, and keeps its shader apart from others', () => {
  const made = dress(new MeshStandardMaterial(), 'test', 'void make(vec3 paint) {}', { along: { value: 3 } });
  const own = made.customProgramCacheKey();
  const shader = shaderOf(ShaderLib.standard);
  bendMaterial(made).onBeforeCompile(shader);
  assert.ok(shader.uniforms.along && shader.uniforms.course);
  assert.match(shader.vertexShader, /vBend = bend\(vWorld\.z\)/);
  assert.notEqual(made.customProgramCacheKey(), own);
  assert.match(made.customProgramCacheKey(), new RegExp(own));
  assert.equal('BENDS' in made.defines, true);
});

test('all that is in the scene is bent, but for what has a shader of its own', () => {
  const scene = new Scene();
  const [plain, several, own] = [new MeshBasicMaterial(), [new MeshBasicMaterial(), new MeshBasicMaterial()], new ShaderMaterial()];
  const before = own.onBeforeCompile;
  scene.add(new Mesh(undefined, plain), new Mesh(undefined, several), new Mesh(undefined, own));
  bendAll(scene);
  assert.ok([plain, ...several].every((material) => material.customProgramCacheKey().startsWith('bent')));
  assert.equal(own.onBeforeCompile, before);
});

test('the houses leave the road in sight, far enough to see what is on it', () => {
  // From the eye, 8.2 m behind the car, to the middle lane at some distance, past the inner house fronts.
  const front = Math.min(...planCity().flatMap(({ parts }) => parts.brick.map(({ at, size }) => Math.abs(at[0]) - size[0] / 2)));
  assert.ok(front > 8);

  for (const { from, to, way } of bendsBetween(0, 3200)) {
    for (let at = from; at < to; at += 20) {
      layCourse(at);
      const end = offAt(COURSE.value, 75);

      for (let ahead = 0; ahead < 75; ahead += 5) {
        const sight = (end * (ahead + 8.2)) / 83.2;
        assert.ok((sight - offAt(COURSE.value, ahead)) * way < front, `${at} + ${ahead}`);
      }
    }
  }
});
