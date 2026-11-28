const dialog = document.getElementById('nightLightReport');
const form = dialog.querySelector('form');
const status = dialog.querySelector('[role=status]');
const places = dialog.querySelector('#nightLightPlaces');
const results = dialog.querySelector('#nightLightResults');
const ai = dialog.querySelector('#nightLightExplain');
const aiPanel = dialog.querySelector('#nightLightAI');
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
  explanation.textContent = '';
  aiPanel.hidden = true;
  ai.disabled = false;
  status.textContent = message;
  return revision;
}

function addMetric(label, value) {
  const title = document.createElement('dt');
  const reading = document.createElement('dd');
  title.textContent = label;
  reading.textContent = value ?? 'Unavailable';
  results.append(title,reading);
}

async function showReport(place) {
  const current = resetReport('Checking satellite, terrain, and map data…');
  try {
    const data = await request({lat:place.lat,lon:place.lon});
    if (revision !== current) return;
    status.textContent = place.label;
    addMetric('December 2025 satellite radiance',data.radiance == null ? null : data.radiance.toFixed(2)+' nW/cm²/sr');
    addMetric('Surface elevation',data.elevation == null ? null : data.elevation+' m');
    addMetric('Surface height range · 5 nearby samples',data.relief == null ? null : data.relief+' m');
    addMetric('Mapped street lamps',data.sources?.mappedLamps);
    addMetric('Other mapped light sources',data.sources?.mappedLighting);
    addMetric('Outdoor recreation tagged as lit',data.sources?.litRecreation);
    addMetric('Parking areas · possible contributors',data.sources?.parking);
    addMetric('Commercial or industrial zones · possible contributors',data.sources?.commercialOrIndustrial);
    aiPanel.hidden = false;
    keyField.placeholder = data.aiEnabled ? "Optional if using the site key" : "";
    let cachedAnswer = '';
    ai.onclick = async () => {
      if (cachedAnswer) { explanation.textContent = cachedAnswer; return; }
      const apiKey = keyField.value.trim();
      if (!apiKey && !data.aiEnabled) {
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
          cachedAnswer = answer ? answer + (modelLabel ? '\n\nExplained with ' + modelLabel + '.' : '') : '';
          explanation.textContent = cachedAnswer || 'AI explanation unavailable. Your readings are ready above.';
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
