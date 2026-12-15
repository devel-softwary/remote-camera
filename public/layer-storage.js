const DATABASE_NAME = 'remote-camera-layers';
const STORE_NAME = 'layers';
let databasePromise;

function requestResult(request) {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error || new Error('Operazione IndexedDB non riuscita.'));
  });
}

function transactionDone(transaction) {
  return new Promise((resolve, reject) => {
    transaction.oncomplete = () => resolve();
    transaction.onerror = () => reject(transaction.error || new Error('Salvataggio layer non riuscito.'));
    transaction.onabort = () => reject(transaction.error || new Error('Salvataggio layer annullato.'));
  });
}

function openDatabase() {
  if (!databasePromise) {
    databasePromise = new Promise((resolve, reject) => {
      const request = indexedDB.open(DATABASE_NAME, 1);
      request.onupgradeneeded = () => request.result.createObjectStore(STORE_NAME, { keyPath: 'project' });
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error || new Error('Archivio layer non disponibile.'));
    });
  }
  return databasePromise;
}

export function createLayerRecord(project, file, id = crypto.randomUUID()) {
  return { id, project, name: file.name, type: file.type, size: file.size, blob: file, updatedAt: Date.now() };
}

export function legacyLayerId(project) {
  return `legacy-${project}`;
}

function projectLayerRecord(record, project) {
  if (!record) return { project, layers: [] };
  if (Array.isArray(record.layers)) return record;
  if (!record.blob) return { project, layers: [] };
  return {
    project,
    layers: [{
      id: legacyLayerId(project),
      project,
      name: record.name,
      type: record.type,
      size: record.size,
      blob: record.blob,
      updatedAt: record.updatedAt
    }]
  };
}

export function addLayerToProjectRecord(record, project, layer) {
  const collection = projectLayerRecord(record, project);
  return { ...collection, layers: [...collection.layers, layer] };
}

export function removeLayerFromProjectRecord(record, project, id) {
  const collection = projectLayerRecord(record, project);
  const layers = id ? collection.layers.filter(layer => layer.id !== id) : [];
  return layers.length ? { ...collection, layers } : null;
}

export async function saveLayerFile(project, file, id) {
  const database = await openDatabase();
  const transaction = database.transaction(STORE_NAME, 'readwrite');
  const store = transaction.objectStore(STORE_NAME);
  const request = store.get(project);
  request.onsuccess = () => {
    store.put(addLayerToProjectRecord(request.result, project, createLayerRecord(project, file, id)));
  };
  await transactionDone(transaction);
}

export async function loadLayerFiles(project) {
  const database = await openDatabase();
  const transaction = database.transaction(STORE_NAME, 'readonly');
  const record = await requestResult(transaction.objectStore(STORE_NAME).get(project));
  return projectLayerRecord(record, project).layers;
}

export async function loadLayerFile(project, id) {
  const layers = await loadLayerFiles(project);
  return layers.find(layer => layer.id === id);
}

export async function deleteLayerFile(project, id) {
  const database = await openDatabase();
  const transaction = database.transaction(STORE_NAME, 'readwrite');
  const store = transaction.objectStore(STORE_NAME);
  const request = store.get(project);
  request.onsuccess = () => {
    const record = removeLayerFromProjectRecord(request.result, project, id);
    if (record) store.put(record);
    else store.delete(project);
  };
  await transactionDone(transaction);
}

export async function moveLayerFile(currentProject, nextProject) {
  const database = await openDatabase();
  const transaction = database.transaction(STORE_NAME, 'readwrite');
  const store = transaction.objectStore(STORE_NAME);
  const request = store.get(currentProject);
  request.onsuccess = () => {
    const record = projectLayerRecord(request.result, currentProject);
    if (!record.layers.length) return;
    store.put({
      project: nextProject,
      layers: record.layers.map(layer => ({ ...layer, project: nextProject }))
    });
    store.delete(currentProject);
  };
  await transactionDone(transaction);
}

export async function importLayerFiles(project, layers, files) {
  const database = await openDatabase();
  const transaction = database.transaction(STORE_NAME, 'readwrite');
  transaction.objectStore(STORE_NAME).add({
    project, layers: layers.map((layer, index) => createLayerRecord(project, files[index], layer.id))
  });
  await transactionDone(transaction);
}
