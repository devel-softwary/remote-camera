import assert from 'node:assert/strict';
import { MAX_CAD_SIZE, MAX_LAYER_IMAGE_SIZE, cadValidationError, canCaptureArea, canDownloadProject, canManageAreas, canStartPointSession, isCadFile, isLayerImage, isProjectSelected, layerFileKind, layerValidationError, linkPhotoPointsToAreas, nextPhotoPointName, nextProjectName, normalizeInterventionLayers, photoPointsForLayer, removePhotoPoint, renamePhotoPoint } from '../public/controller-model.js';
import { createPhotoPoint, drawingBounds, isPointerDrag, parseDxf } from '../public/cad-viewer.js';
import { authorizePhotoDelete, authorizePhotoUpload, createAllowedSessionAreas, createSessionBinding, createSessionStorageBinding, fieldSessionPayload, matchesSessionBinding } from '../session-policy.js';
import { canCreateMappedArea, createInterventionArea, createMappedInterventionArea, nextAreaName, normalizeAreaVertices, openAreaForProject, reopenInterventionArea } from '../public/controller-model.js';
import { photoExtension, safeFolderName } from '../storage-policy.js';
import { HELP_STEPS } from '../public/help-content.js';
import { createFieldPoint, createFieldProject, fieldAreas, fieldPhotoItems, fieldProjects, fieldSessionRequest } from '../public/field-session.js';

assert.equal(isCadFile({ name: 'rilievo.DWG' }), true);
assert.equal(isCadFile({ name: 'rilievo.pdf' }), false);
assert.equal(cadValidationError({ name: 'rilievo.pdf', size: 1 }), 'Sono supportati solo file DWG o DXF.');
assert.equal(cadValidationError({ name: 'rilievo.dxf', size: MAX_CAD_SIZE + 1 }), 'Il file CAD supera il limite di 50 MB.');
assert.equal(cadValidationError({ name: 'rilievo.dxf', size: MAX_CAD_SIZE }), '');
assert.equal(isLayerImage({ name: 'planimetria.JPG', type: 'image/jpeg' }), true);
assert.equal(isLayerImage({ name: 'planimetria.svg', type: 'image/svg+xml' }), false);
assert.equal(isLayerImage({ name: 'planimetria.jpg', type: 'text/html' }), false);
assert.equal(layerFileKind({ name: 'planimetria.webp', type: 'image/webp' }), 'image');
assert.equal(layerFileKind({ name: 'planimetria.dwg' }), 'cad');
assert.equal(layerValidationError({ name: 'planimetria.pdf', type: 'application/pdf', size: 1 }), '');
assert.equal(layerFileKind({ name: 'PIANTA.PDF' }), 'pdf');
assert.equal(layerFileKind({ name: 'pianta.pdf', type: 'text/html' }), '');
assert.equal(layerValidationError({ name: 'pianta.pdf', size: 50 * 1024 * 1024 + 1 }), 'Il PDF supera il limite di 50 MB.');
assert.equal(layerValidationError({ name: 'planimetria.png', type: 'image/png', size: MAX_LAYER_IMAGE_SIZE + 1 }), 'L’immagine supera il limite di 20 MB.');
assert.equal(layerValidationError({ name: 'planimetria.png', type: 'image/png', size: MAX_LAYER_IMAGE_SIZE }), '');
assert.deepEqual(normalizeInterventionLayers({ name: 'planimetria.png', size: 12, kind: 'image' }, 'legacy'), [
  { name: 'planimetria.png', size: 12, kind: 'image', id: 'legacy' }
]);
assert.deepEqual(normalizeInterventionLayers([{ id: 'layer-1', name: 'Piano 1' }, { id: 'layer-1', name: 'Duplicato' }, { id: '', name: 'Non valido' }], 'legacy'), [
  { id: 'layer-1', name: 'Piano 1' }
]);
assert.deepEqual(photoPointsForLayer([{ id: 'a', layerId: 'layer-1' }, { id: 'b', layerId: 'layer-2' }], 'layer-1'), [
  { id: 'a', layerId: 'layer-1' }
]);
assert.equal(nextProjectName(['Rilievo 01'], ' rilievo 01 '), '');
assert.equal(nextProjectName(['Rilievo 01'], ' Rilievo 02 '), 'Rilievo 02');
assert.equal(isProjectSelected('Rilievo 02'), true);
assert.equal(isProjectSelected('   '), false);
assert.equal(canManageAreas('Rilievo 02'), true);
assert.equal(canManageAreas(''), false);
assert.equal(canCaptureArea({ name: 'Area nord' }, { project: 'Rilievo 02', area: 'Area sud' }, 'Rilievo 02', 'open'), true);
assert.equal(canCaptureArea({ name: 'Area nord' }, { project: 'Altro progetto' }, 'Rilievo 02', 'open'), false);
assert.equal(canCaptureArea({ name: 'Area nord' }, { project: 'Rilievo 02' }, 'Rilievo 02', 'closed'), false);
assert.equal(canDownloadProject('Rilievo 02'), true);
assert.equal(canDownloadProject(''), false);
assert.equal(canStartPointSession('Rilievo 02', { status: 'open' }), true);
assert.equal(canStartPointSession('Rilievo 02', { status: 'closed' }), false);
assert.equal(canStartPointSession('', { status: 'open' }), false);
assert.equal(canStartPointSession('Rilievo 02', { status: 'open' }, true), false);
const shapes = parseDxf('0\nLINE\n10\n0\n20\n0\n11\n20\n21\n10\n0\nEOF\n');
assert.deepEqual(shapes, [{ type: 'line', x1: 0, y1: 0, x2: 20, y2: 10 }]);
assert.ok(drawingBounds(shapes).width > 20);
assert.equal(isPointerDrag(10, 10, 12, 12), false);
assert.equal(isPointerDrag(10, 10, 14, 10), true);
const photoPoint = createPhotoPoint([], 12, 8);
assert.deepEqual({ label: photoPoint.label, x: photoPoint.x, y: photoPoint.y }, { label: 'Punto foto 1', x: 12, y: 8 });
const namedPhotoPoint = createPhotoPoint([], 12, 8, 'Nodo nord');
assert.equal(namedPhotoPoint.label, 'Nodo nord');
const maradonaPoint = createPhotoPoint([], 12, 8, 'TR01_A_N001', { tower: 'TR01', face: 'A', node: 'N001' });
assert.deepEqual(maradonaPoint.location, { tower: 'TR01', face: 'A', node: 'N001' });
assert.equal(nextPhotoPointName([], ' Nodo nord '), 'Nodo nord');
assert.equal(nextPhotoPointName([{ label: 'Nodo nord' }], 'nodo NORD'), '');
assert.equal(nextPhotoPointName([], '   '), '');
const linkedPoints = [{ id: 'point-1', label: 'Nodo nord' }];
const linkedAreas = [];
assert.equal(linkPhotoPointsToAreas(linkedPoints, linkedAreas), true);
assert.equal(linkedAreas[0].name, 'Nodo nord');
assert.equal(linkedPoints[0].areaId, linkedAreas[0].id);
assert.equal(linkPhotoPointsToAreas(linkedPoints, linkedAreas), false);
assert.equal(renamePhotoPoint(linkedPoints, linkedAreas, 'point-1', ' Nodo sud '), true);
assert.equal(linkedPoints[0].label, 'Nodo sud');
assert.equal(linkedAreas[0].name, 'Nodo sud');
assert.equal(renamePhotoPoint(linkedPoints, linkedAreas, 'point-1', '   '), false);
const removedPoint = removePhotoPoint(linkedPoints, linkedAreas, 'point-1');
assert.equal(removedPoint.point.label, 'Nodo sud');
assert.equal(removedPoint.area.name, 'Nodo sud');
assert.deepEqual(linkedPoints, []);
assert.deepEqual(linkedAreas, []);
const structuredPoints = [{ id: 'point-2', label: 'TR01_A_N001', location: { tower: 'TR01', face: 'A', node: 'N001' } }];
const structuredAreas = [];
assert.equal(linkPhotoPointsToAreas(structuredPoints, structuredAreas), true);
assert.deepEqual(structuredAreas[0].location, structuredPoints[0].location);
const binding = createSessionBinding('Progetto', 'Pilastro sud');
assert.deepEqual(binding, { project: 'Progetto', area: 'Pilastro sud' });
assert.equal(matchesSessionBinding(binding, 'Progetto', 'Pilastro sud'), true);
assert.equal(matchesSessionBinding(binding, 'Progetto', 'Pilastro nord'), false);
assert.equal(createSessionBinding('Progetto', ''), null);
assert.deepEqual(createSessionStorageBinding({ type: 'generic' }), { workProfile: { type: 'generic' }, location: null });
assert.deepEqual(createSessionStorageBinding({ type: 'maradona' }, { tower: 28, face: 'd', node: 100 }), { workProfile: { type: 'maradona', workName: 'DAM' }, location: { tower: 'TR28', face: 'D', node: 'N100' } });
assert.equal(createSessionStorageBinding({ type: 'maradona' }, { tower: 29, face: 'A', node: 1 }), null);
assert.deepEqual(createAllowedSessionAreas('DAM', [
  { name: 'Nodo 1', location: { tower: 1, face: 'a', node: 1 } },
  { name: 'nodo 1', location: { tower: 2, face: 'B', node: 2 } },
  { name: '../vietato', location: { tower: 2, face: 'B', node: 2 } }
], { type: 'maradona' }), [{ name: 'Nodo 1', location: { tower: 'TR01', face: 'A', node: 'N001' } }]);
const uploadSession = { project: 'DAM', area: 'Nodo 1', activeArea: 'Nodo 1', location: null, controllerToken: 'central', cameraToken: 'camera', localMode: true, expiresAt: 2000, allowedAreas: [{ name: 'Nodo 1', location: null }, { name: 'Nodo 2', location: null }] };
const equalTokens = (actual, supplied) => actual === supplied;
assert.equal(authorizePhotoUpload(uploadSession, { project: 'DAM', area: 'Nodo 1', controllerToken: 'central' }, equalTokens, 1999).role, 'controller');
assert.equal(authorizePhotoUpload(uploadSession, { project: 'DAM', area: 'Nodo 2', controllerToken: 'central' }, equalTokens, 1999).area.name, 'Nodo 2');
assert.equal(authorizePhotoDelete(uploadSession, { project: 'DAM', area: 'Nodo 2', controllerToken: 'central' }, equalTokens, 1999).name, 'Nodo 2');
assert.equal(authorizePhotoDelete(uploadSession, { project: 'DAM', area: 'Nodo 2', controllerToken: 'wrong' }, equalTokens, 1999), null);
assert.equal(authorizePhotoDelete(uploadSession, { project: 'Altro', area: 'Nodo 2', controllerToken: 'central' }, equalTokens, 1999), null);
assert.equal(authorizePhotoDelete(uploadSession, { project: 'DAM', area: 'Nodo 2', controllerToken: 'central' }, equalTokens, 2000), null);
assert.equal(authorizePhotoUpload(uploadSession, { project: 'DAM', area: 'Nodo 2', cameraToken: 'camera' }, equalTokens, 1999).role, 'camera');
assert.equal(authorizePhotoUpload(uploadSession, { project: 'DAM', area: 'Nodo 3', cameraToken: 'camera' }, equalTokens, 1999), null);
assert.equal(authorizePhotoUpload(uploadSession, { project: 'DAM', area: 'Nodo 1', cameraToken: 'camera' }, equalTokens, 2000), null);
assert.deepEqual(fieldSessionPayload(uploadSession, 'camera', equalTokens, 1999), {
  project: 'DAM', activeArea: 'Nodo 1', areas: [{ name: 'Nodo 1' }, { name: 'Nodo 2' }], expiresAt: new Date(2000).toISOString()
});
assert.equal(fieldSessionPayload(uploadSession, 'wrong', equalTokens, 1999), null);
assert.equal(fieldSessionPayload(uploadSession, 'camera', equalTokens, 2000), null);
const fieldWorkspace = {
  projects: ['DAM', 'Vuoto'],
  projectProfilesByProject: { DAM: { type: 'maradona', workName: 'DAM' } },
  areasByProject: {
    DAM: [{ name: 'TR01_A_N001', status: 'open', location: { tower: 'TR01', face: 'A', node: 'N001' } }, { name: 'Chiuso', status: 'closed' }],
    Vuoto: []
  }
};
assert.deepEqual(fieldProjects(fieldWorkspace), ['DAM']);
assert.deepEqual(fieldAreas(fieldWorkspace, 'DAM').map(area => area.name), ['TR01_A_N001']);
assert.deepEqual(fieldSessionRequest(fieldWorkspace, 'DAM', 'TR01_A_N001'), {
  project: 'DAM', area: 'TR01_A_N001', workProfile: { type: 'maradona', workName: 'DAM' },
  location: { tower: 'TR01', face: 'A', node: 'N001' },
  areas: [{ name: 'TR01_A_N001', location: { tower: 'TR01', face: 'A', node: 'N001' } }], localMode: true
});
assert.equal(fieldSessionRequest(fieldWorkspace, 'DAM', 'Chiuso'), null);
fieldWorkspace.areasByProject.DAM[0].photos = [{ id: 'server-1', url: '/uploads/DAM/photo.jpg', publicUrl: 'https://camera.example.com/uploads/DAM/photo.jpg', createdAt: '2026-10-28T10:00:00Z', size: 20 }, { url: 'https://invalid.test/photo.jpg' }];
const queuedBlob = new Blob(['photo'], { type: 'image/jpeg' });
const fieldPhotos = fieldPhotoItems(fieldWorkspace, 'DAM', 'TR01_A_N001', [{ id: 'queue-1', project: 'DAM', area: 'TR01_A_N001', blob: queuedBlob, createdAt: '2026-10-29T10:00:00Z' }]);
assert.deepEqual(fieldPhotos.map(photo => [photo.id, photo.source]), [['queue-1', 'device'], ['server-1', 'server']]);
assert.equal(fieldPhotos[0].blob, queuedBlob);
assert.equal(fieldPhotos[1].publicUrl, 'https://camera.example.com/uploads/DAM/photo.jpg');
const newGenericProject = createFieldProject({ projects: [], areasByProject: {}, projectProfilesByProject: {} }, { name: 'Via Cleopatra', type: 'generic', pointName: 'Pilastro nord' }, () => 'area-1');
assert.equal(newGenericProject.project, 'Via Cleopatra');
assert.deepEqual(newGenericProject.workspace.areasByProject['Via Cleopatra'][0], { id: 'area-1', name: 'Pilastro nord', status: 'open', photos: [] });
const newMaradonaProject = createFieldProject({ projects: [], areasByProject: {}, projectProfilesByProject: {} }, { name: 'Rilievo DAM', type: 'maradona', location: { tower: 2, face: 'b', node: 3 } }, () => 'area-2');
assert.equal(newMaradonaProject.area, 'TR02_B_N003');
assert.deepEqual(newMaradonaProject.workspace.projectProfilesByProject['Rilievo DAM'], { type: 'maradona', workName: 'DAM' });
assert.equal(createFieldProject(newGenericProject.workspace, { name: 'via cleopatra', pointName: 'Altro' }), null);
assert.equal(createFieldProject({ projects: [], areasByProject: {} }, { name: 'Invalido', type: 'maradona', location: { tower: 29, face: 'A', node: 1 } }), null);
const newGenericPoint = createFieldPoint(newGenericProject.workspace, 'Via Cleopatra', { pointName: 'Pilastro sud' }, () => 'area-3');
assert.deepEqual(newGenericPoint.workspace.areasByProject['Via Cleopatra'][1], { id: 'area-3', name: 'Pilastro sud', status: 'open', photos: [] });
assert.equal(createFieldPoint(newGenericPoint.workspace, 'Via Cleopatra', { pointName: 'pilastro SUD' }), null);
assert.equal(createFieldPoint(newGenericPoint.workspace, 'Via Cleopatra', { pointName: '../vietato' }), null);
assert.equal(createFieldPoint(newGenericPoint.workspace, 'Progetto assente', { pointName: 'Punto' }), null);
const newMaradonaPoint = createFieldPoint(newMaradonaProject.workspace, 'Rilievo DAM', { location: { tower: 28, face: 'd', node: 100 } }, () => 'area-4');
assert.deepEqual(newMaradonaPoint.workspace.areasByProject['Rilievo DAM'][1], { id: 'area-4', name: 'TR28_D_N100', status: 'open', photos: [], location: { tower: 'TR28', face: 'D', node: 'N100' } });
assert.equal(createFieldPoint(newMaradonaPoint.workspace, 'Rilievo DAM', { location: { tower: 29, face: 'A', node: 1 } }), null);
assert.equal(nextAreaName([{ name: 'Pilastro nord' }], ' pilastro NORD '), '');
assert.equal(nextAreaName([], ' Pilastro sud '), 'Pilastro sud');
const area = createInterventionArea([], 'Pilastro sud');
assert.equal(area.status, 'open');
area.status = 'closed';
assert.equal(reopenInterventionArea(area), true);
assert.equal(area.status, 'open');
assert.equal(reopenInterventionArea(area), false);
assert.equal(openAreaForProject({ Progetto: [area] }, 'Progetto'), area);
assert.deepEqual(normalizeAreaVertices([{ x: 1, y: 2 }, { x: '1', y: 2 }, null]), [{ x: 1, y: 2 }]);
assert.equal(canCreateMappedArea([{ x: 0, y: 0 }, { x: 1, y: 0 }]), false);
assert.equal(canCreateMappedArea([{ x: 0, y: 0 }, { x: 1, y: 0 }, { x: 1, y: 1 }]), true);
const mappedArea = createMappedInterventionArea([], 'Traliccio', [{ x: 0, y: 0 }, { x: 2, y: 0 }, { x: 1, y: 2 }]);
assert.equal(mappedArea.vertices.length, 3);
assert.equal(safeFolderName('Area 01'), 'Area 01');
assert.equal(safeFolderName('../segreto'), '');
assert.equal(photoExtension('image/png'), 'png');
assert.equal(HELP_STEPS.length, 5);
const layerHelp = HELP_STEPS[1].details.join(' ');
for (const label of ['Aggiungi layer', 'Layer attivo', 'Elimina layer']) {
  assert.ok(layerHelp.includes(label));
}
assert.match(layerHelp, /propri punti foto/);
assert.match(layerHelp, /PDF .*prima pagina/);
assert.deepEqual(HELP_STEPS[3].details, [
  'Seleziona prima il punto foto.',
  'Il QR è vincolato al progetto; puoi cambiare punto foto senza scollegare la camera.',
  'Il cellulare potrà riagganciarsi fino alla scadenza.'
]);

const { pdfViewport } = await import('../public/pdf-layer.js');
const page = (width, height) => ({ getViewport: ({ scale }) => ({ width: width * scale, height: height * scale }) });
assert.deepEqual(pdfViewport(page(8000, 4000)), { width: 4096, height: 2048 });
assert.ok(pdfViewport(page(600, 600)).width <= Math.ceil(Math.sqrt(12000000)));
assert.throws(() => pdfViewport(page(0, 600)), /Dimensioni PDF/);
