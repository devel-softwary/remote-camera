import { renderPdfLayer } from './pdf-layer.js';
import { loadConfig, wsUrl, setStatus, formatBytes } from './common.js';
import { addRemoteIceCandidate, flushRemoteIceCandidates, webRtcFailureMessage } from './webrtc-ice.js';
import { canCaptureArea, canDownloadProject, canStartPointSession, isProjectSelected, layerFileKind, layerValidationError, linkPhotoPointsToAreas, nextPhotoPointName, nextProjectName, normalizeInterventionLayers, photoPointsForLayer, removePhotoPoint, renamePhotoPoint, reopenInterventionArea } from './controller-model.js';
import { createPhotoPoint, drawingBounds, isPointerDrag, parseDxf } from './cad-viewer.js';
import { HELP_STEPS } from './help-content.js';
import { cameraSessionLink, localCameraLink } from './session-links.js';
import { createThumbnail, deleteThumbnail, loadThumbnail, saveThumbnail, thumbnailStorageKey } from './photo-thumbnails.js';
import { createPhotoLazyLoader } from './photo-lazy-loader.js';
import { clampPhotoZoom, photoZoomRange } from './photo-viewer.js';
import { CAPTURE_TIMEOUT_MS, canStartCapture, isCompletePhoto, isCurrentCapture } from './capture-lifecycle.js';
import { exportProject, importName, readProject } from './project-file.js';
import { importLayerFiles, loadLayerFiles, deleteLayerFile, legacyLayerId, loadLayerFile, moveLayerFile, saveLayerFile } from './layer-storage.js';
import { capturePreviewDataUrl, freezeVideoPreview } from './capture-preview.js';
import { GENERIC_WORK_PROFILE, MARADONA_WORK_PROFILE, maradonaPointName, normalizeMaradonaLocation, normalizeWorkProfile } from './work-profile.js';
import { cameraDiagnostics, normalizedVideoPoint } from './camera-capabilities.js';
import { createAsyncTaskQueue } from './async-task-queue.js';
import { safePhotoPreviewUrl } from './photo-upload-queue.js';
import { photoDisplayName, queuedGalleryPhotos } from './photo-gallery-model.js';

const roomCode = document.querySelector('#roomCode');
const cameraUrlEl = document.querySelector('#cameraUrl');
const qr = document.querySelector('#qr');
const newSessionBtn = document.querySelector('#newSession');
const copyLinkBtn = document.querySelector('#copyLink');
const video = document.querySelector('#remoteVideo');
const capturePreview = document.querySelector('#capturePreview');
const capturePreviewCanvas = document.querySelector('#capturePreviewCanvas');
const closeCapturePreviewBtn = document.querySelector('#closeCapturePreview');
const statusEl = document.querySelector('#status');
const connectionInfo = document.querySelector('#connectionInfo');
const captureBtn = document.querySelector('#capture');
const captureState = document.querySelector('#captureState');
const gallery = document.querySelector('#gallery');
const cameraSelect = document.querySelector('#cameraSelect');
const zoomGroup = document.querySelector('#zoomGroup');
const zoom = document.querySelector('#zoom');
const zoomValue = document.querySelector('#zoomValue');
const torchBtn = document.querySelector('#torch');
const focusBtn = document.querySelector('#focus');
const focusDistance = document.querySelector('#focusDistance');
const focusDistanceGroup = document.querySelector('#focusDistanceGroup');
const focusDistanceValue = document.querySelector('#focusDistanceValue');
const flashMode = document.querySelector('#flashMode');
const capabilitiesEl = document.querySelector('#capabilities');
const expiryEl = document.querySelector('#expiry');
const projectSelect = document.querySelector('#projectSelect');
const projectProfile = document.querySelector('#projectProfile');
const interventionLayerSelect = document.querySelector('#interventionLayerSelect');
const exportProjectBtn = document.querySelector('#exportProject');
const importProjectBtn = document.querySelector('#importProject');
const projectFile = document.querySelector('#projectFile');
const newProjectBtn = document.querySelector('#newProject');
const syncWorkspaceBtn = document.querySelector('#syncWorkspace');
const renameProjectBtn = document.querySelector('#renameProject');
const downloadProjectBtn = document.querySelector('#downloadProject');
const deleteProjectBtn = document.querySelector('#deleteProject');
const cadFile = document.querySelector('#cadFile');
const uploadCadBtn = document.querySelector('#uploadCad');
const deleteCadBtn = document.querySelector('#deleteCad');
const cadFileName = document.querySelector('#cadFileName');
const dwgState = document.querySelector('#dwgState');
const tokenModeInfo = document.querySelector('#tokenModeInfo');
const cadCanvas = document.querySelector('#cadCanvas');
const addPhotoPointBtn = document.querySelector('#addPhotoPoint');
const zoomInCadBtn = document.querySelector('#zoomInCad');
const zoomOutCadBtn = document.querySelector('#zoomOutCad');
const resetCadViewBtn = document.querySelector('#resetCadView');
const photoPointState = document.querySelector('#photoPointState');
const photoPointNameForm = document.querySelector('#photoPointNameForm');
const genericPointNameField = document.querySelector('#genericPointNameField');
const photoPointName = document.querySelector('#photoPointName');
const maradonaPointFields = document.querySelector('#maradonaPointFields');
const maradonaTower = document.querySelector('#maradonaTower');
const maradonaFace = document.querySelector('#maradonaFace');
const maradonaNode = document.querySelector('#maradonaNode');
const cancelPhotoPointBtn = document.querySelector('#cancelPhotoPoint');
const areaSelect = document.querySelector('#areaSelect');
const photoPointList = document.querySelector('#photoPointList');
const startPointSessionBtn = document.querySelector('#startPointSession');
const startLocalSessionBtn = document.querySelector('#startLocalSession');
const closeAreaBtn = document.querySelector('#closeArea');
const reopenAreaBtn = document.querySelector('#reopenArea');
const areaState = document.querySelector('#areaState');
const areaSection = document.querySelector('#areaSection');
const sessionSection = document.querySelector('#sessionSection');
const cameraQrSection = document.querySelector('#cameraQrSection');
const helpButton = document.querySelector('#helpButton');
const helpDialog = document.querySelector('#helpDialog');
const closeHelpBtn = document.querySelector('#closeHelp');
const helpSteps = document.querySelector('#helpSteps');
const photoViewerDialog = document.querySelector('#photoViewerDialog');
const closePhotoViewerBtn = document.querySelector('#closePhotoViewer');
const photoViewerViewport = document.querySelector('#photoViewerViewport');
const photoViewerImage = document.querySelector('#photoViewerImage');
const photoZoom = document.querySelector('#photoZoom');
const photoZoomValue = document.querySelector('#photoZoomValue');
const zoomOutPhotoBtn = document.querySelector('#zoomOutPhoto');
const zoomInPhotoBtn = document.querySelector('#zoomInPhoto');
const actualSizePhotoBtn = document.querySelector('#actualSizePhoto');

let config, session, ws, pc, dc;
let pendingIceCandidates = [];
let pendingPhoto = null;
let captureRequestId = null;
let captureTimeout = null;
let torchOn = false;
let cameraInfo = null;
let projects = [];
let projectProfilesByProject = {};
let cadByProject = {};
let activeLayerByProject = {};
let photoPointsByProject = {};
let areasByProject = {};
let cadShapes = [];
let cadBounds = null;
let cadView = null;
let layerImageUrl = '';
const cadDrawingByLayer = {};
const loadingLayerIds = new Set();
let addingPhotoPoint = false;
let pendingPhotoPoint = null;
let selectedPhotoPointId = null;
let cadPan = null;
let suppressNextCadClick = false;
let sessionStarting = false;
let currentPhotoZoomRange = { min: 1, max: 1 };
const photoLazyLoader = createPhotoLazyLoader({ loadThumbnail });
const queuedCaptures = new Map();
const uploadingAreaCounts = new Map();
const uploadingProjectCounts = new Map();
let uploadQueueState = { pending: 0, running: 0, total: 0 };
let lastUploadMessage = '';
const photoServerQueue = createAsyncTaskQueue(uploadPhotoToServer, { onChange: state => {
  uploadQueueState = state;
  renderUploadState();
} });

function renderHelp() {
  for (const step of HELP_STEPS) {
    const item = document.createElement('li');
    item.textContent = step.title;
    if (step.details) {
      const details = document.createElement('ul');
      step.details.forEach(detail => {
        const detailItem = document.createElement('li');
        detailItem.textContent = detail;
        details.append(detailItem);
      });
      item.append(details);
    }
    helpSteps.append(item);
  }
}

function loadWorkspace() {
  try {
    projects = JSON.parse(localStorage.getItem('remote-camera-projects') || '[]');
    projectProfilesByProject = JSON.parse(localStorage.getItem('remote-camera-project-profiles') || '{}');
    cadByProject = JSON.parse(localStorage.getItem('remote-camera-cad') || '{}');
    activeLayerByProject = JSON.parse(localStorage.getItem('remote-camera-active-layers') || '{}');
    photoPointsByProject = JSON.parse(localStorage.getItem('remote-camera-photo-points') || '{}');
    areasByProject = JSON.parse(localStorage.getItem('remote-camera-areas') || '{}');
    if (!Array.isArray(projects) || typeof projectProfilesByProject !== 'object' || !projectProfilesByProject || typeof cadByProject !== 'object' || !cadByProject || typeof activeLayerByProject !== 'object' || !activeLayerByProject || typeof photoPointsByProject !== 'object' || !photoPointsByProject || typeof areasByProject !== 'object' || !areasByProject) throw new Error('Invalid workspace');
  } catch { projects = []; projectProfilesByProject = {}; cadByProject = {}; activeLayerByProject = {}; photoPointsByProject = {}; areasByProject = {}; }
  for (const project of projects) projectProfilesByProject[project] = normalizeWorkProfile(projectProfilesByProject[project]);
  let migrated = false;
  for (const project of projects) {
    const storedLayers = cadByProject[project];
    cadByProject[project] = normalizeInterventionLayers(storedLayers, legacyLayerId(project));
    if (!Array.isArray(storedLayers)) migrated = true;
    if (!cadByProject[project].some(layer => layer.id === activeLayerByProject[project])) {
      activeLayerByProject[project] = cadByProject[project][0]?.id || '';
      migrated = true;
    }
    const points = photoPointsByProject[project] || [];
    if (cadByProject[project][0]) {
      for (const point of points) {
        if (!point.layerId) { point.layerId = cadByProject[project][0].id; migrated = true; }
      }
    }
    migrated = linkPhotoPointsToAreas(points, areasByProject[project] ||= []) || migrated;
  }
  if (migrated) saveWorkspace();
  renderProjects();
}

function saveWorkspace() {
  localStorage.setItem('remote-camera-projects', JSON.stringify(projects));
  localStorage.setItem('remote-camera-project-profiles', JSON.stringify(projectProfilesByProject));
  localStorage.setItem('remote-camera-cad', JSON.stringify(cadByProject));
  localStorage.setItem('remote-camera-active-layers', JSON.stringify(activeLayerByProject));
  localStorage.setItem('remote-camera-photo-points', JSON.stringify(photoPointsByProject));
  localStorage.setItem('remote-camera-areas', JSON.stringify(areasByProject));
}

function workspacePayload() { return { projects, areasByProject, projectProfilesByProject }; }

async function syncWorkspace() {
  const selectedProject = projectSelect.value;
  syncWorkspaceBtn.disabled = true;
  const label = syncWorkspaceBtn.textContent;
  syncWorkspaceBtn.textContent = 'Sincronizzazione…';
  try {
    const response = await fetch('/api/workspace/sync', {
      method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(workspacePayload())
    });
    if (!response.ok) throw new Error((await response.json().catch(() => ({}))).message || 'Sincronizzazione non riuscita.');
    const workspace = await response.json();
    projects = workspace.projects;
    areasByProject = workspace.areasByProject;
    projectProfilesByProject = workspace.projectProfilesByProject;
    saveWorkspace();
    renderProjects();
    projectSelect.value = projects.includes(selectedProject) ? selectedProject : '';
    updateProjectUi();
    syncWorkspaceBtn.textContent = 'Sincronizzato';
    setTimeout(() => { syncWorkspaceBtn.textContent = label; }, 1500);
    return true;
  } catch (error) {
    window.alert(error.message);
    syncWorkspaceBtn.textContent = label;
    return false;
  } finally { syncWorkspaceBtn.disabled = false; }
}

function renderProjects() {
  const selected = projectSelect.value;
  projectSelect.replaceChildren(new Option('Seleziona progetto…', ''));
  projects.forEach(name => projectSelect.add(new Option(name, name)));
  projectSelect.value = projects.includes(selected) ? selected : '';
  updateProjectUi();
}

function createPointActionButton(label, className, pathData) {
  const button = document.createElement('button'); button.type = 'button'; button.className = `secondary icon-button point-action ${className}`; button.setAttribute('aria-label', label); button.title = label;
  const icon = document.createElementNS('http://www.w3.org/2000/svg', 'svg'); icon.setAttribute('viewBox', '0 0 24 24'); icon.setAttribute('aria-hidden', 'true');
  for (const data of pathData) { const path = document.createElementNS(icon.namespaceURI, 'path'); path.setAttribute('d', data); icon.append(path); }
  button.append(icon);
  return button;
}

function renameListedPhotoPoint(point, areas) {
  if (uploadingAreaCounts.has(point.areaId) || [...queuedCaptures.values()].some(item => item.area.id === point.areaId)) { window.alert('Attendi il completamento dell’invio prima di rinominare il punto.'); return; }
  const requestedName = window.prompt('Nuovo nome del punto foto:', point.label);
  if (requestedName === null) return;
  if (!renamePhotoPoint(projectPoints(), areas, point.id, requestedName)) { window.alert('Inserisci un nome univoco per il punto foto.'); return; }
  saveWorkspace(); renderAreas(); publishActiveArea();
}

async function deleteListedPhotoPoint(point, areas) {
  const area = areas.find(item => item.id === point.areaId);
  if ((captureRequestId && area?.id === areaSelect.value) || uploadingAreaCounts.has(area?.id) || [...queuedCaptures.values()].some(item => item.area.id === area?.id)) { window.alert('Attendi il completamento dello scatto o dell’invio prima di eliminare il punto.'); return; }
  const photoCount = area?.photos?.length || 0;
  const detail = photoCount ? ` Contiene ${photoCount} foto: saranno rimosse dall’elenco, ma i file resteranno sul disco.` : '';
  if (!window.confirm(`Eliminare il punto foto “${point.label}”?${detail}`)) return;
  const removed = removePhotoPoint(projectPoints(), areas, point.id);
  if (!removed) return;
  if (selectedPhotoPointId === point.id) selectedPhotoPointId = null;
  if (areaSelect.value === point.areaId) areaSelect.value = '';
  await Promise.allSettled((removed.area?.photos || []).map(photo => photo.thumbnailKey ? deleteThumbnail(photo.thumbnailKey) : Promise.resolve()));
  saveWorkspace(); renderAreas(); publishActiveArea();
}

async function downloadNodeExcel(area, button) {
  if (!area?.location) return;
  if (uploadingAreaCounts.has(area.id) || [...queuedCaptures.values()].some(item => item.area.id === area.id)) {
    window.alert('Attendi il completamento degli invii prima di scaricare l’Excel.'); return;
  }
  button.disabled = true;
  try {
    if (!session || session.project !== projectSelect.value) await createSession(area);
    const request = () => fetch(`/api/projects/${encodeURIComponent(projectSelect.value)}/nodes/${encodeURIComponent(area.name)}/excel`, {
      method: 'POST', headers: { 'x-room': session.room, 'x-controller-token': session.controllerToken }
    });
    let response = await request();
    if (response.status === 401) { await createSession(area); response = await request(); }
    if (!response.ok) throw new Error((await response.json().catch(() => ({}))).message || 'Download Excel non riuscito.');
    const location = normalizeMaradonaLocation(area.location);
    const url = URL.createObjectURL(await response.blob());
    const link = document.createElement('a'); link.href = url; link.download = `${location.tower}_${location.face}_${location.node}.xlsx`; link.hidden = true;
    document.body.append(link); link.click(); link.remove(); setTimeout(() => URL.revokeObjectURL(url), 0);
  } catch (error) {
    window.alert(error instanceof TypeError ? 'Impossibile contattare il server per creare l’Excel.' : error.message);
  } finally { button.disabled = false; }
}

function renderAreas() {
  const project = projectSelect.value;
  const projectSelected = isProjectSelected(project);
  const areas = projectSelected ? (areasByProject[project] ||= []) : [];
  const points = photoPointsByProject[project] || [];
  const isMaradona = normalizeWorkProfile(projectProfilesByProject[project]).type === MARADONA_WORK_PROFILE;
  if (linkPhotoPointsToAreas(points, areas)) saveWorkspace();
  const pointAreas = points.map(point => areas.find(area => area.id === point.areaId)).filter(Boolean);
  const selected = areaSelect.value;
  areaSelect.replaceChildren(new Option('Nessun punto foto', ''));
  pointAreas.forEach(area => areaSelect.add(new Option(`${area.name}${area.status === 'closed' ? ' · chiuso' : ''}`, area.id)));
  areaSelect.value = pointAreas.some(area => area.id === selected) ? selected : (pointAreas.find(area => area.status === 'open')?.id || pointAreas[0]?.id || '');
  areaSelect.disabled = !projectSelected || !points.length;
  photoPointList.replaceChildren();
  if (!points.length) {
    const empty = document.createElement('p'); empty.className = 'small'; empty.textContent = projectSelected ? 'Nessun punto foto creato sul layer.' : 'Seleziona prima un progetto.'; photoPointList.append(empty);
  } else {
    for (const point of points) {
      const area = areas.find(item => item.id === point.areaId);
      const item = document.createElement('div'); item.className = `photo-point-list-item${area?.id === areaSelect.value ? ' active' : ''}`; item.setAttribute('role', 'listitem');
      const button = document.createElement('button'); button.type = 'button'; button.className = 'secondary photo-point-select'; button.dataset.areaId = area?.id || ''; button.setAttribute('aria-pressed', String(area?.id === areaSelect.value));
      const name = document.createElement('span'); name.textContent = point.label;
      const layerName = projectLayers(project).find(layer => layer.id === point.layerId)?.name;
      const status = document.createElement('span'); status.className = 'photo-point-list-status'; status.textContent = `${area?.status === 'closed' ? 'Chiuso' : `${area?.photos?.length || 0} foto`}${layerName ? ` · ${layerName}` : ''}`;
      button.append(name, status);
      button.addEventListener('click', () => {
        areaSelect.value = area.id;
        selectedPhotoPointId = point.id;
        if (point.layerId && activeLayerByProject[project] !== point.layerId) {
          activeLayerByProject[project] = point.layerId;
          saveWorkspace();
          updateProjectUi();
        } else renderAreas();
        publishActiveArea();
      });
      const actions = document.createElement('div'); actions.className = 'photo-point-list-actions';
      if (isMaradona && area?.location) {
        const excel = createPointActionButton(`Scarica Excel ${point.label}`, 'point-action-excel', []); excel.textContent = 'XLSX';
        excel.addEventListener('click', () => void downloadNodeExcel(area, excel)); actions.append(excel);
      }
      const edit = createPointActionButton(`Rinomina ${point.label}`, 'point-action-edit', ['M4 20h4L19 9l-4-4L4 16v4', 'M13.5 6.5l4 4']); edit.addEventListener('click', () => renameListedPhotoPoint(point, areas));
      const remove = createPointActionButton(`Elimina ${point.label}`, 'point-action-delete', ['M3 6h18', 'M8 6V4h8v2', 'M6 6l1 14h10l1-14', 'M10 10v6', 'M14 10v6']); remove.addEventListener('click', () => void deleteListedPhotoPoint(point, areas));
      actions.append(edit, remove); item.append(button, actions); photoPointList.append(item);
    }
  }
  const selectedArea = currentSelectedArea();
  const canStartSession = canStartPointSession(project, selectedArea, sessionStarting);
  startPointSessionBtn.disabled = !canStartSession;
  startLocalSessionBtn.disabled = sessionStarting || !projects.some(name => (areasByProject[name] || []).some(item => item.status === 'open'));
  closeAreaBtn.disabled = !projectSelected || selectedArea?.status !== 'open';
  reopenAreaBtn.disabled = !projectSelected || selectedArea?.status !== 'closed';
  const area = currentArea();
  areaState.textContent = area ? `Punto selezionato: ${area.name}. Le foto saranno archiviate qui.` : (selectedArea ? `Punto “${selectedArea.name}” chiuso. Riaprilo per aggiungere foto.` : (projectSelected ? 'Crea un punto foto sul layer.' : 'Seleziona prima un progetto.'));
  updateCaptureButton();
  newSessionBtn.disabled = !canStartSession;
  photoPointState.textContent = area ? `Punto selezionato: ${area.name}. Gli scatti successivi saranno associati a questo punto.` : 'Crea o seleziona un punto foto.';
  renderGallery();
  renderCad();
}

function canCapture() {
  return canCaptureArea(currentArea(), session, projectSelect.value, dc?.readyState);
}

function updateCaptureButton() {
  captureBtn.disabled = !canStartCapture(canCapture(), captureRequestId);
}

function clearCaptureRequest() {
  if (captureTimeout) clearTimeout(captureTimeout);
  captureTimeout = null;
  captureRequestId = null;
  updateCaptureButton();
}

function expireCaptureRequest() {
  if (!captureRequestId) return;
  queuedCaptures.delete(captureRequestId);
  renderGallery();
  pendingPhoto = null;
  captureState.textContent = 'Tempo scaduto durante la ricezione. Riprova lo scatto.';
  clearCaptureRequest();
}

function startCaptureRequest(requestId) {
  captureRequestId = requestId;
  captureTimeout = setTimeout(expireCaptureRequest, CAPTURE_TIMEOUT_MS);
  updateCaptureButton();
}

function currentSelectedArea() { return (areasByProject[projectSelect.value] || []).find(area => area.id === areaSelect.value) || null; }
function currentArea() { const area = currentSelectedArea(); return area?.status === 'open' ? area : null; }
function currentSessionArea() { return session && (areasByProject[session.project] || []).find(area => area.name === session.area && area.status === 'open'); }

function registerQueuedCapture(message) {
  const requestId = String(message.requestId || '');
  if (!requestId || message.project !== session?.project) return null;
  let entry = queuedCaptures.get(requestId);
  if (!entry) {
    const area = (areasByProject[message.project] || []).find(item => item.name === message.area);
    if (!area) return null;
    entry = { area, context: { room: session.room, controllerToken: session.controllerToken, project: session.project } };
    queuedCaptures.set(requestId, entry);
  }
  const previewUrl = safePhotoPreviewUrl(message.previewUrl);
  if (previewUrl) entry.previewUrl = previewUrl;
  entry.createdAt = String(message.createdAt || entry.createdAt || '');
  entry.width = Number(message.width) || entry.width || 0;
  entry.height = Number(message.height) || entry.height || 0;
  entry.size = Number(message.size) || entry.size || 0;
  if (captureRequestId === requestId) clearCaptureRequest();
  captureState.textContent = `${queuedCaptures.size} foto in coda dal telefono. Puoi scattare ancora.`;
  renderGallery();
  return entry;
}

function updateProjectUi() {
  const project = projectSelect.value;
  const projectSelected = isProjectSelected(project);
  projectProfile.disabled = !projectSelected;
  projectProfile.value = projectSelected ? normalizeWorkProfile(projectProfilesByProject[project]).type : GENERIC_WORK_PROFILE;
  const layers = projectLayers(project);
  const activeLayer = activeProjectLayer(project);
  interventionLayerSelect.replaceChildren(new Option('Nessun layer', ''));
  layers.forEach(layer => interventionLayerSelect.add(new Option(layer.name, layer.id)));
  interventionLayerSelect.value = activeLayer?.id || '';
  interventionLayerSelect.disabled = !projectSelected || !layers.length;
  const drawing = activeLayer ? cadDrawingByLayer[activeLayer.id] : null;
  cadShapes = drawing?.shapes || [];
  cadBounds = drawing?.bounds || null;
  cadView = drawing?.view || (cadBounds && { ...cadBounds });
  layerImageUrl = drawing?.imageUrl || '';
  const drawableLayer = Boolean(cadBounds && (cadShapes.length || layerImageUrl));
  exportProjectBtn.disabled = !projectSelected;
  renameProjectBtn.disabled = !projectSelected;
  deleteProjectBtn.disabled = !projectSelected;
  downloadProjectBtn.disabled = !canDownloadProject(project);
  uploadCadBtn.disabled = !projectSelected;
  deleteCadBtn.disabled = !activeLayer;
  addPhotoPointBtn.disabled = !drawableLayer;
  [zoomInCadBtn, zoomOutCadBtn, resetCadViewBtn].forEach(button => button.disabled = !drawableLayer);
  areaSection.setAttribute('aria-disabled', String(!projectSelected));
  [sessionSection, cameraQrSection].forEach(section => section.setAttribute('aria-disabled', String(!projectSelected)));
  copyLinkBtn.disabled = !projectSelected || !session || session.project !== project;
  cadFileName.textContent = activeLayer ? `${activeLayer.name} (${formatBytes(activeLayer.size)})` : (layers.length ? 'Seleziona un layer.' : 'Nessun layer caricato.');
  dwgState.textContent = activeLayer ? (/\.dwg$/i.test(activeLayer.name) ? 'DWG caricato: per disegnare serve la conversione in DXF.' : `Layer attivo: ${activeLayer.name}`) : 'Aggiungi un’immagine, un PDF (prima pagina) o un file DWG/DXF per iniziare.';
  renderCad();
  renderAreas();
  if (projectSelected && activeLayer && !drawing && !loadingLayerIds.has(activeLayer.id)) void restoreProjectLayer(project, activeLayer);
}

function projectLayers(project = projectSelect.value) {
  return Array.isArray(cadByProject[project]) ? cadByProject[project] : [];
}

function activeProjectLayer(project = projectSelect.value) {
  const layers = projectLayers(project);
  return layers.find(layer => layer.id === activeLayerByProject[project]) || layers[0] || null;
}

function projectPoints() { return photoPointsByProject[projectSelect.value] || []; }
function visibleProjectPoints() { return photoPointsForLayer(projectPoints(), activeProjectLayer()?.id); }
function renderCad() {
  const pendingPoint = pendingPhotoPoint?.project === projectSelect.value ? pendingPhotoPoint : null;
  const isMaradona = normalizeWorkProfile(projectProfilesByProject[projectSelect.value]).type === MARADONA_WORK_PROFILE;
  photoPointNameForm.hidden = !pendingPoint;
  genericPointNameField.hidden = isMaradona;
  maradonaPointFields.hidden = !isMaradona;
  photoPointName.required = !isMaradona;
  maradonaTower.disabled = !isMaradona;
  maradonaFace.disabled = !isMaradona;
  maradonaNode.disabled = !isMaradona;
  if ((!cadShapes.length && !layerImageUrl) || !cadBounds) {
    cadCanvas.innerHTML = '<span>▧</span><p>Layer punti foto</p>';
    return;
  }
  const box = cadView || cadBounds;
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('class', 'cad-svg'); svg.setAttribute('viewBox', `${box.x} ${box.y} ${box.width} ${box.height}`);
  if (layerImageUrl) {
    const image = document.createElementNS(svg.namespaceURI, 'image');
    image.setAttribute('href', layerImageUrl);
    image.setAttribute('x', cadBounds.x);
    image.setAttribute('y', cadBounds.y);
    image.setAttribute('width', cadBounds.width);
    image.setAttribute('height', cadBounds.height);
    image.setAttribute('preserveAspectRatio', 'none');
    image.setAttribute('class', 'layer-image');
    svg.append(image);
  }
  for (const shape of cadShapes) {
    const node = document.createElementNS(svg.namespaceURI, shape.type === 'circle' ? 'circle' : shape.type === 'polyline' ? 'polyline' : shape.type === 'point' ? 'circle' : 'line');
    if (shape.type === 'line') { node.setAttribute('x1', shape.x1); node.setAttribute('y1', -shape.y1); node.setAttribute('x2', shape.x2); node.setAttribute('y2', -shape.y2); }
    else if (shape.type === 'circle') { node.setAttribute('cx', shape.x); node.setAttribute('cy', -shape.y); node.setAttribute('r', shape.r); }
    else if (shape.type === 'polyline') node.setAttribute('points', shape.points.map(([x, y]) => `${x},${-y}`).join(' '));
    else { node.setAttribute('cx', shape.x); node.setAttribute('cy', -shape.y); node.setAttribute('r', Math.max(box.width, box.height) * .004); }
    node.setAttribute('class', 'cad-shape');
    svg.append(node);
  }
  for (const point of visibleProjectPoints()) {
    const marker = document.createElementNS(svg.namespaceURI, 'circle'); marker.setAttribute('cx', point.x); marker.setAttribute('cy', -point.y); marker.setAttribute('r', Math.max(box.width, box.height) * .012); marker.setAttribute('class', `photo-marker${point.id === selectedPhotoPointId ? ' selected' : ''}`); marker.dataset.pointId = point.id; svg.append(marker);
    const label = document.createElementNS(svg.namespaceURI, 'text'); label.setAttribute('x', point.x + Math.max(box.width, box.height) * .018); label.setAttribute('y', -point.y); label.setAttribute('font-size', Math.max(box.width, box.height) * .022); label.setAttribute('dominant-baseline', 'middle'); label.setAttribute('class', 'photo-marker-label'); label.textContent = point.label; svg.append(label);
  }
  if (pendingPoint) {
    const marker = document.createElementNS(svg.namespaceURI, 'circle'); marker.setAttribute('cx', pendingPoint.x); marker.setAttribute('cy', -pendingPoint.y); marker.setAttribute('r', Math.max(box.width, box.height) * .012); marker.setAttribute('class', 'photo-marker pending'); svg.append(marker);
  }
  svg.addEventListener('click', handleCadClick);
  svg.addEventListener('dblclick', handleCadDoubleClick);
  svg.addEventListener('pointerdown', event => {
    if (addingPhotoPoint || event.target.closest('.photo-marker')) return;
    cadPan = { x: event.clientX, y: event.clientY, startX: event.clientX, startY: event.clientY, moved: false };
    svg.setPointerCapture(event.pointerId);
  });
  svg.addEventListener('pointermove', handleCadPan);
  svg.addEventListener('pointerup', () => {
    suppressNextCadClick = Boolean(cadPan?.moved);
    cadPan = null;
    if (suppressNextCadClick) setTimeout(() => { suppressNextCadClick = false; }, 0);
  });
  svg.addEventListener('pointercancel', () => { cadPan = null; });
  cadCanvas.replaceChildren(svg);
  photoPointState.textContent = pendingPoint ? 'Inserisci il nome e salva il punto foto.' : (addingPhotoPoint ? 'Tocca il layer per posizionare il punto foto.' : (selectedPhotoPointId ? `Punto selezionato: ${projectPoints().find(point => point.id === selectedPhotoPointId)?.label}.` : 'Seleziona “Aggiungi punto foto” per posizionare un punto.'));
}

function handleCadPan(event) {
  if (!cadPan || !cadView) return;
  if (!cadPan.moved && !isPointerDrag(cadPan.startX, cadPan.startY, event.clientX, event.clientY)) return;
  cadPan.moved = true;
  const rect = event.currentTarget.getBoundingClientRect();
  cadView = { ...cadView, x: cadView.x + (cadPan.x - event.clientX) * cadView.width / rect.width, y: cadView.y + (cadPan.y - event.clientY) * cadView.height / rect.height };
  cadPan = { ...cadPan, x: event.clientX, y: event.clientY };
  const drawing = cadDrawingByLayer[activeProjectLayer()?.id];
  if (drawing) drawing.view = cadView;
  event.currentTarget.setAttribute('viewBox', `${cadView.x} ${cadView.y} ${cadView.width} ${cadView.height}`);
}

function handleCadClick(event) {
  if (suppressNextCadClick) { suppressNextCadClick = false; return; }
  const marker = event.target.closest('.photo-marker');
  if (marker) {
    selectedPhotoPointId = marker.dataset.pointId; addingPhotoPoint = false; addPhotoPointBtn.classList.remove('active');
    const selectedPoint = visibleProjectPoints().find(point => point.id === selectedPhotoPointId);
    if (selectedPoint?.areaId) { areaSelect.value = selectedPoint.areaId; renderAreas(); publishActiveArea(); } else renderCad();
    return;
  }
  const svg = event.currentTarget; const point = svg.createSVGPoint(); point.x = event.clientX; point.y = event.clientY;
  const xy = point.matrixTransform(svg.getScreenCTM().inverse());
  if (!addingPhotoPoint) return;
  beginPhotoPoint(xy.x, -xy.y);
}

function handleCadDoubleClick(event) {
  if (event.target.closest('.photo-marker')) return;
  event.preventDefault();
  const svg = event.currentTarget; const point = svg.createSVGPoint(); point.x = event.clientX; point.y = event.clientY;
  const xy = point.matrixTransform(svg.getScreenCTM().inverse());
  beginPhotoPoint(xy.x, -xy.y);
}

function beginPhotoPoint(x, y) {
  pendingPhotoPoint = { project: projectSelect.value, layerId: activeProjectLayer()?.id, x, y };
  addingPhotoPoint = false;
  addPhotoPointBtn.classList.remove('active');
  photoPointName.value = '';
  photoPointName.setCustomValidity('');
  maradonaTower.value = '';
  maradonaFace.value = 'A';
  maradonaNode.value = '';
  renderCad();
  requestAnimationFrame(() => (maradonaPointFields.hidden ? photoPointName : maradonaTower).focus());
}

function changeCadZoom(factor) {
  if (!cadView) return;
  const width = cadView.width * factor; const height = cadView.height * factor;
  cadView = { x: cadView.x + (cadView.width - width) / 2, y: cadView.y + (cadView.height - height) / 2, width, height };
  const drawing = cadDrawingByLayer[activeProjectLayer()?.id];
  if (drawing) drawing.view = cadView;
  renderCad();
}

function revokeLayerImage(drawing) {
  if (drawing?.imageUrl) URL.revokeObjectURL(drawing.imageUrl);
}

function loadLayerImage(file) {
  return new Promise((resolve, reject) => {
    const imageUrl = URL.createObjectURL(file);
    const image = new Image();
    image.onload = () => resolve({ imageUrl, width: image.naturalWidth, height: image.naturalHeight });
    image.onerror = () => { URL.revokeObjectURL(imageUrl); reject(new Error('Immagine non valida o non leggibile.')); };
    image.src = imageUrl;
  });
}

async function createLayerDrawing(file, name, kind) {
  if (kind === 'image' || kind === 'pdf') {
    const image = await loadLayerImage(kind === 'pdf' ? await renderPdfLayer(file) : file);
    const bounds = { x: 0, y: -image.height, width: image.width, height: image.height };
    return { shapes: [], bounds, view: { ...bounds }, imageUrl: image.imageUrl };
  }
  if (/\.dxf$/i.test(name)) {
    const shapes = parseDxf(await file.text());
    if (!shapes.length) throw new Error('Il DXF non contiene entità supportate.');
    const bounds = drawingBounds(shapes);
    const flippedBounds = { ...bounds, y: -bounds.y - bounds.height };
    return { shapes, bounds: flippedBounds, view: { ...flippedBounds } };
  }
  return { shapes: [], bounds: null, view: null, unsupported: true };
}

async function restoreProjectLayer(project, layer) {
  loadingLayerIds.add(layer.id);
  if (projectSelect.value === project && activeProjectLayer(project)?.id === layer.id) dwgState.textContent = 'Caricamento layer…';
  try {
    const record = await loadLayerFile(project, layer.id);
    if (!record) {
      if (projectSelect.value === project && activeProjectLayer(project)?.id === layer.id) dwgState.textContent = 'File layer non disponibile: caricalo nuovamente.';
      return;
    }
    const kind = layer.kind || layerFileKind(record);
    const drawing = await createLayerDrawing(record.blob, record.name, kind);
    if (drawing) cadDrawingByLayer[layer.id] = drawing;
    if (projectSelect.value === project && activeProjectLayer(project)?.id === layer.id) updateProjectUi();
  } catch (error) {
    if (projectSelect.value === project && activeProjectLayer(project)?.id === layer.id) dwgState.textContent = `Impossibile ripristinare il layer: ${error.message}`;
  } finally {
    loadingLayerIds.delete(layer.id);
  }
}

function sendSignal(msg) { if (ws?.readyState === WebSocket.OPEN) ws.send(JSON.stringify(msg)); }
function sendData(msg) { if (dc?.readyState === 'open') dc.send(JSON.stringify(msg)); }

async function createSession(area = currentArea(), localMode = false) {
  if (!area) throw new Error('Seleziona un punto foto.');
  const workProfile = normalizeWorkProfile(projectProfilesByProject[projectSelect.value]);
  const areas = (areasByProject[projectSelect.value] || []).filter(item => item.status === 'open').map(item => ({ name: item.name, location: item.location }));
  const r = await fetch('/api/session', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ project: projectSelect.value, area: area.name, workProfile, location: area.location, areas, localMode }) });
  if (!r.ok) throw new Error((await r.json().catch(() => ({}))).message || 'Impossibile creare la sessione');
  session = await r.json();
  updateSessionUi();
  connectWs();
}

async function startSessionForSelectedPoint() {
  const point = currentArea();
  if (!point) { window.alert('Seleziona un punto foto aperto.'); return; }
  sessionStarting = true;
  startPointSessionBtn.textContent = 'Avvio sessione…';
  renderAreas();
  try {
    await createSession(point);
    captureState.textContent = `Rilievo avviato per “${point.name}”. Collega la camera tramite QR.`;
    sessionSection.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  } catch (error) {
    window.alert(error.message);
  } finally {
    sessionStarting = false;
    startPointSessionBtn.textContent = 'Avvia sessione';
    renderAreas();
  }
}

function updateSessionUi() {
  roomCode.textContent = session.room;
  const cameraUrl = cameraSessionLink(config.baseUrl, session.room, session.cameraToken);
  cameraUrlEl.textContent = cameraUrl;
  qr.src = `/api/qr?text=${encodeURIComponent(cameraUrl)}`;
  expiryEl.textContent = `${session.project} • ${session.area} • QR valido fino alle ${new Date(session.expiresAt).toLocaleTimeString()}.`;
  tokenModeInfo.textContent = `QR riusabile per “${session.project}”: puoi cambiare punto foto senza scollegare la camera.`;
  copyLinkBtn.disabled = false;
}

function resetControls() {
  captureBtn.disabled = true;
  cameraSelect.disabled = true;
  zoom.disabled = true;
  torchBtn.disabled = true;
  focusBtn.disabled = true;
  focusDistance.disabled = true;
  flashMode.disabled = true;
  video.classList.remove('touch-focus');
  capabilitiesEl.textContent = 'In attesa delle capacità della camera.';
}

function createPeer() {
  if (pc) pc.close();
  pendingIceCandidates = [];
  pc = new RTCPeerConnection({ iceServers: config.iceServers });
  pc.ontrack = e => {
    video.srcObject = e.streams[0];
    video.play().catch(() => {});
    connectionInfo.textContent = 'Track video ricevuto. Attesa dei frame…';
    e.track.onunmute = () => { connectionInfo.textContent = 'Streaming video attivo.'; };
  };
  pc.ondatachannel = e => {
    dc = e.channel;
    dc.binaryType = 'arraybuffer';
    dc.onopen = () => {
      updateCaptureButton();
      connectionInfo.textContent = 'Video + canale dati collegati.';
      sendData({ type: 'get-camera-info' });
    };
    dc.onclose = () => { pendingPhoto = null; connectionInfo.textContent = 'Canale dati chiuso.'; resetControls(); };
    dc.onmessage = handleDataChannel;
  };
  pc.onicecandidate = e => e.candidate && sendSignal({ type: 'ice-candidate', candidate: e.candidate });
  pc.onconnectionstatechange = () => {
    const s = pc.connectionState;
    if (s === 'connected') setStatus(statusEl, 'Collegato', 'ok');
    else if (['failed', 'disconnected', 'closed'].includes(s)) {
      setStatus(statusEl, webRtcFailureMessage(s), 'warn');
      connectionInfo.textContent = webRtcFailureMessage(s);
      resetControls();
    }
    else connectionInfo.textContent = `WebRTC: ${s}`;
  };
}

function connectWs() {
  if (ws) ws.close();
  resetControls();
  createPeer();
  ws = new WebSocket(wsUrl());
  ws.onopen = () => sendSignal({ type: 'join', room: session.room, role: 'controller-central', token: session.controllerToken });
  ws.onclose = () => { setStatus(statusEl, 'Server disconnesso', 'warn'); resetControls(); };
  ws.onerror = () => setStatus(statusEl, 'Errore WebSocket', 'warn');
  ws.onmessage = async event => {
    const msg = JSON.parse(event.data);
    try {
      if (msg.type === 'error') throw new Error(msg.message);
      if (msg.type === 'joined') { setStatus(statusEl, `Sessione ${msg.room}`, 'ok'); publishActiveArea(); }
      else if (msg.type === 'session-status') {
        if (!msg.camera) {
          setStatus(statusEl, 'In attesa del telefono', 'warn');
          connectionInfo.textContent = 'Scansiona il QR dal telefono camera.';
        } else if (pc.connectionState !== 'connected') {
          setStatus(statusEl, 'Telefono collegato', 'ok');
          connectionInfo.textContent = 'Connessione video in corso…';
        }
      } else if (msg.type === 'webrtc-offer') {
        await pc.setRemoteDescription(msg.sdp);
        await flushRemoteIceCandidates(pc, pendingIceCandidates);
        const answer = await pc.createAnswer();
        await pc.setLocalDescription(answer);
        sendSignal({ type: 'webrtc-answer', sdp: pc.localDescription });
      } else if (msg.type === 'ice-candidate' && msg.candidate) await addRemoteIceCandidate(pc, pendingIceCandidates, msg.candidate);
    } catch (err) { setStatus(statusEl, err.message, 'warn'); }
  };
}

function renderCameraInfo(msg) {
  cameraInfo = msg;
  cameraSelect.innerHTML = '';
  for (const cam of msg.cameras || []) {
    const option = document.createElement('option');
    option.value = cam.deviceId;
    option.textContent = cam.label;
    option.selected = cam.deviceId === msg.activeDeviceId;
    cameraSelect.appendChild(option);
  }
  cameraSelect.disabled = !(msg.cameras?.length > 1);

  const z = msg.controls?.zoom;
  if (z) {
    zoom.min = z.min; zoom.max = z.max; zoom.step = z.step || 0.1; zoom.value = z.value ?? z.min;
    zoomValue.textContent = `${Number(zoom.value).toFixed(1)}×`;
    zoom.disabled = false; zoomGroup.classList.remove('disabled-control');
  } else { zoom.disabled = true; zoomGroup.classList.add('disabled-control'); zoomValue.textContent = 'N/D'; }

  torchBtn.disabled = !msg.controls?.torch;
  focusBtn.disabled = !(msg.controls?.focusModes?.length);
  const distance = msg.controls?.focusDistance;
  const manualFocus = distance && msg.controls?.focusModes?.includes('manual');
  if (manualFocus) {
    focusDistance.min = distance.min; focusDistance.max = distance.max; focusDistance.step = distance.step; focusDistance.value = distance.value;
    focusDistanceValue.textContent = Number(distance.value).toFixed(2);
  } else focusDistanceValue.textContent = 'N/D';
  focusDistance.disabled = !manualFocus;
  focusDistanceGroup.classList.toggle('disabled-control', !manualFocus);
  flashMode.replaceChildren(...(msg.controls?.flashModes || []).map(mode => new Option(mode, mode)));
  flashMode.value = msg.controls?.flashMode || msg.controls?.flashModes?.[0] || '';
  flashMode.disabled = !(msg.controls?.flashModes || []).length;
  video.classList.toggle('touch-focus', Boolean(msg.controls?.pointsOfInterest));
  capabilitiesEl.textContent = cameraDiagnostics(msg);
}

function handleDataChannel(e) {
  if (typeof e.data === 'string') {
    let msg; try { msg = JSON.parse(e.data); } catch { return; }
    if (msg.type === 'camera-info') {
      renderCameraInfo(msg);
      connectionInfo.textContent = `Camera attiva: ${msg.label || 'Camera'}`;
    }
    else if (msg.type === 'photo-captured') {
      if (isCurrentCapture(captureRequestId, msg.requestId)) captureState.textContent = 'Foto scattata. Preparazione invio…';
    }
    else if (msg.type === 'photo-queued') {
      registerQueuedCapture(msg);
    }
    else if (msg.type === 'photo-start') {
      const entry = queuedCaptures.get(msg.requestId) || (isCurrentCapture(captureRequestId, msg.requestId)
        ? registerQueuedCapture({ ...msg, project: session?.project, area: session?.area }) : null);
      if (!entry || (pendingPhoto && pendingPhoto.meta.requestId !== msg.requestId)) return;
      pendingPhoto = { meta: msg, ...entry, chunks: [], received: 0 };
      captureState.textContent = `Ricezione foto ${formatBytes(msg.size)}…`;
    } else if (msg.type === 'photo-end') {
      if (pendingPhoto && pendingPhoto.meta.requestId === msg.requestId) finishPhoto();
    } else if (msg.type === 'command-error') {
      if (msg.command === 'switch-camera') {
        connectionInfo.textContent = `Cambio camera non riuscito: ${msg.message}`;
        if (cameraInfo) renderCameraInfo(cameraInfo);
        return;
      }
      if (!isCurrentCapture(captureRequestId, msg.requestId)) return;
      captureState.textContent = `Errore: ${msg.message}`;
      queuedCaptures.delete(msg.requestId);
      renderGallery();
      pendingPhoto = null;
      clearCaptureRequest();
    }
    return;
  }
  if (e.data instanceof ArrayBuffer && pendingPhoto) {
    pendingPhoto.chunks.push(e.data);
    pendingPhoto.received += e.data.byteLength;
    const pct = Math.min(100, Math.round((pendingPhoto.received / pendingPhoto.meta.size) * 100));
    captureState.textContent = `Ricezione foto… ${pct}%`;
  }
}

function finishPhoto() {
  const p = pendingPhoto;
  pendingPhoto = null;
  const blob = new Blob(p.chunks, { type: p.meta.mime || 'image/jpeg' });
  if (!isCompletePhoto(blob.size, p.meta.size)) {
    lastUploadMessage = 'Trasferimento foto incompleto. Nuovo tentativo automatico…';
    sendData({ type: 'photo-save-error', requestId: p.meta.requestId, message: 'Trasferimento incompleto.' });
    renderUploadState();
    return;
  }
  const context = p.context;
  uploadingAreaCounts.set(p.area.id, (uploadingAreaCounts.get(p.area.id) || 0) + 1);
  uploadingProjectCounts.set(context.project, (uploadingProjectCounts.get(context.project) || 0) + 1);
  photoServerQueue.enqueue({ blob, meta: p.meta, selectedArea: p.area, context })
    .then(result => {
      lastUploadMessage = `Foto archiviata in “${result.areaName}”: ${formatBytes(result.size)}.`;
      queuedCaptures.delete(p.meta.requestId);
      renderGallery();
      sendData({ type: 'photo-saved-ack', requestId: p.meta.requestId });
    })
    .catch(error => {
      lastUploadMessage = `Errore invio foto: ${error.message}`;
      sendData({ type: 'photo-save-error', requestId: p.meta.requestId, message: error.message });
    })
    .finally(() => {
      const remaining = (uploadingAreaCounts.get(p.area.id) || 1) - 1;
      if (remaining) uploadingAreaCounts.set(p.area.id, remaining);
      else uploadingAreaCounts.delete(p.area.id);
      const projectRemaining = (uploadingProjectCounts.get(context.project) || 1) - 1;
      if (projectRemaining) uploadingProjectCounts.set(context.project, projectRemaining);
      else uploadingProjectCounts.delete(context.project);
      renderUploadState();
    });
}

function renderUploadState() {
  if (captureRequestId) return;
  captureState.textContent = uploadQueueState.total
    ? `${uploadQueueState.total} foto in invio al server. Puoi scattare ancora.`
    : (queuedCaptures.size ? `${queuedCaptures.size} foto in coda dal telefono. Puoi scattare ancora.` : lastUploadMessage);
}

async function uploadPhotoToServer({ blob, meta, selectedArea, context }) {
  if (!selectedArea || !context?.room || !context.controllerToken) throw new Error('Destinazione foto non valida.');
  const response = await fetch('/api/photos', { method: 'POST', headers: { 'content-type': blob.type || 'image/jpeg', 'x-room': context.room, 'x-controller-token': context.controllerToken, 'x-project': context.project, 'x-area': selectedArea.name, 'x-capture-id': meta.requestId }, body: blob });
  if (!response.ok) throw new Error((await response.json().catch(() => ({}))).message || 'Salvataggio non riuscito');
  const saved = await response.json();
  const area = (areasByProject[context.project] || []).find(item => item.id === selectedArea.id);
  if (!area) throw new Error('Punto foto non disponibile');
  const existing = area.photos.find(photo => photo.captureId === meta.requestId || photo.url === saved.url);
  if (existing) return { areaName: area.name, size: blob.size };
  const photoId = crypto.randomUUID();
  const thumbnailKey = thumbnailStorageKey(context.project, area.id, photoId);
  try {
    await saveThumbnail(thumbnailKey, await createThumbnail(blob));
  } catch { /* l'originale resta disponibile anche se lo storage del browser è pieno */ }
  area.photos.push({ id: photoId, captureId: meta.requestId, filename: saved.filename, url: saved.url, ...(saved.publicUrl ? { publicUrl: saved.publicUrl } : {}), thumbnailKey, createdAt: meta.createdAt, width: meta.width, height: meta.height, size: blob.size });
  saveWorkspace();
  renderAreas();
  if (session?.room === context.room) sendSignal({ type: 'photo-saved', area: area.name, photo: { filename: saved.filename, url: saved.url, ...(saved.publicUrl ? { publicUrl: saved.publicUrl } : {}), createdAt: meta.createdAt, width: meta.width, height: meta.height, size: blob.size } });
  return { areaName: area.name, size: blob.size };
}

function publishActiveArea() {
  const area = currentArea();
  if (!area || !session || session.project !== projectSelect.value) return;
  session.area = area.name;
  expiryEl.textContent = `${session.project} • ${session.area} • QR valido fino alle ${new Date(session.expiresAt).toLocaleTimeString()}.`;
  sendSignal({ type: 'session-area', area: area.name, location: area.location });
}

function renderGallery() {
  const pointAreaIds = new Set(projectPoints().map(point => point.areaId));
  const areas = (areasByProject[projectSelect.value] || []).filter(area => pointAreaIds.has(area.id));
  const isMaradona = normalizeWorkProfile(projectProfilesByProject[projectSelect.value]).type === MARADONA_WORK_PROFILE;
  photoLazyLoader.clear();
  gallery.replaceChildren();
  if (!areas.length || (!isMaradona && !areas.some(area => area.photos?.length || queuedGalleryPhotos(queuedCaptures, projectSelect.value, area.id).length))) { gallery.innerHTML = '<p class="small">Nessuna foto associata ai punti foto.</p>'; return; }
  for (const area of areas) {
    const photos = [...queuedGalleryPhotos(queuedCaptures, projectSelect.value, area.id), ...(area.photos || [])];
    if (!photos.length && !isMaradona) continue;
    const group = document.createElement('section'); group.className = 'photo-area';
    const heading = document.createElement('div'); heading.className = 'photo-area-heading';
    const title = document.createElement('h3'); title.textContent = `${area.name}${area.status === 'closed' ? ' · chiuso' : ''}`;
    heading.append(title);
    if (isMaradona && area.location) {
      const excel = document.createElement('button'); excel.type = 'button'; excel.className = 'secondary node-excel-download'; excel.textContent = 'Scarica XLSX'; excel.setAttribute('aria-label', `Scarica Excel ${area.name}`);
      excel.addEventListener('click', () => void downloadNodeExcel(area, excel)); heading.append(excel);
    }
    if (!photos.length) {
      const empty = document.createElement('p'); empty.className = 'small'; empty.textContent = 'Nessuna foto per questo nodo.';
      group.append(heading, empty); gallery.append(group); continue;
    }
    const items = document.createElement('div'); items.className = 'gallery';
    for (const photo of photos) {
      const figure = document.createElement('figure');
      const imageFrame = document.createElement('div'); imageFrame.className = 'gallery-image-frame'; imageFrame.setAttribute('aria-busy', 'true');
      const img = document.createElement('img'); img.alt = `Foto ${area.name}`;
      const loader = document.createElement('span'); loader.className = 'gallery-image-loader'; loader.setAttribute('role', 'status');
      const loaderText = document.createElement('span'); loaderText.className = 'sr-only'; loaderText.textContent = 'Caricamento foto'; loader.append(loaderText);
      imageFrame.append(img, loader);
      if (photo.pending && photo.previewUrl) {
        img.src = photo.previewUrl;
        img.dataset.lazyState = 'loaded';
        imageFrame.setAttribute('aria-busy', 'false');
      } else if (!photo.pending) photoLazyLoader.observe(img, photo);
      const filename = document.createElement('figcaption'); filename.className = 'gallery-filename'; filename.textContent = photoDisplayName(photo) || 'Nome in assegnazione…'; filename.title = filename.textContent;
      const meta = document.createElement('div'); meta.className = 'gallery-meta'; meta.textContent = photo.pending ? 'Invio in corso…' : `${photo.width || '?'}×${photo.height || '?'} • ${formatBytes(photo.size)}`;
      const actions = document.createElement('div'); actions.className = 'gallery-actions';
      if (photo.pending) {
        const pending = document.createElement('span'); pending.className = 'gallery-pending'; pending.textContent = 'In attesa';
        actions.append(pending); figure.append(imageFrame, filename, meta, actions); items.append(figure);
        continue;
      }
      const view = document.createElement('button'); view.type = 'button'; view.className = 'secondary gallery-icon-button'; view.title = `Visualizza foto ${area.name}`; view.setAttribute('aria-label', view.title);
      const viewIcon = document.createElementNS('http://www.w3.org/2000/svg', 'svg'); viewIcon.setAttribute('viewBox', '0 0 24 24'); viewIcon.setAttribute('aria-hidden', 'true'); viewIcon.setAttribute('focusable', 'false');
      const viewOutline = document.createElementNS(viewIcon.namespaceURI, 'path'); viewOutline.setAttribute('d', 'M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12');
      const viewPupil = document.createElementNS(viewIcon.namespaceURI, 'circle'); viewPupil.setAttribute('cx', '12'); viewPupil.setAttribute('cy', '12'); viewPupil.setAttribute('r', '3'); viewIcon.append(viewOutline, viewPupil); view.append(viewIcon); view.addEventListener('click', () => openPhotoViewer(photo, area.name));
      const link = document.createElement('a'); link.className = 'gallery-action-link gallery-icon-button'; link.href = photo.url; link.download = ''; link.title = `Scarica foto ${area.name}`; link.setAttribute('aria-label', link.title);
      const downloadIcon = document.createElementNS('http://www.w3.org/2000/svg', 'svg'); downloadIcon.setAttribute('viewBox', '0 0 24 24'); downloadIcon.setAttribute('aria-hidden', 'true'); downloadIcon.setAttribute('focusable', 'false');
      const downloadPath = document.createElementNS('http://www.w3.org/2000/svg', 'path'); downloadPath.setAttribute('d', 'M12 3v11m0 0 4-4m-4 4-4-4m-3 7v3h14v-3'); downloadIcon.append(downloadPath);
      link.append(downloadIcon);
      const remove = document.createElement('button'); remove.type = 'button'; remove.className = 'danger gallery-icon-button'; remove.title = `Elimina foto ${area.name}`; remove.setAttribute('aria-label', remove.title);
      const removeIcon = document.createElementNS('http://www.w3.org/2000/svg', 'svg'); removeIcon.setAttribute('viewBox', '0 0 24 24'); removeIcon.setAttribute('aria-hidden', 'true'); removeIcon.setAttribute('focusable', 'false');
      for (const data of ['M3 6h18', 'M8 6V4h8v2', 'M6 6l1 14h10l1-14', 'M10 10v6', 'M14 10v6']) { const path = document.createElementNS(removeIcon.namespaceURI, 'path'); path.setAttribute('d', data); removeIcon.append(path); }
      remove.append(removeIcon); remove.addEventListener('click', () => void deleteGalleryPhoto(photo, area, remove));
      actions.append(view, link, remove); figure.append(imageFrame, filename, meta, actions); items.append(figure);
    }
    group.append(heading, items); gallery.append(group);
  }
}

async function deleteGalleryPhoto(photo, area, button) {
  if (!window.confirm(`Eliminare definitivamente questa foto da “${area.name}”?`)) return;
  button.disabled = true;
  try {
    const project = projectSelect.value;
    if (!session || session.project !== project) await createSession(area);
    const requestDeletion = () => fetch('/api/photos', {
      method: 'DELETE',
      headers: { 'content-type': 'application/json', 'x-room': session.room, 'x-controller-token': session.controllerToken, 'x-project': project, 'x-area': area.name },
      body: JSON.stringify({ url: photo.url, location: area.location || null })
    });
    let response = await requestDeletion();
    if (response.status === 401) { await createSession(area); response = await requestDeletion(); }
    if (!response.ok) throw new Error((await response.json().catch(() => ({}))).message || 'Eliminazione non riuscita.');
    area.photos = area.photos.filter(item => item !== photo && item.url !== photo.url);
    if (photo.thumbnailKey) await deleteThumbnail(photo.thumbnailKey).catch(() => {});
    saveWorkspace();
    renderAreas();
    captureState.textContent = `Foto eliminata da “${area.name}”.`;
  } catch (error) {
    window.alert(error.message);
    button.disabled = false;
  }
}

function setPhotoZoom(value) {
  const zoomValue = clampPhotoZoom(value, currentPhotoZoomRange);
  photoZoom.value = String(zoomValue);
  photoZoomValue.value = `${Math.round(zoomValue * 100)}%`;
  photoZoomValue.textContent = photoZoomValue.value;
  photoViewerImage.style.width = `${Math.round(photoViewerImage.naturalWidth * zoomValue)}px`;
  photoViewerImage.style.height = `${Math.round(photoViewerImage.naturalHeight * zoomValue)}px`;
}

function fitPhotoViewer() {
  currentPhotoZoomRange = photoZoomRange(photoViewerImage.naturalWidth, photoViewerImage.naturalHeight, photoViewerViewport.clientWidth, photoViewerViewport.clientHeight);
  photoZoom.min = String(currentPhotoZoomRange.min);
  photoZoom.max = String(currentPhotoZoomRange.max);
  photoZoom.disabled = currentPhotoZoomRange.min === currentPhotoZoomRange.max;
  zoomOutPhotoBtn.disabled = photoZoom.disabled;
  zoomInPhotoBtn.disabled = photoZoom.disabled;
  actualSizePhotoBtn.disabled = photoZoom.disabled;
  setPhotoZoom(currentPhotoZoomRange.min);
}

function openPhotoViewer(photo, areaName) {
  photoViewerImage.alt = `Foto ${areaName}`;
  photoViewerImage.onload = fitPhotoViewer;
  photoViewerDialog.showModal();
  photoViewerImage.src = photo.url;
}

captureBtn.addEventListener('click', () => {
  if (!canStartCapture(canCapture(), captureRequestId)) return;
  const previewAvailable = freezeVideoPreview(video, capturePreviewCanvas);
  if (previewAvailable) capturePreview.hidden = false;
  const requestId = crypto.randomUUID();
  const area = currentArea();
  queuedCaptures.set(requestId, {
    area,
    context: { room: session.room, controllerToken: session.controllerToken, project: session.project },
    previewUrl: previewAvailable ? capturePreviewDataUrl(capturePreviewCanvas) : '',
    createdAt: new Date().toISOString()
  });
  renderGallery();
  startCaptureRequest(requestId);
  captureState.textContent = 'Scatto full-resolution in corso…';
  sendData({ type: 'capture', requestId, project: session.project, area: area.name });
});
closeCapturePreviewBtn.addEventListener('click', () => { capturePreview.hidden = true; });

helpButton.addEventListener('click', () => helpDialog.showModal());
closeHelpBtn.addEventListener('click', () => helpDialog.close());
helpDialog.addEventListener('click', event => {
  if (event.target === helpDialog) helpDialog.close();
});

closePhotoViewerBtn.addEventListener('click', () => photoViewerDialog.close());
photoViewerDialog.addEventListener('click', event => {
  if (event.target === photoViewerDialog) photoViewerDialog.close();
});
photoViewerDialog.addEventListener('close', () => {
  photoViewerImage.removeAttribute('src');
  photoViewerImage.onload = null;
});
photoZoom.addEventListener('input', () => setPhotoZoom(photoZoom.value));
zoomOutPhotoBtn.addEventListener('click', () => setPhotoZoom(Number(photoZoom.value) - .1));
zoomInPhotoBtn.addEventListener('click', () => setPhotoZoom(Number(photoZoom.value) + .1));
actualSizePhotoBtn.addEventListener('click', () => setPhotoZoom(1));

let zoomTimer;
zoom.addEventListener('input', () => {
  zoomValue.textContent = `${Number(zoom.value).toFixed(1)}×`;
  clearTimeout(zoomTimer);
  zoomTimer = setTimeout(() => sendData({ type: 'set-zoom', value: Number(zoom.value) }), 80);
});

let focusTimer;
focusDistance.addEventListener('input', () => {
  focusDistanceValue.textContent = Number(focusDistance.value).toFixed(2);
  clearTimeout(focusTimer);
  focusTimer = setTimeout(() => sendData({ type: 'set-focus-distance', value: Number(focusDistance.value) }), 80);
});

flashMode.addEventListener('change', () => sendData({ type: 'set-flash-mode', value: flashMode.value }));

video.addEventListener('click', event => {
  if (!cameraInfo?.controls?.pointsOfInterest) return;
  const point = normalizedVideoPoint(event.clientX, event.clientY, video.getBoundingClientRect(), video.videoWidth, video.videoHeight);
  if (!point) return;
  sendData({ type: 'focus-at-point', ...point, requestId: `focus-point-${Date.now()}` });
  captureState.textContent = 'Messa a fuoco sul punto richiesta.';
});

torchBtn.addEventListener('click', () => {
  torchOn = !torchOn;
  sendData({ type: 'set-torch', value: torchOn });
  torchBtn.textContent = torchOn ? '🔦 Torcia ON' : '🔦 Torcia OFF';
  torchBtn.classList.toggle('active', torchOn);
});

focusBtn.addEventListener('click', () => {
  sendData({ type: 'autofocus', requestId: `focus-${Date.now()}` });
  captureState.textContent = 'Autofocus richiesto.';
});

cameraSelect.addEventListener('change', () => {
  if (dc?.readyState !== 'open') return;
  sendData({ type: 'switch-camera', deviceId: cameraSelect.value });
  connectionInfo.textContent = 'Cambio camera…';
});

newSessionBtn.addEventListener('click', startSessionForSelectedPoint);

copyLinkBtn.addEventListener('click', async () => {
  const text = cameraUrlEl.textContent;
  try { await navigator.clipboard.writeText(text); copyLinkBtn.textContent = 'Link copiato'; setTimeout(() => copyLinkBtn.textContent = 'Copia link QR', 1500); }
  catch { window.prompt('Copia questo link:', text); }
});

downloadProjectBtn.addEventListener('click', async () => {
  const project = projectSelect.value;
  if (!canDownloadProject(project)) return;
  downloadProjectBtn.disabled = true;
  const originalLabel = downloadProjectBtn.textContent;
  downloadProjectBtn.textContent = 'Preparazione…';
  try {
    if (!session || session.project !== project) {
      const authorizationArea = currentSelectedArea() || (areasByProject[project] || []).find(area => (photoPointsByProject[project] || []).some(point => point.areaId === area.id));
      if (!authorizationArea) throw new Error('Il progetto non contiene punti foto.');
      await createSession(authorizationArea);
      renderAreas();
    }
    const response = await fetch(`/api/projects/${encodeURIComponent(project)}/download-ticket`, {
      method: 'POST',
      headers: { 'x-room': session.room, 'x-controller-token': session.controllerToken }
    });
    if (!response.ok) throw new Error((await response.json().catch(() => ({}))).message || 'Download non riuscito');
    const download = await response.json();
    if (!download.url?.startsWith('/api/project-downloads/')) throw new Error('Link di download non valido.');
    const link = document.createElement('a');
    link.href = download.url;
    link.download = `${project}.zip`;
    link.hidden = true;
    document.body.append(link);
    link.click();
    link.remove();
  } catch (error) {
    window.alert(error instanceof TypeError ? 'Impossibile contattare il server per preparare lo ZIP.' : error.message);
  } finally {
    downloadProjectBtn.textContent = originalLabel;
    updateProjectUi();
  }
});

projectSelect.addEventListener('change', () => { pendingPhotoPoint = null; addingPhotoPoint = false; addPhotoPointBtn.classList.remove('active'); updateProjectUi(); });

interventionLayerSelect.addEventListener('change', () => {
  const project = projectSelect.value;
  activeLayerByProject[project] = interventionLayerSelect.value;
  pendingPhotoPoint = null;
  addingPhotoPoint = false;
  addPhotoPointBtn.classList.remove('active');
  selectedPhotoPointId = null;
  saveWorkspace();
  updateProjectUi();
});

areaSelect.addEventListener('change', () => {
  const point = projectPoints().find(item => item.areaId === areaSelect.value);
  const project = projectSelect.value;
  const layerExists = point?.layerId && projectLayers(project).some(layer => layer.id === point.layerId);
  if (layerExists && activeLayerByProject[project] !== point.layerId) {
    activeLayerByProject[project] = point.layerId;
    selectedPhotoPointId = point.id;
    saveWorkspace();
    updateProjectUi();
  } else renderAreas();
  publishActiveArea();
});
startPointSessionBtn.addEventListener('click', startSessionForSelectedPoint);
startLocalSessionBtn.addEventListener('click', async () => {
  if (!(await syncWorkspace())) return;
  startLocalSessionBtn.disabled = true;
  try {
    location.assign(localCameraLink(config.baseUrl));
  } catch (error) {
    window.alert(error.message);
    renderAreas();
  }
});
closeAreaBtn.addEventListener('click', () => {
  const area = currentArea();
  if (!area || !window.confirm(`Chiudere il punto foto “${area.name}”? Le foto resteranno nella sua cartella.`)) return;
  area.status = 'closed';
  saveWorkspace(); renderAreas(); publishActiveArea();
});

reopenAreaBtn.addEventListener('click', () => {
  const area = currentSelectedArea();
  if (!reopenInterventionArea(area)) return;
  saveWorkspace(); renderAreas(); publishActiveArea();
});

exportProjectBtn.addEventListener('click', async () => {
  const name = projectSelect.value;
  if (!name) return;
  try {
    const records = await loadLayerFiles(name);
    if (name !== projectSelect.value) return;
    const blob = exportProject({
      name, profile: projectProfilesByProject[name], layers: projectLayers(name),
      active: activeProjectLayer(name)?.id, points: projectPoints(), areas: areasByProject[name] || []
    }, records);
    const link = document.createElement('a');
    link.href = URL.createObjectURL(blob);
    link.download = name + '.rcproj';
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 60000);
  } catch (error) { window.alert(error.message); }
});

importProjectBtn.addEventListener('click', () => projectFile.click());
projectFile.addEventListener('change', async () => {
  const [file] = projectFile.files;
  projectFile.value = '';
  if (!file) return;
  importProjectBtn.disabled = true;
  try {
    const data = await readProject(file);
    const name = importName(data.name, projects);
    if (data.layers.length) await importLayerFiles(name, data.layers, data.files);
    if (!nextProjectName(projects, name)) {
      if (data.layers.length) await deleteLayerFile(name);
      throw new Error('Nome progetto già presente. Riprova.');
    }
    projects.push(name);
    projectProfilesByProject[name] = data.profile;
    cadByProject[name] = data.layers;
    activeLayerByProject[name] = data.active;
    photoPointsByProject[name] = data.points;
    areasByProject[name] = data.areas;
    try { saveWorkspace(); }
    catch (error) {
      projects.pop();
      for (const map of [projectProfilesByProject, cadByProject, activeLayerByProject, photoPointsByProject, areasByProject]) delete map[name];
      saveWorkspace();
      if (data.layers.length) await deleteLayerFile(name);
      throw error;
    }
    renderProjects();
    projectSelect.value = name;
    projectSelect.dispatchEvent(new Event('change'));
  } catch (error) { window.alert('Importazione non riuscita: ' + error.message); }
  finally { importProjectBtn.disabled = false; }
});

newProjectBtn.addEventListener('click', () => {
  const name = nextProjectName(projects, window.prompt('Nome del nuovo progetto:', ''));
  if (!name) return;
  projects.push(name);
  projectProfilesByProject[name] = normalizeWorkProfile();
  saveWorkspace();
  renderProjects();
  projectSelect.value = name;
  updateProjectUi();
});

syncWorkspaceBtn.addEventListener('click', syncWorkspace);

projectProfile.addEventListener('change', () => {
  const project = projectSelect.value;
  if (!project) return;
  projectProfilesByProject[project] = normalizeWorkProfile({ type: projectProfile.value });
  saveWorkspace();
  updateProjectUi();
});

renameProjectBtn.addEventListener('click', async () => {
  const current = projectSelect.value;
  if (uploadingProjectCounts.has(current) || [...queuedCaptures.values()].some(item => item.context.project === current)) { window.alert('Attendi il completamento degli invii prima di rinominare il progetto.'); return; }
  const name = nextProjectName(projects.filter(project => project !== current), window.prompt('Nuovo nome progetto:', current) || '');
  if (!name) return;
  try {
    if (projectLayers(current).length) await moveLayerFile(current, name);
  } catch (error) {
    window.alert(`Impossibile rinominare il layer: ${error.message}`);
    return;
  }
  projects = projects.map(project => project === current ? name : project);
  projectProfilesByProject[name] = projectProfilesByProject[current]; delete projectProfilesByProject[current];
  if (cadByProject[current]) { cadByProject[name] = cadByProject[current]; delete cadByProject[current]; }
  if (activeLayerByProject[current]) { activeLayerByProject[name] = activeLayerByProject[current]; delete activeLayerByProject[current]; }
  if (photoPointsByProject[current]) { photoPointsByProject[name] = photoPointsByProject[current]; delete photoPointsByProject[current]; }
  if (areasByProject[current]) { areasByProject[name] = areasByProject[current]; delete areasByProject[current]; }
  saveWorkspace();
  renderProjects();
  projectSelect.value = name;
  updateProjectUi();
});

deleteProjectBtn.addEventListener('click', async () => {
  const current = projectSelect.value;
  if (uploadingProjectCounts.has(current) || [...queuedCaptures.values()].some(item => item.context.project === current)) { window.alert('Attendi il completamento degli invii prima di eliminare il progetto.'); return; }
  if (!current || !window.confirm(`Eliminare il progetto “${current}”?`)) return;
  try { await deleteLayerFile(current); } catch (error) { window.alert(`Impossibile eliminare i layer: ${error.message}`); return; }
  projects = projects.filter(project => project !== current);
  delete projectProfilesByProject[current];
  projectLayers(current).forEach(layer => revokeLayerImage(cadDrawingByLayer[layer.id]));
  delete cadByProject[current];
  delete activeLayerByProject[current];
  delete photoPointsByProject[current];
  delete areasByProject[current];
  saveWorkspace();
  renderProjects();
});

uploadCadBtn.addEventListener('click', () => cadFile.click());
cadFile.addEventListener('change', async () => {
  const file = cadFile.files?.[0];
  const error = layerValidationError(file);
  if (error) { if (file) window.alert(error); cadFile.value = ''; return; }
  const project = projectSelect.value;
  if (!project) { cadFile.value = ''; return; }
  const previousLayers = projectLayers(project);
  const hadLayers = previousLayers.length > 0;
  const layerId = crypto.randomUUID();
  let drawing = null;
  try {
    const kind = layerFileKind(file);
    drawing = await createLayerDrawing(file, file.name, kind);
    await saveLayerFile(project, file, layerId);
    const layer = { id: layerId, name: file.name, size: file.size, kind };
    (cadByProject[project] ||= []).push(layer);
    if (!hadLayers) {
      for (const point of projectPoints()) if (!point.layerId) point.layerId = layerId;
    }
    if (drawing) cadDrawingByLayer[layerId] = drawing;
    activeLayerByProject[project] = layerId;
    selectedPhotoPointId = null;
    saveWorkspace();
    updateProjectUi();
  } catch (uploadError) {
    if (!cadDrawingByLayer[layerId]) revokeLayerImage(drawing);
    window.alert(uploadError.message);
  } finally {
    cadFile.value = '';
  }
});

deleteCadBtn.addEventListener('click', async () => {
  const project = projectSelect.value;
  const layer = activeProjectLayer(project);
  if (!project || !layer || !window.confirm(`Rimuovere il layer “${layer.name}” dal progetto?`)) return;
  try { await deleteLayerFile(project, layer.id); } catch (error) { window.alert(error.message); return; }
  revokeLayerImage(cadDrawingByLayer[layer.id]);
  delete cadDrawingByLayer[layer.id];
  cadByProject[project] = projectLayers(project).filter(item => item.id !== layer.id);
  activeLayerByProject[project] = cadByProject[project][0]?.id || '';
  if (selectedPhotoPointId && projectPoints().find(point => point.id === selectedPhotoPointId)?.layerId === layer.id) selectedPhotoPointId = null;
  pendingPhotoPoint = null;
  addingPhotoPoint = false;
  addPhotoPointBtn.classList.remove('active');
  saveWorkspace();
  updateProjectUi();
});

addPhotoPointBtn.addEventListener('click', () => { pendingPhotoPoint = null; addingPhotoPoint = !addingPhotoPoint; addPhotoPointBtn.classList.toggle('active', addingPhotoPoint); renderCad(); });
photoPointNameForm.addEventListener('submit', event => {
  event.preventDefault();
  if (!pendingPhotoPoint || pendingPhotoPoint.project !== projectSelect.value) return;
  const points = projectPoints();
  const isMaradona = normalizeWorkProfile(projectProfilesByProject[projectSelect.value]).type === MARADONA_WORK_PROFILE;
  const location = isMaradona ? normalizeMaradonaLocation({ tower: maradonaTower.value, face: maradonaFace.value, node: maradonaNode.value }) : null;
  if (isMaradona && !location) {
    window.alert('Inserisci traliccio da 1 a 28, faccia da A a D e nodo da 1 a 100.');
    return;
  }
  const name = nextPhotoPointName(points, isMaradona ? maradonaPointName(location) : photoPointName.value);
  if (!name) {
    if (isMaradona) {
      window.alert('Questo nodo è già presente nel progetto.');
      return;
    }
    photoPointName.setCustomValidity('Inserisci un nome univoco per il punto foto.');
    photoPointName.reportValidity();
    return;
  }
  photoPointName.setCustomValidity('');
  const photoPoint = createPhotoPoint(points, pendingPhotoPoint.x, pendingPhotoPoint.y, name, location);
  photoPoint.layerId = pendingPhotoPoint.layerId;
  (photoPointsByProject[pendingPhotoPoint.project] ||= []).push(photoPoint);
  linkPhotoPointsToAreas(photoPointsByProject[pendingPhotoPoint.project], areasByProject[pendingPhotoPoint.project] ||= []);
  areaSelect.value = photoPoint.areaId;
  selectedPhotoPointId = photoPoint.id;
  pendingPhotoPoint = null;
  saveWorkspace();
  renderAreas();
  publishActiveArea();
});
photoPointName.addEventListener('input', () => photoPointName.setCustomValidity(''));
cancelPhotoPointBtn.addEventListener('click', () => { pendingPhotoPoint = null; renderCad(); });
zoomInCadBtn.addEventListener('click', () => changeCadZoom(.75));
zoomOutCadBtn.addEventListener('click', () => changeCadZoom(1.25));
resetCadViewBtn.addEventListener('click', () => {
  cadView = cadBounds && { ...cadBounds };
  const drawing = cadDrawingByLayer[activeProjectLayer()?.id];
  if (drawing) drawing.view = cadView;
  renderCad();
});
renderHelp();
loadWorkspace();
config = await loadConfig();
setStatus(statusEl, 'Crea un punto foto', 'warn');
