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
const sharePanel = dialog.querySelector('#nightLightShare');
const recipientField = dialog.querySelector('#nightLightRecipient');
const audienceGroup = dialog.querySelector('#nightLightAudience');
const draftButton = dialog.querySelector('#nightLightDraft');
const copyButton = dialog.querySelector('#nightLightCopy');
const copyStatus = dialog.querySelector('#nightLightCopyStatus');
const noteWrap = dialog.querySelector('#nightLightNoteWrap');
const noteField = dialog.querySelector('#nightLightNote');
let revision = 0;

function formatModelLabel(model) {
  return model ? model.replace(/^gemini-/, 'Gemini ').replace(/-flash-lite$/, ' Flash-Lite').replace(/-flash$/, ' Flash') : '';
}

function skyLevel(radiance) {
  if (radiance == null) return null;
  if (radiance < 1) return 'naturally dark';
  if (radiance < 5) return 'about as bright as a typical suburb';
  if (radiance < 25) return 'as bright as a typical urban area';
  return 'in the bright-city range';
}

function buildFallbackNote(data, label, recipient) {
  const s = data.sources || {};
  const level = skyLevel(data.radiance);
  const mapBits = [];
  if (typeof s.shopsAndStorefronts === 'number') mapBits.push(`${s.shopsAndStorefronts} shops and storefronts`);
  if (typeof s.parking === 'number') mapBits.push(`${s.parking} parking areas`);
  if (typeof s.parksAndRecreation === 'number') mapBits.push(`${s.parksAndRecreation} parks and beaches`);
  const radianceLine = data.radiance == null
    ? 'Satellite brightness data was unavailable for this spot.'
    : `December 2025 satellite data puts our night sky at ${data.radiance.toFixed(1)} nW/cm²/sr, which is ${level}.`;
  const listText = mapBits.length > 1 ? mapBits.slice(0, -1).join(', ') + ', and ' + mapBits[mapBits.length - 1] : mapBits[0];
  const mapLine = mapBits.length
    ? `OpenStreetMap shows ${listText} within about 1.3 km. Those are the places where lighting choices matter most.`
    : '';
  const localNames = (data.wildlife?.species || []).slice(0, 3).map(sp => sp.name).filter(Boolean);
  const wildlifeLine = localNames.length
    ? `iNaturalist Research-Grade records also document ${data.wildlife.totalSpecies ? data.wildlife.totalSpecies.toLocaleString() + ' wildlife species' : 'local wildlife'} within 5 km — including ${localNames.join(', ')} — that rely on darker night skies for migration, foraging, or navigation.`
    : '';
  return [
    `Hello (${recipient}),`,
    '',
    `I looked up the night-light readings for ${label} using Noctimals. ${radianceLine}`,
    mapLine,
    wildlifeLine,
    '',
    'Small changes add up: aiming outdoor lights downward, adding full-cutoff shields or low path bollards, choosing warm or amber bulbs, and using timers keep paths safe while bringing back the stars and protecting local nocturnal wildlife.',
    '',
    'You can explore the data and test dark-sky changes in 3D at https://noctimals-csc.vercel.app/',
    '',
    'Would you be open to talking about one simple lighting step we could try together?',
  ].filter((line, i, arr) => !(line === '' && arr[i - 1] === '')).join('\n');
}

function hideShare() {
  if (!sharePanel) return;
  sharePanel.hidden = true;
  noteWrap.hidden = true;
  copyButton.hidden = true;
  noteField.value = '';
  copyStatus.textContent = '';
  draftButton.disabled = false;
}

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
  hideShare();
  status.textContent = message;
  return revision;
}

function radiancePosition(radiance) {
  // Log scale from 0.2 to 150 nW/cm^2/sr mapped to 0%..100%
  const clamped = Math.max(0.2, Math.min(150, radiance));
  const pos = (Math.log10(clamped) - Math.log10(0.2)) / (Math.log10(150) - Math.log10(0.2));
  return Math.max(2, Math.min(98, pos * 100));
}

function renderAnswer(text, modelLabel) {
  explanation.replaceChildren();
  const body = document.createElement('div');
  const parts = String(text).split(/(\*\*[^*]+\*\*)/g);
  for (const part of parts) {
    if (part.startsWith('**') && part.endsWith('**') && part.length > 4) {
      const strong = document.createElement('strong');
      strong.textContent = part.slice(2, -2);
      body.append(strong);
    } else if (part) {
      body.append(document.createTextNode(part));
    }
  }
  explanation.append(body);
  if (modelLabel) {
    const tag = document.createElement('span');
    tag.className = 'nl-model-tag';
    tag.textContent = 'Answered by ' + modelLabel;
    explanation.append(tag);
  }
}

async function showReport(place) {
  const current = resetReport('Checking satellite, terrain, and map data…');
  try {
    const data = await request({lat:place.lat,lon:place.lon});
    if (revision !== current) return;
    status.textContent = place.label;

    const radBlock = document.createElement('div');
    radBlock.className = 'nl-radiance-block';
    const radTop = document.createElement('div');
    radTop.className = 'nl-radiance-top';
    const radHeading = document.createElement('span');
    radHeading.className = 'nl-radiance-heading';
    radHeading.textContent = 'December 2025 satellite radiance';
    const radReading = document.createElement('div');
    radReading.className = 'nl-radiance-reading';
    const radNum = document.createElement('strong');
    radNum.className = 'nl-radiance-num';
    radNum.textContent = data.radiance == null ? 'Unavailable' : data.radiance.toFixed(2);
    const radUnit = document.createElement('span');
    radUnit.className = 'nl-radiance-unit';
    radUnit.textContent = data.radiance == null ? '' : 'nW/cm²/sr';
    radReading.append(radNum, radUnit);
    radTop.append(radHeading, radReading);
    radBlock.append(radTop);

    if (data.radiance != null) {
      const scaleWrap = document.createElement('div');
      scaleWrap.className = 'nl-scale-wrap';
      const track = document.createElement('div');
      track.className = 'nl-scale-track';
      track.setAttribute('aria-hidden', 'true');
      const pin = document.createElement('span');
      pin.className = 'nl-scale-pin';
      pin.style.left = radiancePosition(data.radiance).toFixed(1) + '%';
      track.append(pin);
      const ticks = document.createElement('div');
      ticks.className = 'nl-scale-ticks';
      for (const label of ['Dark (< 1)', 'Suburban (~5)', 'Urban (~25)', 'Bright city (80+)']) {
        const span = document.createElement('span');
        span.textContent = label;
        ticks.append(span);
      }
      scaleWrap.append(track, ticks);
      radBlock.append(scaleWrap);
    }

    const terrainRow = document.createElement('div');
    terrainRow.className = 'nl-terrain-row';
    const elevItem = document.createElement('span');
    elevItem.append('Elevation: ', Object.assign(document.createElement('strong'), { textContent: data.elevation == null ? 'Unavailable' : data.elevation + ' m' }));
    const reliefItem = document.createElement('span');
    reliefItem.append('Height range (5 nearby samples): ', Object.assign(document.createElement('strong'), { textContent: data.relief == null ? 'Unavailable' : data.relief + ' m' }));
    terrainRow.append(elevItem, reliefItem);
    radBlock.append(terrainRow);

    const sourcesWrap = document.createElement('div');
    sourcesWrap.className = 'nl-sources-wrap';
    const sourcesTitle = document.createElement('p');
    sourcesTitle.className = 'nl-section-label';
    sourcesTitle.textContent = 'Nearby mapped features';
    const sourcesSub = document.createElement('p');
    sourcesSub.className = 'nl-section-sub';
    sourcesSub.textContent = 'OpenStreetMap tags within a ~1.3 km window (incomplete coverage).';
    const cards = document.createElement('div');
    cards.className = 'nl-sources-cards';
    const icons = {
      building: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M3 21h18M5 21V7l8-4v18M19 21V11l-6-3M9 9v.01M9 13v.01M9 17v.01"/></svg>',
      shop: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M3 9l1-5h16l1 5M4 9h16v11H4zM9 20v-6h6v6"/></svg>',
      parking: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="3" width="18" height="18" rx="3"/><path d="M9 17V7h4a3 3 0 0 1 0 6H9"/></svg>',
      park: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M12 21v-6M7 15h10l-3-5h2l-4-6-4 6h2l-3 5Z"/></svg>',
      road: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M6 20 9 4M18 20l-3-16M12 6v2M12 11v2M12 16v2"/></svg>',
      lamp: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M9 21h6M12 21V5a2 2 0 0 1 2-2h4"/><path d="M16 7h4l-1-3h-2z"/></svg>',
    };
    const items = [
      ['Buildings', data.sources?.buildings, icons.building, null],
      ['Shops & commercial', data.sources?.shopsAndStorefronts, icons.shop, null],
      ['Parking areas', data.sources?.parking, icons.parking, null],
      ['Parks & beaches', data.sources?.parksAndRecreation, icons.park, null],
      ['Lit roads & paths', data.sources?.litPathsOrRoads, icons.road, null],
      ['Mapped lamps', data.sources?.mappedLamps, icons.lamp, "0 means volunteers haven't tagged individual streetlights in OpenStreetMap here yet — not that there are no streetlights."],
    ];
    for (const [label, count, svg, tip] of items) {
      const card = document.createElement('div');
      card.className = 'nl-source-card';
      if (typeof count === 'number' && count > 0) card.dataset.nonzero = 'true';
      if (tip) {
        card.dataset.tip = tip;
        card.setAttribute('aria-label', `${label}: ${tip}`);
        card.tabIndex = 0;
      }
      const top = document.createElement('div');
      top.className = 'nl-source-card-top';
      const iconWrap = document.createElement('span');
      iconWrap.className = 'nl-source-icon';
      iconWrap.setAttribute('aria-hidden', 'true');
      iconWrap.innerHTML = svg;
      const num = document.createElement('strong');
      num.textContent = typeof count === 'number' ? count.toLocaleString() : '—';
      top.append(iconWrap, num);
      const name = document.createElement('span');
      name.className = 'nl-source-card-label';
      name.append(label);
      if (tip) {
        const hint = document.createElement('span');
        hint.className = 'nl-source-hint';
        hint.setAttribute('aria-hidden', 'true');
        hint.textContent = '?';
        name.append(hint);
      }
      card.append(top, name);
      cards.append(card);
    }
    sourcesWrap.append(sourcesTitle, sourcesSub, cards);
    results.append(radBlock, sourcesWrap);

    if (data.wildlife?.species?.length) {
      const groupLabels = { Aves: 'Bird', Mammalia: 'Mammal', Insecta: 'Insect', Reptilia: 'Reptile', Amphibia: 'Amphibian' };
      const wildWrap = document.createElement('div');
      wildWrap.className = 'nl-wildlife-wrap';
      const wildTitle = document.createElement('p');
      wildTitle.className = 'nl-section-label';
      wildTitle.textContent = 'Local wildlife observed nearby';
      const wildSub = document.createElement('p');
      wildSub.className = 'nl-section-sub';
      wildSub.textContent = `${data.wildlife.totalSpecies.toLocaleString()} bird, mammal, insect, reptile & amphibian species recorded within ${data.wildlife.radiusKm} km (iNaturalist Research-Grade).`;
      const wildGrid = document.createElement('div');
      wildGrid.className = 'nl-wildlife-grid';
      for (const sp of data.wildlife.species) {
        const card = document.createElement('a');
        card.className = 'nl-wildlife-card';
        card.href = sp.url;
        card.target = '_blank';
        card.rel = 'noopener';
        if (sp.photo) {
          const img = document.createElement('img');
          img.src = sp.photo;
          img.alt = sp.name;
          img.loading = 'lazy';
          card.append(img);
        }
        const meta = document.createElement('div');
        meta.className = 'nl-wildlife-meta';
        const nm = document.createElement('strong');
        nm.textContent = sp.name;
        const sci = document.createElement('span');
        sci.className = 'nl-wildlife-sci';
        sci.textContent = sp.scientificName;
        const stats = document.createElement('span');
        stats.className = 'nl-wildlife-count';
        const grp = groupLabels[sp.group] || sp.group || 'Wildlife';
        stats.textContent = `${grp} · ${sp.count.toLocaleString()} obs.`;
        meta.append(nm, sci, stats);
        card.append(meta);
        wildGrid.append(card);
      }
      wildWrap.append(wildTitle, wildSub, wildGrid);
      results.append(wildWrap);
    }

    sharePanel.hidden = false;
    const runDraft = async () => {
      const recipient = (recipientField.value || '').trim() || 'my neighbors';
      recipientField.value = recipient;
      const apiKey = keyField.value.trim();
      draftButton.disabled = true;
      copyStatus.textContent = `Drafting a note for ${recipient} with Gemini…`;
      try {
        if (!apiKey && !data.aiEnabled) throw new Error('no-key');
        const { note, model } = await request({
          action: 'community-note',
          apiKey,
          recipient,
          placeLabel: place.label,
          radiance: data.radiance,
          elevation: data.elevation,
          relief: data.relief,
          sources: data.sources,
          wildlife: data.wildlife,
        });
        if (revision !== current) return;
        noteField.value = note || buildFallbackNote(data, place.label, recipient);
        noteWrap.hidden = false;
        copyButton.hidden = false;
        const label = formatModelLabel(model);
        copyStatus.textContent = label ? `Drafted by ${label} — edit anything you like, then copy.` : 'Draft ready — edit anything you like, then copy.';
      } catch {
        if (revision !== current) return;
        noteField.value = buildFallbackNote(data, place.label, recipient);
        noteWrap.hidden = false;
        copyButton.hidden = false;
        copyStatus.textContent = 'Gemini was busy, so a quick grounded starter note was filled in — edit and copy.';
      } finally {
        if (revision === current) draftButton.disabled = false;
      }
    };
    draftButton.onclick = runDraft;
    recipientField.onkeydown = event => {
      if (event.key === 'Enter') {
        event.preventDefault();
        runDraft();
      }
    };
    for (const btn of audienceGroup.querySelectorAll('button')) {
      btn.onclick = () => {
        recipientField.value = btn.dataset.recipient;
        runDraft();
      };
    }
    copyButton.onclick = async () => {
      try {
        await navigator.clipboard.writeText(noteField.value);
        copyStatus.textContent = 'Copied! Paste it into an email, group chat, or flyer.';
      } catch {
        noteField.focus();
        noteField.select();
        copyStatus.textContent = 'Press Ctrl+C (or Cmd+C) to copy the selected note.';
      }
    };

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
        const {explanation:answer,model} = await request({action:'explain',apiKey,radiance:data.radiance,elevation:data.elevation,relief:data.relief,sources:data.sources,wildlife:data.wildlife});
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
