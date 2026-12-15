import { layerFileKind, layerValidationError } from './controller-model.js';
import { normalizeMaradonaLocation, normalizeWorkProfile } from './work-profile.js';

const maxHeader = 8 * 1024 * 1024;

function check(valid) {
  if (!valid) throw new Error('File progetto non valido o incompleto.');
}

export function importName(name, projects) {
  check(typeof name === 'string' && name.trim());
  name = name.trim().replace(/[\\/:*?"<>|\x00-\x1f]/g, '_');
  if (name === '.' || name === '..') name = 'Progetto';
  const used = new Set(projects.map(item => item.toLocaleLowerCase()));
  for (let i = 1; ; i++) {
    const suffix = i === 1 ? '' : ' (' + i + ')';
    const candidate = name.trim().slice(0, 80 - suffix.length).trimEnd() + suffix;
    if (!(candidate in Object.prototype) && !used.has(candidate.toLocaleLowerCase())) return candidate;
  }
}

// Four-byte big-endian JSON length, UTF-8 manifest, then unmodified layer files.
export function exportProject({ name, profile, layers, active, points, areas }, records) {
  const files = new Map(records.map(record => [record.id, record.blob]));
  const blobs = layers.map(layer => {
    const blob = files.get(layer.id);
    if (!blob || blob.size !== layer.size) throw new Error('File layer mancante: ' + layer.name);
    return blob;
  });
  const byId = new Map(areas.map(area => [area.id, area]));
  const index = id => layers.findIndex(layer => layer.id === id);
  const manifest = {
    format: 'remote-camera-1', name, profile: normalizeWorkProfile(profile), active: index(active),
    layers: layers.map(({ name, size }) => ({ name, size })),
    points: points.map(({ label, x, y, layerId, areaId, location }) => {
      const area = byId.get(areaId);
      return { label, x, y, layer: index(layerId), status: area?.status || 'open', location: location || area?.location };
    })
  };
  const header = new TextEncoder().encode(JSON.stringify(manifest));
  check(header.length <= maxHeader);
  const prefix = new DataView(new ArrayBuffer(4));
  prefix.setUint32(0, header.length);
  return new Blob([prefix, header, ...blobs], { type: 'application/octet-stream' });
}

export async function readProject(file) {
  check(file.size >= 4);
  const length = new DataView(await file.slice(0, 4).arrayBuffer()).getUint32(0);
  let offset = 4 + length;
  check(length <= maxHeader && offset <= file.size);
  let data;
  try { data = JSON.parse(await file.slice(4, offset).text()); }
  catch { check(false); }
  check(data?.format === 'remote-camera-1' && Array.isArray(data.layers) && Array.isArray(data.points));
  check(['generic', 'maradona'].includes(data.profile?.type));
  const name = importName(data.name, []);
  const files = [];
  const layers = data.layers.map(item => {
    check(typeof item?.name === 'string' && !/[\\/\x00-\x1f]/.test(item.name));
    check(Number.isSafeInteger(item.size) && item.size >= 0 && !layerValidationError({ name: item.name, size: item.size }));
    const end = offset + item.size;
    check(end <= file.size);
    const extension = item.name.split('.').pop().toLowerCase();
    const kind = layerFileKind({ name: item.name });
    const type = kind === 'pdf' ? 'application/pdf' : kind === 'image' ? 'image/' + (extension === 'jpg' ? 'jpeg' : extension) : '';
    files.push(new File([file.slice(offset, end)], item.name, { type }));
    offset = end;
    return { id: crypto.randomUUID(), name: item.name, size: item.size, kind };
  });
  check(offset === file.size && Number.isInteger(data.active) && (layers.length ? layers[data.active] : data.active === -1));
  const areas = [];
  const points = data.points.map(point => {
    check(typeof point?.label === 'string' && point.label.trim() && Number.isFinite(point.x) && Number.isFinite(point.y));
    check(Number.isInteger(point.layer) && (point.layer === -1 || layers[point.layer]));
    check(['open', 'closed'].includes(point.status));
    const location = normalizeMaradonaLocation(point.location);
    check(!point.location || location);
    const details = location ? { location } : {};
    const areaId = crypto.randomUUID();
    areas.push({ id: areaId, name: point.label, status: point.status, photos: [], ...details });
    // Points left by deleted layers must not move onto an unrelated drawing.
    const layerId = layers[point.layer]?.id || (layers.length ? crypto.randomUUID() : '');
    return { id: crypto.randomUUID(), label: point.label, x: point.x, y: point.y, areaId, layerId, ...details };
  });
  return { name, profile: normalizeWorkProfile(data.profile), layers, files, active: layers[data.active]?.id || '', points, areas };
}
