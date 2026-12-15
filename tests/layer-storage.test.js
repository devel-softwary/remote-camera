import assert from 'node:assert/strict';
import { addLayerToProjectRecord, createLayerRecord, legacyLayerId, removeLayerFromProjectRecord } from '../public/layer-storage.js';

const file = { name: 'planimetria.png', type: 'image/png', size: 128 };
const record = createLayerRecord('Progetto nord', file, 'layer-1');

assert.equal(record.id, 'layer-1');
assert.equal(record.project, 'Progetto nord');
assert.equal(record.name, file.name);
assert.equal(record.type, file.type);
assert.equal(record.size, file.size);
assert.equal(record.blob, file);
assert.equal(Number.isFinite(record.updatedAt), true);
assert.equal(legacyLayerId('Progetto nord'), 'legacy-Progetto nord');
const secondLayer = createLayerRecord('Progetto nord', { ...file, name: 'piano-2.png' }, 'layer-2');
const legacyRecord = { project: 'Progetto nord', name: file.name, type: file.type, size: file.size, blob: file };
const projectRecord = addLayerToProjectRecord(legacyRecord, 'Progetto nord', secondLayer);
assert.deepEqual(projectRecord.layers.map(layer => layer.id), ['legacy-Progetto nord', 'layer-2']);
const oneLayerRemaining = removeLayerFromProjectRecord(projectRecord, 'Progetto nord', 'legacy-Progetto nord');
assert.deepEqual(oneLayerRemaining.layers.map(layer => layer.id), ['layer-2']);
assert.equal(removeLayerFromProjectRecord(oneLayerRemaining, 'Progetto nord', 'layer-2'), null);

console.log('Layer storage record regression passed');
