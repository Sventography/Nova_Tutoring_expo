// Execute the real Cloud component with Three objects and React lifecycle hooks.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const ts = require('typescript');
const React = require('react');
const {act, create} = require('react-test-renderer');
const THREE = require('three');
global.IS_REACT_ACT_ENVIRONMENT = true;
const source = fs.readFileSync('app/components/island3d/NovaIsland3DScene.tsx', 'utf8');
const ast = ts.createSourceFile('scene.tsx', source, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
const cloud = ast.statements.find(node => ts.isFunctionDeclaration(node) && node.name?.text === 'Cloud');
let frame;
const output = {};
vm.runInNewContext(ts.transpileModule(cloud.getText(ast) + '\nexports.Cloud = Cloud;', {
  compilerOptions: {module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.React, target: ts.ScriptTarget.ES2022},
}).outputText, {exports: output, React, THREE, ...React, useFrame: callback => {frame = callback;}});
const props = {startX: -2, y: 4, z: -3, speed: .25, scale: 1.2, opacity: .7};
let mesh, group, tree;
const meshes = [];
const createNodeMock = element => {
  if (element.type === 'instancedMesh') {
    mesh = new THREE.InstancedMesh(...element.props.args);
    meshes.push(mesh);
    return mesh;
  }
  if (element.type === 'group') {
    group = new THREE.Group();
    group.position.set(...element.props.position);
    group.scale.setScalar(element.props.scale);
    if (mesh) group.add(mesh);
    return group;
  }
};
(async () => {
  await act(async () => {tree = create(React.createElement(output.Cloud, props), {createNodeMock});});
  assert.equal(mesh.count, 6);
  assert.ok(mesh.boundingSphere.radius > 1);
  const geometry = mesh.geometry, material = mesh.material;
  let geometryDisposals = 0, materialDisposals = 0, meshDisposals = 0;
  geometry.addEventListener('dispose', () => geometryDisposals++);
  material.addEventListener('dispose', () => materialDisposals++);
  mesh.addEventListener('dispose', () => meshDisposals++);
  const camera = new THREE.PerspectiveCamera();
  const matrix = new THREE.Matrix4(), center = new THREE.Vector3();
  const positions = [];
  for (const x of [12, -12]) {
    camera.position.set(x, 8, 10); camera.lookAt(0, 0, 0); camera.updateMatrixWorld(true);
    frame({camera}, .033);
    let previous = -Infinity;
    const centers = [];
    for (let i = 0; i < mesh.count; i++) {
      mesh.getMatrixAt(i, matrix);
      assert.ok(matrix.elements.every(Number.isFinite));
      center.setFromMatrixPosition(matrix); centers.push(center.toArray().map(n => n.toFixed(3)).join(','));
      const depth = center.applyMatrix4(group.matrixWorld).applyMatrix4(camera.matrixWorldInverse).z;
      assert.ok(depth >= previous - 1e-5, 'Transparent lobes must remain back-to-front');
      previous = depth;
    }
    positions.push(centers.sort().join('|'));
  }
  assert.equal(positions[0], positions[1], 'Orbiting the camera must not change lobe positions');
  await act(async () => {tree.update(React.createElement(output.Cloud, {...props, opacity: .3}));});
  assert.equal(mesh.geometry, geometry);
  assert.equal(materialDisposals, 1);
  assert.equal(meshDisposals, 1, 'Replaced instance buffers must be released');
  let finalMeshDisposals = 0, finalMaterialDisposals = 0;
  mesh.addEventListener('dispose', () => finalMeshDisposals++);
  tree.root.findByType('instancedMesh').props.args[1].addEventListener('dispose', () => finalMaterialDisposals++);
  await act(async () => {tree.unmount();});
  assert.equal(geometryDisposals, 1);
  assert.equal(finalMeshDisposals, 1);
  assert.equal(finalMaterialDisposals, 1);
  console.log('PASS: six 3D lobes, orbit sorting, stable transforms, opacity refresh and resource cleanup');
})().catch(error => {console.error(error); process.exitCode = 1;});
