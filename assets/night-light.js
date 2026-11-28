const dialog = document.getElementById('nightLightReport');
const form = dialog.querySelector('form');
const status = dialog.querySelector('.nl-status');
const places = dialog.querySelector('#nightLightPlaces');
const results = dialog.querySelector('#nightLightResults');
const ai = dialog.querySelector('#nightLightExplain');
const aiPanel = dialog.querySelector('#nightLightAI');
const keyDetails = dialog.querySelector('#nightLightKeyDetails');
const keyField = dialog.querySelector('#nightLightKey');
const explanation = dialog.querySelector('#nightLightAnswer');
let revision = 0;

async function request(payload) {
  const response = await fetch('/api/night-light', {
    method:'POST', headers:{'Content-Type':'application/json'}, body:JSON.stringify(payload),
    signal:AbortSignal.timeout(28000),
  });
  const data = await response.json();
  if (!response.ok) throw new Error(data.error || 'Request failed');
  return data;
}

function resetReport(message) {
  revision++;
  places.replaceChildren();
  results.replaceChildren();
  explanation.replaceChildren();
  aiPanel.hidden = true;
  ai.disabled = false;
  status.textContent = message;
  return revision;
}

function radianceBadge(radiance) {
  if (radiance == null) return null;
  if (radiance >= 40) return { text: 'Very bright', cls: 'nl-badge nl-badge-high' };
  if (radiance >= 10) return { text: 'Moderate glow', cls: 'nl-badge nl-badge-med' };
  return { text: 'Darker sky', cls: 'nl-badge nl-badge-low' };
}

function createKpi(label, value, unit, badge) {
  const card = document.createElement('div');
  card.className = 'nl-kpi';
  const lbl = document.createElement('span');
  lbl.className = 'nl-kpi-label';
  lbl.textContent = label;
  const val = document.createElement('strong');
  val.className = 'nl-kpi-value';
  val.textContent = value;
  const sub = document.createElement('span');
  sub.className = 'nl-kpi-unit';
  sub.textContent = unit;
  card.append(lbl, val, sub);
  if (badge) {
    const tag = document.createElement('span');
    tag.className = badge.cls;
    tag.textContent = badge.text;
    card.append(tag);
  }
  return card;
}

function renderAnswer(text, modelLabel) {
  explanation.replaceChildren();
  const body = document.createElement('div');
  body.textContent = text;
  explanation.append(body);
  if (modelLabel) {
    const tag = document.createElement('span');
    tag.className = 'nl-model-tag';
    tag.textContent = 'Explained with ' + modelLabel;
    explanation.append(tag);
  }
}

async function showReport(place) {
  const current = resetReport('Checking satellite, terrain, and map data…');
  try {
    const data = await request({lat:place.lat,lon:place.lon});
    if (revision !== current) return;
    status.textContent = place.label;

    const kpis = document.createElement('div');
    kpis.className = 'nl-kpis';
    kpis.append(
      createKpi('Dec 2025 Radiance', data.radiance == null ? '—' : data.radiance.toFixed(2), 'nW/cm²/sr · ~500 m', radianceBadge(data.radiance)),
      createKpi('Surface Elevation', data.elevation == null ? '—' : data.elevation + ' m', 'Model estimate'),
      createKpi('Height Range', data.relief == null ? '—' : data.relief + ' m', '5 nearby samples')
    );

    const sourcesWrap = document.createElement('div');
    sourcesWrap.className = 'nl-sources-wrap';
    const sourcesTitle = document.createElement('p');
    sourcesTitle.className = 'nl-section-label';
    sourcesTitle.textContent = 'Nearby OpenStreetMap features (~1.3 km window)';
    const grid = document.createElement('div');
    grid.className = 'nl-sources-grid';
    const items = [
      ['Mapped street lamps', data.sources?.mappedLamps],
      ['Other light sources', data.sources?.mappedLighting],
      ['Lit outdoor recreation', data.sources?.litRecreation],
      ['Parking areas', data.sources?.parking],
      ['Commercial / industrial', data.sources?.commercialOrIndustrial],
    ];
    for (const [label, count] of items) {
      const tile = document.createElement('div');
      tile.className = 'nl-source-tile';
      if (typeof count === 'number' && count > 0) tile.dataset.nonzero = 'true';
      const name = document.createElement('span');
      name.textContent = label;
      const num = document.createElement('strong');
      num.textContent = count ?? '—';
      tile.append(name, num);
      grid.append(tile);
    }
    sourcesWrap.append(sourcesTitle, grid);
    results.append(kpis, sourcesWrap);

    aiPanel.hidden = false;
    keyField.placeholder = data.aiEnabled ? 'Optional (site key active)' : 'Paste your Gemini API key';
    if (keyDetails) keyDetails.open = !data.aiEnabled;
    let cachedAnswer = null;
    ai.onclick = async () => {
      if (cachedAnswer) { renderAnswer(cachedAnswer.text, cachedAnswer.modelLabel); return; }
      const apiKey = keyField.value.trim();
      if (!apiKey && !data.aiEnabled) {
        if (keyDetails) keyDetails.open = true;
        explanation.textContent = 'Enter your Gemini API key to continue.';
        keyField.focus();
        return;
      }
      ai.disabled = true;
      explanation.textContent = 'Interpreting the area readings…';
      const waitingNote = setTimeout(() => {
        if (revision === current) explanation.textContent = 'Gemini is taking longer than usual. Your readings are ready above.';
      }, 5000);
      try {
        const {explanation:answer,model} = await request({action:'explain',apiKey,radiance:data.radiance,elevation:data.elevation,relief:data.relief,sources:data.sources});
        if (revision === current) {
          const modelLabel = model ? model.replace(/^gemini-/, 'Gemini ').replace(/-flash-lite$/, ' Flash-Lite').replace(/-flash$/, ' Flash') : '';
          if (answer) {
            cachedAnswer = { text: answer, modelLabel };
            renderAnswer(answer, modelLabel);
          } else {
            explanation.textContent = 'AI explanation unavailable. Your readings are ready above.';
          }
        }
      } catch (error) {
        if (revision === current) explanation.textContent = error.name === 'TimeoutError' ? 'Gemini took too long. Your readings are still available above. Try again.' : (error.message || 'Gemini could not respond. Your readings are still available above.');
      } finally {
        clearTimeout(waitingNote);
        if (revision === current) ai.disabled = false;
      }
    };
  } catch {
    if (revision === current) status.textContent = 'The report could not load. Try again in a moment.';
  }
}

document.getElementById('openNightLight').onclick = () => dialog.showModal();
document.getElementById('closeNightLight').onclick = () => dialog.close();
document.getElementById('nightLightRockaway').onclick = () => showReport({lat:40.5829,lon:-73.8175,label:'Beach 97th Street, Rockaway'});
dialog.addEventListener('close', () => {
  keyField.value = '';
  resetReport('');
});
form.onsubmit = async event => {
  event.preventDefault();
  const query = new FormData(form).get('place').trim();
  if (query.length < 2) return;
  const current = resetReport('Looking up locations…');
  try {
    const {places:matches}=await request({query});
    if (revision !== current) return;
    status.textContent = matches.length ? 'Choose a match.' : 'No places found. Try a nearby landmark or city.';
    for (const place of matches) {
      const button = document.createElement('button');
      button.type = 'button';
      button.textContent = place.label;
      button.onclick = () => showReport(place);
      places.append(button);
    }
  } catch {
    if (revision === current) status.textContent = 'Location lookup is unavailable. Try again or use the Rockaway example.';
  }
};
