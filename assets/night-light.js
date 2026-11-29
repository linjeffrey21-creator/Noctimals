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
    : `December 2025 satellite data puts our night sky at ${data.radiance.toFixed(1)} nW/cm²/sr (${data.bortle ? `Bortle ${data.bortle.class} — ${data.bortle.label.toLowerCase()}, hiding roughly ${data.bortle.hiddenPct}% of naked-eye stars` : level}).`;
  const listText = mapBits.length > 1 ? mapBits.slice(0, -1).join(', ') + ', and ' + mapBits[mapBits.length - 1] : mapBits[0];
  const placeNames = (data.nearbyPlaces || []).slice(0, 3).map(p => p.name).filter(Boolean);
  const mapLine = mapBits.length
    ? `OpenStreetMap shows ${listText} within about 1.3 km${placeNames.length ? ` (including ${placeNames.join(', ')})` : ''}. Those are the places where lighting choices matter most.`
    : '';
  const localNames = (data.wildlife?.species || []).slice(0, 3).map(sp => sp.name).filter(Boolean);
  const wildlifeLine = localNames.length
    ? `iNaturalist Research-Grade records also document ${data.wildlife.totalSpecies ? data.wildlife.totalSpecies.toLocaleString() + ' wildlife species' : 'local wildlife'} within 5 km — including ${localNames.join(', ')} — that rely on darker night skies for migration, foraging, or navigation.`
    : '';
  return [
    `Hello (${recipient}),`,
    '',
    `I was looking at recent night-sky data for ${label}. ${radianceLine}`,
    mapLine,
    wildlifeLine,
    '',
    'Small changes add up: aiming outdoor lights downward, adding full-cutoff shields or low path bollards, choosing warm or amber bulbs, and using timers keep paths safe while bringing back the stars and protecting our local nocturnal wildlife.',
    '',
    'Would you be open to talking about one simple lighting step we could try together in our neighborhood?',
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

function buildStarfieldSvg(visibleStars, bortleClass, isNatural) {
  const ns = 'http://www.w3.org/2000/svg';
  const W = 260, H = 82;
  const svg = document.createElementNS(ns, 'svg');
  svg.setAttribute('viewBox', `0 0 ${W} ${H}`);
  svg.setAttribute('aria-hidden', 'true');
  svg.classList.add('nl-starfield-svg');
  const uid = (isNatural ? 'nat' : 'loc') + Math.random().toString(36).slice(2, 7);
  const defs = document.createElementNS(ns, 'defs');

  // Multi-stop night sky gradient
  const skyGrad = document.createElementNS(ns, 'linearGradient');
  skyGrad.setAttribute('id', `sky-${uid}`);
  skyGrad.setAttribute('x1', '0'); skyGrad.setAttribute('y1', '0');
  skyGrad.setAttribute('x2', '0'); skyGrad.setAttribute('y2', '1');
  const stops = isNatural
    ? [['0%', '#040713'], ['55%', '#091227'], ['86%', '#11203d'], ['100%', '#182b4a']]
    : bortleClass >= 8
      ? [['0%', '#1b2033'], ['50%', '#323041'], ['82%', '#584745'], ['100%', '#7a5d4b']]
      : bortleClass >= 6
        ? [['0%', '#12182b'], ['55%', '#26283c'], ['85%', '#473d44'], ['100%', '#624d47']]
        : bortleClass >= 4
          ? [['0%', '#0a1022'], ['58%', '#172038'], ['88%', '#2c3147'], ['100%', '#3e3d4c']]
          : [['0%', '#050918'], ['58%', '#0c162e'], ['88%', '#162542'], ['100%', '#1e304e']];
  for (const [offset, color] of stops) {
    const s = document.createElementNS(ns, 'stop');
    s.setAttribute('offset', offset); s.setAttribute('stop-color', color);
    skyGrad.append(s);
  }
  defs.append(skyGrad);

  // Soft Gaussian blur filter for Milky Way nebula & star halos
  const mwBlur = document.createElementNS(ns, 'filter');
  mwBlur.setAttribute('id', `mw-${uid}`);
  mwBlur.setAttribute('x', '-20%'); mwBlur.setAttribute('y', '-40%');
  mwBlur.setAttribute('width', '140%'); mwBlur.setAttribute('height', '180%');
  const gBlur = document.createElementNS(ns, 'feGaussianBlur');
  gBlur.setAttribute('stdDeviation', '5.5');
  mwBlur.append(gBlur);
  defs.append(mwBlur);

  // Horizon light-dome radial glow for polluted skies
  const domeGrad = document.createElementNS(ns, 'radialGradient');
  domeGrad.setAttribute('id', `dome-${uid}`);
  domeGrad.setAttribute('cx', '50%'); domeGrad.setAttribute('cy', '105%'); domeGrad.setAttribute('r', '75%');
  const domeColor = isNatural ? '#2c4c7a' : (bortleClass >= 7 ? '#ffbd7a' : '#d6a47a');
  const domeAlpha = isNatural ? '0.12' : (bortleClass >= 8 ? '0.42' : bortleClass >= 6 ? '0.28' : bortleClass >= 4 ? '0.16' : '0.10');
  for (const [off, op] of [['0%', domeAlpha], ['55%', (Number(domeAlpha) * 0.35).toFixed(2)], ['100%', '0']]) {
    const s = document.createElementNS(ns, 'stop');
    s.setAttribute('offset', off); s.setAttribute('stop-color', domeColor); s.setAttribute('stop-opacity', op);
    domeGrad.append(s);
  }
  defs.append(domeGrad);

  // Clip path so blurred nebula stays cleanly inside the rounded box
  const clip = document.createElementNS(ns, 'clipPath');
  clip.setAttribute('id', `clip-${uid}`);
  const clipRect = document.createElementNS(ns, 'rect');
  clipRect.setAttribute('width', String(W)); clipRect.setAttribute('height', String(H)); clipRect.setAttribute('rx', '4');
  clip.append(clipRect);
  defs.append(clip);
  svg.append(defs);

  const g = document.createElementNS(ns, 'g');
  g.setAttribute('clip-path', `url(#clip-${uid})`);

  // Base sky + horizon glow dome
  const bg = document.createElementNS(ns, 'rect');
  bg.setAttribute('width', String(W)); bg.setAttribute('height', String(H));
  bg.setAttribute('fill', `url(#sky-${uid})`);
  g.append(bg);

  const dome = document.createElementNS(ns, 'rect');
  dome.setAttribute('width', String(W)); dome.setAttribute('height', String(H));
  dome.setAttribute('fill', `url(#dome-${uid})`);
  g.append(dome);

  // Layered blurred Milky Way band (full on natural sky, faint on Bortle 1-4)
  const mwStrength = isNatural ? 1 : (bortleClass <= 2 ? 0.72 : bortleClass === 3 ? 0.45 : bortleClass === 4 ? 0.22 : 0);
  if (mwStrength > 0) {
    const mwGroup = document.createElementNS(ns, 'g');
    mwGroup.setAttribute('filter', `url(#mw-${uid})`);
    // Outer cool blue-indigo galactic haze
    const outer = document.createElementNS(ns, 'path');
    outer.setAttribute('d', 'M -15 72 Q 110 42 275 8 L 275 30 Q 115 62 -15 88 Z');
    outer.setAttribute('fill', '#9ab8ef');
    outer.setAttribute('fill-opacity', (0.20 * mwStrength).toFixed(2));
    mwGroup.append(outer);
    // Warm galactic core glow near lower-right/center
    const core = document.createElementNS(ns, 'ellipse');
    core.setAttribute('cx', '150'); core.setAttribute('cy', '36');
    core.setAttribute('rx', '62'); core.setAttribute('ry', '10');
    core.setAttribute('transform', 'rotate(-14 150 36)');
    core.setAttribute('fill', '#f0dec0');
    core.setAttribute('fill-opacity', (0.17 * mwStrength).toFixed(2));
    mwGroup.append(core);
    // Subtle dark cosmic dust rift along the center of the band
    const rift = document.createElementNS(ns, 'path');
    rift.setAttribute('d', 'M 25 65 Q 130 40 245 16');
    rift.setAttribute('stroke', '#060a18');
    rift.setAttribute('stroke-width', '4.5');
    rift.setAttribute('stroke-opacity', (0.38 * mwStrength).toFixed(2));
    rift.setAttribute('fill', 'none');
    mwGroup.append(rift);
    g.append(mwGroup);
  }

  // Deterministic star catalog sorted brightest-first so the exact same stars fade out as Bortle rises
  let seed = 8821;
  const rand = () => { seed = (seed * 16807) % 2147483647; return (seed - 1) / 2147483646; };
  const palette = ['#cfe2ff', '#eaf1ff', '#ffffff', '#fff6e3', '#ffe0b2'];
  const totalCatalog = 240;
  const stars = [];
  for (let i = 0; i < totalCatalog; i++) {
    // 35% of fainter stars cluster along the Milky Way band for authentic texture
    const alongBand = i > 28 && rand() < 0.36;
    const x = 4 + rand() * (W - 8);
    let y;
    if (alongBand) {
      const bandCenterY = 66 - (x / W) * 52;
      y = bandCenterY + (rand() + rand() - 1) * 14;
    } else {
      y = 3 + rand() * (H - 16);
    }
    if (y < 2 || y > H - 11) continue;
    // Lower index = brighter star
    const magRank = i / totalCatalog;
    const r = i < 5 ? 1.15 + rand() * 0.45
      : i < 24 ? 0.72 + rand() * 0.35
      : 0.32 + Math.pow(1 - magRank, 1.5) * 0.48;
    const alpha = i < 5 ? 0.96 : i < 24 ? 0.78 + rand() * 0.2 : 0.30 + (1 - magRank) * 0.55;
    const color = palette[Math.floor(rand() * palette.length)];
    stars.push({ x, y, r, alpha, color, hero: i < 4 });
  }

  const ratio = Math.max(0.018, visibleStars / 2500);
  const shownCount = isNatural ? stars.length : Math.max(4, Math.round(stars.length * Math.pow(ratio, 0.76)));
  for (let i = 0; i < shownCount; i++) {
    const st = stars[i];
    // Horizon extinction fades low stars in light-polluted skies
    const horizonFade = isNatural ? 1 : Math.max(0.28, 1 - Math.max(0, (st.y - 38) / 40) * 0.65);
    const op = Math.min(1, st.alpha * horizonFade * (isNatural ? 1 : 0.9));
    if (st.hero) {
      const halo = document.createElementNS(ns, 'circle');
      halo.setAttribute('cx', st.x.toFixed(1)); halo.setAttribute('cy', st.y.toFixed(1));
      halo.setAttribute('r', (st.r * 2.5).toFixed(2));
      halo.setAttribute('fill', st.color);
      halo.setAttribute('fill-opacity', (op * 0.22).toFixed(2));
      g.append(halo);
      // Tiny crisp 4-point glint on hero stars
      const glint = document.createElementNS(ns, 'path');
      const d = st.r * 2.7;
      glint.setAttribute('d', `M ${(st.x - d).toFixed(1)} ${st.y.toFixed(1)} L ${(st.x + d).toFixed(1)} ${st.y.toFixed(1)} M ${st.x.toFixed(1)} ${(st.y - d).toFixed(1)} L ${st.x.toFixed(1)} ${(st.y + d).toFixed(1)}`);
      glint.setAttribute('stroke', st.color);
      glint.setAttribute('stroke-width', '0.45');
      glint.setAttribute('stroke-opacity', (op * 0.55).toFixed(2));
      g.append(glint);
    }
    const dot = document.createElementNS(ns, 'circle');
    dot.setAttribute('cx', st.x.toFixed(1)); dot.setAttribute('cy', st.y.toFixed(1));
    dot.setAttribute('r', st.r.toFixed(2));
    dot.setAttribute('fill', st.color);
    dot.setAttribute('fill-opacity', op.toFixed(2));
    g.append(dot);
  }

  // Subtle dark coastal horizon & treeline silhouette to ground the view
  const silhouette = document.createElementNS(ns, 'path');
  silhouette.setAttribute('d', `M 0 ${H} L 0 ${H - 7} L 18 ${H - 8} L 24 ${H - 12} L 31 ${H - 8} L 54 ${H - 7} L 62 ${H - 10} L 70 ${H - 7} L 116 ${H - 6} L 128 ${H - 9} L 138 ${H - 7} L 176 ${H - 6} L 188 ${H - 11} L 198 ${H - 7} L 228 ${H - 8} L 236 ${H - 10} L 246 ${H - 7} L ${W} ${H - 7} L ${W} ${H} Z`);
  silhouette.setAttribute('fill', isNatural ? '#050811' : '#16141a');
  g.append(silhouette);

  svg.append(g);
  return svg;
}

function sleepGlareSummary(bortle, radiance) {
  if (!bortle || radiance == null) return null;
  if (bortle.class >= 7) {
    return {
      level: 'High evening glare',
      body: 'Bright unshielded streetlights shine into bedroom windows and suppress melatonin (AMA 2016). Shielded ≤2700K warm fixtures cut indoor glare while keeping sidewalks just as clear.',
    };
  }
  if (bortle.class >= 5) {
    return {
      level: 'Moderate suburban glare',
      body: 'Porch lamps and unshielded street poles add window spill after dusk. Warm bulbs (≤2700K), downward hoods, and motion timers protect neighborhood sleep.',
    };
  }
  return {
    level: 'Low glare',
    body: 'This area still keeps darker evenings that support healthy circadian rhythms. Shielding new outdoor fixtures helps preserve it.',
  };
}

function upwardWasteSummary(sources) {
  const mapped = sources && typeof sources.mappedLamps === 'number' ? sources.mappedLamps : 0;
  // U.S. DOE / DarkSky benchmark: ~30% of unshielded outdoor light spills upward (~45 kWh/yr & ~$7/yr per typical 150W-eq pole)
  if (mapped >= 5) {
    const kwh = Math.round(mapped * 45);
    const dollars = Math.round(mapped * 7.2);
    return {
      headline: `~${kwh.toLocaleString()} kWh/yr (~$${dollars.toLocaleString()}/yr)`,
      body: `Estimated upward-spilled energy across ${mapped.toLocaleString()} OpenStreetMap-mapped lamps if unshielded (DarkSky / U.S. DOE ~30% skyward-waste benchmark).`,
    };
  }
  return {
    headline: '~30% sent straight up',
    body: 'DarkSky / U.S. DOE estimates ~30% of unshielded outdoor light misses the ground (~450 kWh/yr wasted per 10 streetlights). Full-cutoff shields let neighborhoods dim bulbs safely.',
  };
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

    if (data.bortle) {
      const bortleRow = document.createElement('div');
      bortleRow.className = 'nl-bortle-row';
      const pill = document.createElement('span');
      pill.className = 'nl-bortle-pill';
      pill.textContent = `Bortle ${data.bortle.class} · ${data.bortle.label}`;
      const mw = document.createElement('span');
      mw.className = 'nl-bortle-meta';
      mw.append('Milky Way: ', Object.assign(document.createElement('strong'), { textContent: data.bortle.milkyWay }));
      bortleRow.append(pill, mw);
      radBlock.append(bortleRow);

      const skyCompare = document.createElement('div');
      skyCompare.className = 'nl-starfield-compare';
      const makePane = (titleText, subText, stars, isNatural) => {
        const pane = document.createElement('div');
        pane.className = 'nl-starfield-pane';
        pane.append(buildStarfieldSvg(stars, data.bortle.class, isNatural));
        const cap = document.createElement('div');
        cap.className = 'nl-starfield-cap';
        const strong = document.createElement('strong');
        strong.textContent = titleText;
        const sub = document.createElement('span');
        sub.textContent = subText;
        cap.append(strong, sub);
        pane.append(cap);
        return pane;
      };
      skyCompare.append(
        makePane('Your sky', `~${data.bortle.visibleStars.toLocaleString()} stars (${data.bortle.hiddenPct}% hidden)`, data.bortle.visibleStars, false),
        makePane('Natural dark sky', '~2,500 naked-eye stars', 2500, true),
      );
      radBlock.append(skyCompare);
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
    if (data.nearbyPlaces?.length) {
      const spotsRow = document.createElement('div');
      spotsRow.className = 'nl-nearby-places';
      const spotsLabel = document.createElement('span');
      spotsLabel.className = 'nl-nearby-label';
      spotsLabel.textContent = 'Nearby community spots:';
      spotsRow.append(spotsLabel);
      for (const spot of data.nearbyPlaces) {
        const chip = document.createElement('span');
        chip.className = 'nl-nearby-chip';
        chip.textContent = spot.name;
        chip.title = spot.kind;
        spotsRow.append(chip);
      }
      sourcesWrap.append(spotsRow);
    }

    let tonightWrap = null;
    if (data.tonight && (data.tonight.darkAfter || data.tonight.cloudCoverPct != null || data.tonight.moonName)) {
      tonightWrap = document.createElement('div');
      tonightWrap.className = 'nl-tonight-strip';
      const tHead = document.createElement('div');
      tHead.className = 'nl-tonight-head';
      const tTitle = document.createElement('span');
      tTitle.className = 'nl-section-label';
      tTitle.textContent = 'Tonight’s live sky window';
      const tVerdict = document.createElement('span');
      tVerdict.className = 'nl-tonight-verdict';
      const clearNight = data.tonight.cloudCoverPct != null && data.tonight.cloudCoverPct <= 35;
      tVerdict.textContent = data.tonight.cloudCoverPct == null
        ? 'Live moon phase & local dusk'
        : clearNight
          ? 'Good evening for a neighborhood dark-sky walk'
          : data.tonight.cloudCoverPct <= 65
            ? 'Partial breaks in the clouds tonight'
            : 'Overcast evening — clouds amplify local skyglow';
      tHead.append(tTitle, tVerdict);
      const tGrid = document.createElement('div');
      tGrid.className = 'nl-tonight-grid';
      const addTile = (label, value, sub) => {
        const tile = document.createElement('div');
        tile.className = 'nl-tonight-tile';
        const l = document.createElement('span');
        l.className = 'nl-tonight-label';
        l.textContent = label;
        const v = document.createElement('strong');
        v.textContent = value;
        tile.append(l, v);
        if (sub) {
          const s = document.createElement('span');
          s.className = 'nl-tonight-sub';
          s.textContent = sub;
          tile.append(s);
        }
        tGrid.append(tile);
      };
      addTile(
        'Evening clouds',
        data.tonight.cloudCoverPct == null ? 'Unavailable' : `${data.tonight.cloudCoverPct}%`,
        data.tonight.skyCondition || 'Open-Meteo forecast',
      );
      addTile(
        'True dark begins',
        data.tonight.darkAfter ? `After ${data.tonight.darkAfter}` : 'After dusk',
        data.tonight.sunset ? `Sunset ${data.tonight.sunset}` : 'Local time',
      );
      addTile(
        'Moon tonight',
        data.tonight.moonName || '—',
        data.tonight.moonIllumination != null ? `${data.tonight.moonIllumination}% illuminated` : '',
      );
      tonightWrap.append(tHead, tGrid);
    }

    results.append(radBlock);
    if (tonightWrap) results.append(tonightWrap);
    results.append(sourcesWrap);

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
        if (sp.threatened) {
          const badge = document.createElement('span');
          badge.className = 'nl-wildlife-badge';
          badge.textContent = 'Conservation concern';
          meta.append(badge);
        }
        card.append(meta);
        wildGrid.append(card);
      }
      wildWrap.append(wildTitle, wildSub, wildGrid);
      results.append(wildWrap);
    }

    const sleepInfo = sleepGlareSummary(data.bortle, data.radiance);
    const wasteInfo = upwardWasteSummary(data.sources);
    if (sleepInfo || wasteInfo) {
      const impactWrap = document.createElement('div');
      impactWrap.className = 'nl-impact-grid';
      if (sleepInfo) {
        const sleepCard = document.createElement('div');
        sleepCard.className = 'nl-impact-card';
        const l = document.createElement('span');
        l.className = 'nl-impact-kicker';
        l.textContent = 'Human sleep & glare';
        const h = document.createElement('strong');
        h.textContent = sleepInfo.level;
        const p = document.createElement('p');
        p.textContent = sleepInfo.body;
        sleepCard.append(l, h, p);
        impactWrap.append(sleepCard);
      }
      if (wasteInfo) {
        const wasteCard = document.createElement('div');
        wasteCard.className = 'nl-impact-card';
        const l = document.createElement('span');
        l.className = 'nl-impact-kicker';
        l.textContent = 'Upward light waste';
        const h = document.createElement('strong');
        h.textContent = wasteInfo.headline;
        const p = document.createElement('p');
        p.textContent = wasteInfo.body;
        wasteCard.append(l, h, p);
        impactWrap.append(wasteCard);
      }
      results.append(impactWrap);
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
          bortle: data.bortle,
          tonight: data.tonight,
          elevation: data.elevation,
          relief: data.relief,
          sources: data.sources,
          nearbyPlaces: data.nearbyPlaces,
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
        const {explanation:answer,model} = await request({action:'explain',apiKey,radiance:data.radiance,bortle:data.bortle,tonight:data.tonight,elevation:data.elevation,relief:data.relief,sources:data.sources,nearbyPlaces:data.nearbyPlaces,wildlife:data.wildlife});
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
