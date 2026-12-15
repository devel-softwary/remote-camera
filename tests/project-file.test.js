import assert from 'node:assert/strict';
import { exportProject, importName, readProject } from '../public/project-file.js';

const project = {
  name: 'Stadio', profile: { type: 'maradona' }, active: 'b',
  layers: [{ id: 'a', name: 'base.png', size: 2 }, { id: 'b', name: 'pianta.dxf', size: 3 }],
  points: [{ label: 'N1', x: -12.5, y: 30, layerId: 'b', areaId: 'one' }],
  areas: [{ id: 'one', status: 'closed', location: { tower: 'TR01', face: 'A', node: 'N001' }, photos: [{ url: 'secret' }] }]
};
const records = [{ id: 'b', blob: new Blob(['DXF']) }, { id: 'a', blob: new Blob(['AB']) }];
const file = exportProject(project, records);
const result = await readProject(file);
assert.equal(result.name, project.name);
assert.equal(result.profile.type, 'maradona');
assert.equal(result.active, result.layers[1].id);
assert.notEqual(result.active, 'b');
assert.deepEqual(await Promise.all(result.files.map(file => file.text())), ['AB', 'DXF']);
assert.deepEqual(result.layers.map(layer => layer.kind), ['image', 'cad']);
const [point] = result.points;
assert.equal(point.layerId, result.active);
assert.equal(point.areaId, result.areas[0].id);
assert.deepEqual([point.label, point.x, point.y], ['N1', -12.5, 30]);
assert.deepEqual(point.location, project.areas[0].location);
assert.equal(result.areas[0].status, 'closed');
assert.deepEqual(result.areas[0].photos, []);
assert.ok(!(await file.text()).includes('secret'));
assert.equal(importName('Stadio', ['stadio', 'Stadio (2)']), 'Stadio (3)');
assert.notEqual(importName('__proto__', []), '__proto__');
assert.throws(() => exportProject(project, []), /mancante/);
await assert.rejects(readProject(file.slice(0, -1)));
await assert.rejects(readProject(new Blob(['invalid'])));
await assert.rejects(readProject(exportProject({ ...project, points: [{ ...point, x: Infinity }] }, records)));
await assert.rejects(readProject(exportProject({ ...project, layers: [{ id: 'a', name: 'bad.svg', size: 2 }] }, records)));
const empty = await readProject(exportProject({ name: 'Empty', layers: [], points: [], areas: [] }, []));
assert.deepEqual(empty.layers, []);
console.log('Project file tests passed');

const pdf = new Blob(['%PDF-1.7']);
const pdfProject = await readProject(exportProject({
  ...project, layers: [{ id: 'b', name: 'pianta.pdf', size: pdf.size }]
}, [{ id: 'b', blob: pdf }]));
assert.equal(pdfProject.layers[0].kind, 'pdf');
assert.equal(pdfProject.files[0].type, 'application/pdf');
assert.equal(await pdfProject.files[0].text(), await pdf.text());
assert.equal(pdfProject.points[0].layerId, pdfProject.active);
