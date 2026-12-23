import * as THREE from 'three';

// Centres in local east/south metres. Each has a 7-cell margin of open sea
// in relief.png (16 m per cell). Keep the hull and wake within that margin.
const grounds = [[7728, -1936], [8288, 704], [3344, 3872], [-3792, 4624], [1744, -2272]];

function fishingBoat(red) {
  const boat = new THREE.Group();
  const cabin = new THREE.Group();
  boat.add(cabin);
  const box = (x, y, z, w, h, d, color) => {
    const part = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), new THREE.MeshStandardMaterial({ color }));
    part.position.set(x, y, z);
    cabin.add(part);
  };
  const paint = red ? 0xa32f23 : 0x184459, white = 0xfff5dd;
  // Bow points along +Z. The wheelhouse rolls with the hull, not the wake.
  const outline = new THREE.Shape();
  outline.moveTo(-1.9, 5); outline.lineTo(-1.9, -2);
  outline.quadraticCurveTo(-1.8, -5, 0, -6);
  outline.quadraticCurveTo(1.8, -5, 1.9, -2); outline.lineTo(1.9, 5);
  const hull = new THREE.ExtrudeGeometry(outline, { depth: 1.65, bevelEnabled: false });
  hull.rotateX(-Math.PI / 2).translate(0, -.5, 0);
  cabin.add(new THREE.Mesh(hull, new THREE.MeshStandardMaterial({ color: paint })));
  box(0, 1.8, 1, 3.2, 1.35, 4, white);
  box(0, 2.95, 1.1, 3, 1, 3.6, 0x193643);
  box(0, 3.55, 1, 3.6, .24, 4.2, white);
  box(0, 4.9, .4, .13, 2.8, .13, 0x453c36);
  box(0, 5.6, .4, 1.65, .12, .12, white);
  box(0, 6.4, .4, .29, .3, .29, 0xff6020);

  const foam = new THREE.BufferGeometry();
  const points = [], colors = [];
  for (const side of [-1, 1]) {
    for (const [x, z, opacity] of [[1, 2, .8], [8, -24, 0], [4, -24, 0], [1, 2, .8], [4, -24, 0], [1, -5, .55]]) {
      points.push(side * x, .065, z); colors.push(1, 1, 1, opacity);
    }
  }
  foam.setAttribute('position', new THREE.Float32BufferAttribute(points, 3));
  foam.setAttribute('color', new THREE.Float32BufferAttribute(colors, 4));
  boat.add(new THREE.Mesh(foam, new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false, side: THREE.DoubleSide })));
  return { boat, cabin };
}

export function fjordLife({ scene, camera, onFrame }) {
  const wing = new THREE.BufferGeometry();
  wing.setAttribute('position', new THREE.Float32BufferAttribute([
    -1, 0, -.3, -.4, .2, .12, 0, 0, -.18, 0, 0, .25, .4, .2, .12, 1, 0, -.3
  ], 3));
  wing.setIndex([0, 1, 2, 1, 3, 2, 2, 3, 4, 2, 4, 5]);
  const feathers = new THREE.MeshBasicMaterial({ color: 0xfff6e7, side: THREE.DoubleSide });
  grounds.forEach(([x, z], i) => {
    const { boat, cabin } = fishingBoat(i % 2 === 0);
    const flock = Array.from({ length: 4 }, () => new THREE.Mesh(wing, feathers));
    const group = new THREE.Group();
    group.position.set(x, 0, z); group.add(boat, ...flock); scene.add(group);
    onFrame(({ time }) => {
      group.visible = camera.position.distanceToSquared(group.position) < 1400 ** 2;
      if (!group.visible) return;
      const a = time * .045 + i * 2;
      boat.position.set(76 * Math.sin(a), 0, 76 * Math.cos(a));
      boat.rotation.y = a + Math.PI / 2;
      cabin.rotation.z = .045 * Math.sin(time * 1.5 + i);
      cabin.position.y = .09 * Math.sin(time * 2 + i);
      flock.forEach((bird, j) => {
        const b = time * (.21 + .012 * j) + j * 1.2;
        bird.position.set(boat.position.x + 24 * Math.sin(b), 10 + j * 3 + 3 * Math.sin(b * 2), boat.position.z + 24 * Math.cos(b));
        bird.rotation.set(0, b + Math.PI / 2, .4 + .22 * Math.sin(b), 'YXZ');
      });
    });
  });
}
