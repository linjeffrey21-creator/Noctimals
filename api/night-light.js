const satellite = 'https://di-lawimagery1.img.arcgis.com/arcgis/rest/services/NighttimeLightsMDNB/ImageServer/identify';
const period = '1764547200000,1767225599999';

async function json(endpoint, params = {}, init = {}, timeoutMs) {
  const url = new URL(endpoint);
  for (const [key, value] of Object.entries(params)) url.searchParams.set(key, value);
  const limit = timeoutMs ?? (init.method === 'POST' ? 12000 : 9000);
  const response = await fetch(url, { ...init, signal: AbortSignal.timeout(limit) });
  if (!response.ok) {
    const failure = new Error('Data provider unavailable');
    failure.providerStatus = response.status;
    const body = await response.json().catch(() => ({}));
    const reason = body.error?.details?.find(detail => typeof detail.reason === 'string')?.reason;
    failure.providerReason = /^[A-Z_]{1,80}$/.test(reason || '') ? reason : undefined;
    const message = String(body.error?.message || '').toLowerCase();
    failure.failureKind = message.includes('expired') ? 'expired' : message.includes('api key not valid') || message.includes('api key is invalid') ? 'invalid' : message.includes('disabled') ? 'disabled' : undefined;
    throw failure;
  }
  const data = await response.json();
  if (data.error) throw new Error('Data provider rejected request');
  return data;
}

async function search(query) {
  const data = await json('https://photon.komoot.io/api/', {q:query, limit:5});
  return data.features.map(({properties:p, geometry:g}) => ({
    label: [...new Set([p.name || [p.housenumber,p.street].filter(Boolean).join(' '),p.city,p.state,p.country].filter(Boolean))].join(', '),
    lat:g.coordinates[1], lon:g.coordinates[0],
  }));
}

async function report(lat, lon) {
  const halfLat = 650/111320;
  const halfLon = halfLat/Math.max(.1,Math.cos(lat*Math.PI/180));
  const bbox = [Math.max(-180,lon-halfLon),Math.max(-90,lat-halfLat),Math.min(180,lon+halfLon),Math.min(90,lat+halfLat)].join(',');
  const latitudeStep = 300/111320;
  const longitudeStep = latitudeStep/Math.max(.1,Math.cos(lat*Math.PI/180));
  const latitudes = [lat,Math.min(90,lat+latitudeStep),Math.max(-90,lat-latitudeStep),lat,lat];
  const longitudes = [lon,lon,lon,lon+longitudeStep,lon-longitudeStep].map(value=>(value+540)%360-180);
  const results = await Promise.allSettled([
    json(satellite, {f:'json',geometry:JSON.stringify({x:lon,y:lat,spatialReference:{wkid:4326}}),geometryType:'esriGeometryPoint',returnCatalogItems:'false',time:period}),
    json('https://api.openstreetmap.org/api/0.6/map.json',{bbox}),
    json('https://api.open-meteo.com/v1/elevation',{latitude:latitudes.join(","),longitude:longitudes.join(",")}),
  ]);
  const [pixel, map, terrain] = results.map(result => result.status === 'fulfilled' ? result.value : null);
  const radiance = pixel?.value && Number.isFinite(Number(pixel.value)) && Number(pixel.value) >= 0 ? Number(pixel.value) : null;
  const sources = Array.isArray(map?.elements)&&!map.remark ? {buildings:0,shopsAndStorefronts:0,parking:0,parksAndRecreation:0,litPathsOrRoads:0,mappedLamps:0} : null;
  for (const {tags} of sources ? map.elements : []) {
    if (!tags) continue;
    if (tags.building && tags.building !== 'no') sources.buildings++;
    if (tags.shop || ['restaurant','fast_food','cafe','bar','fuel','bank','pharmacy','cinema'].includes(tags.amenity) || ['commercial','retail','industrial'].includes(tags.landuse) || ['commercial','retail','industrial'].includes(tags.building)) sources.shopsAndStorefronts++;
    if (tags.amenity === 'parking') sources.parking++;
    if (['park','playground','pitch','beach_resort','nature_reserve','garden'].includes(tags.leisure) || tags.natural === 'beach') sources.parksAndRecreation++;
    if (tags.lit === 'yes' && (tags.highway || tags.leisure)) sources.litPathsOrRoads++;
    if (tags.highway === 'street_lamp' || tags.light_source) sources.mappedLamps++;
  }
  const samples = terrain?.elevation;
  const relief = samples?.length === 5 && samples.every(Number.isFinite) ? Math.max(...samples)-Math.min(...samples) : null;
  return {radiance, sources, elevation:samples?.[0] ?? null, relief, aiEnabled:Boolean(process.env.GEMINI_API_KEY)};
}

async function callGemini(key, prompt) {
  const routes = {
    dev: 'https://generativelanguage.googleapis.com/v1beta/models/',
    express: 'https://aiplatform.googleapis.com/v1/publishers/google/models/',
  };
  const candidates = [
    { model: 'gemini-3.6-flash', thinkingLevel: 'MINIMAL', capMs: 6500 },
    { model: 'gemini-3.8-flash', thinkingLevel: 'LOW', capMs: 5500 },
    { model: 'gemini-3.5-flash-lite', thinkingLevel: 'MINIMAL', capMs: 8000 },
  ];
  const deadline = Date.now() + 24000;
  const attempts = [];
  let route = 'dev';
  let lastError;
  const invoke = async (activeRoute, model, body, timeoutMs) => {
    const started = Date.now();
    try {
      return await json(
        routes[activeRoute] + model + ':generateContent',
        {},
        { method: 'POST', headers: { 'Content-Type': 'application/json', 'x-goog-api-key': key }, body },
        timeoutMs
      );
    } catch (error) {
      attempts.push({ route: activeRoute, model, status: error.providerStatus || error.name, ms: Date.now() - started });
      throw error;
    }
  };
  for (const { model, thinkingLevel, capMs } of candidates) {
    const remaining = deadline - Date.now();
    if (remaining < 1500) break;
    const body = JSON.stringify({
      contents: [{ role: 'user', parts: [{ text: prompt }] }],
      generationConfig: { maxOutputTokens: 1024, thinkingConfig: { thinkingLevel } },
    });
    let data;
    try {
      data = await invoke(route, model, body, Math.min(capMs, remaining));
    } catch (error) {
      if (key.startsWith('AQ.') && route === 'dev' && [401, 403].includes(error.providerStatus)) {
        route = 'express';
        const expressRemaining = deadline - Date.now();
        if (expressRemaining >= 1500) {
          try {
            data = await invoke(route, model, body, Math.min(capMs, expressRemaining));
          } catch (expressError) {
            lastError = expressError;
            if (expressError.name === 'TimeoutError' || [404, 429, 500, 502, 503, 504].includes(expressError.providerStatus)) continue;
            expressError.attempts = attempts;
            throw expressError;
          }
        } else {
          lastError = error;
          break;
        }
      } else {
        lastError = error;
        if (error.name === 'TimeoutError' || [404, 429, 500, 502, 503, 504].includes(error.providerStatus)) continue;
        error.attempts = attempts;
        throw error;
      }
    }
    const text = data?.candidates?.[0]?.content?.parts?.filter(part => !part.thought).map(part => part.text || '').join('').trim();
    if (text) return { text, model };
    lastError = new Error('No response returned');
  }
  const failure = lastError || new Error('Gemini unavailable');
  failure.attempts = attempts;
  throw failure;
}

function buildEvidence(input) {
  const numeric = value => typeof value === 'number' && Number.isFinite(value) ? value : null;
  const sources = input.sources && Object.fromEntries(['buildings','shopsAndStorefronts','parking','parksAndRecreation','litPathsOrRoads','mappedLamps'].map(name => [name,numeric(input.sources[name])]));
  return {radiance:numeric(input.radiance),elevation:numeric(input.elevation),relief:numeric(input.relief),sources};
}

async function explain(input) {
  const key = (input.apiKey || process.env.GEMINI_API_KEY || '').trim();
  if (!key) return null;
  const evidence = buildEvidence(input);
  const prompt = 'Explain this nighttime lighting evidence to a student in at most 100 words. Radiance is December 2025 VIIRS monthly radiance in nW/cm²/sr, an area reading around 500 m scale. Elevation is a surface-model estimate in meters and can include buildings. Relief is the range across five samples within about 300 m; these samples cannot establish terrain shielding. Source counts are incomplete OpenStreetMap tags from a roughly 1.3 km wide map window. Parking and developed land are only possible contributors. Null means unavailable. Do not attribute radiance to individual sources or infer ground lux. Suggest one concrete lighting change to try in Noctimals (such as adding full-cutoff shielding, switching to 590 nm amber, aiming lamps downward, dimming brightness, or darkening beach-facing windows). Evidence: ' + JSON.stringify(evidence);
  const { text, model } = await callGemini(key, prompt);
  return { explanation: text, model };
}

async function draftCommunityNote(input) {
  const key = (input.apiKey || process.env.GEMINI_API_KEY || '').trim();
  if (!key) return null;
  const recipient = String(input.recipient || '').trim().slice(0, 120);
  const placeLabel = String(input.placeLabel || 'our neighborhood').trim().slice(0, 120);
  const evidence = buildEvidence(input);
  const prompt = 'Write a warm, respectful, ready-to-paste outreach note (100 to 145 words) from a local student or resident to the following recipient about protecting the night sky and local wildlife together. Recipient: ' + JSON.stringify(recipient) + '. Location: ' + JSON.stringify(placeLabel) + '. Use ONLY the numeric readings in Evidence below—never invent statistics, percentages, or claims. Radiance is December 2025 VIIRS monthly radiance in nW/cm²/sr (~500 m scale); OpenStreetMap counts are incomplete tags within ~1.3 km; null means unavailable. Suggest one practical dark-sky step suited to that recipient (such as fully shielded downward fixtures, warm/amber bulbs, timers, or a neighborhood night-sky walk) and invite them to explore the interactive 3D simulator at https://noctimals-csc.vercel.app/. Output plain text only with short paragraphs and no markdown asterisks or headings. Evidence: ' + JSON.stringify(evidence);
  const { text, model } = await callGemini(key, prompt);
  return { note: text, model };
}

module.exports = async function handler(req,res) {
  res.setHeader('Cache-Control','no-store');
  if (req.method !== 'POST') return res.status(405).json({error:'Use POST.'});
  try {
    const input = req.body || {};
    if (typeof input.query === 'string') {
      const query = input.query.trim();
      if (query.length < 2 || query.length > 160) return res.status(400).json({error:'Enter a location between 2 and 160 characters.'});
      return res.json({places:await search(query)});
    }
    if (input.action === 'explain' || input.action === 'community-note') {
      const key = input.apiKey;
      if (key != null && (typeof key !== 'string' || key.length > 128 || /[^A-Za-z0-9_.-]/.test(key))) {
        return res.status(400).json({error:'Enter a valid Gemini API key.'});
      }
      if (!key && !process.env.GEMINI_API_KEY) return res.status(400).json({error:'Enter your Gemini API key to continue.'});
      if (input.action === 'community-note') {
        const recipient = typeof input.recipient === 'string' ? input.recipient.trim() : '';
        if (recipient.length < 2 || recipient.length > 120) {
          return res.status(400).json({error:'Tell Gemini who you are writing to (2 to 120 characters).'});
        }
      }
      try {
        return res.json(input.action === 'community-note' ? await draftCommunityNote(input) : await explain(input));
      } catch (error) {
        const status = error.providerStatus;
        const specific = error.failureKind === 'expired' ? 'This Google API key has expired. Replace the server key with an active key.'
          : error.failureKind === 'invalid' ? 'Google reports that this API key is invalid. Replace it with a valid Gemini or Express-mode key.'
          : error.failureKind === 'disabled' || error.providerReason === 'SERVICE_DISABLED' ? 'The Google AI API is disabled for this key’s project. Enable the matching API in Google Cloud.' : null;
        const message = specific || (error.name === 'TimeoutError'
          ? 'Gemini took too long to respond. Your area readings are still available; try again.'
          : status === 429
            ? 'Gemini usage limit reached. Wait a moment and try again; the key may need available quota.'
            : status === 401 || status === 403
              ? 'Google denied access for this key. Check its API permissions and project access.'
              : status === 400
                ? 'Google rejected the Gemini request or key. Check the key in its Google Cloud project.'
                : status === 404
                  ? 'The Gemini model is unavailable for this Google project.'
                  : 'Gemini is temporarily unavailable. Your area readings are still available; try again.');
        console.error('night-light explain failed', JSON.stringify(error.attempts || []));
        return res.status(status === 429 ? 429 : 502).json({error:message,providerStatus:status,providerReason:error.providerReason,attempts:error.attempts});
      }
    }
    const {lat,lon} = input;
    if (!Number.isFinite(lat) || !Number.isFinite(lon) || Math.abs(lat)>90 || Math.abs(lon)>180) return res.status(400).json({error:'Choose a valid location.'});
    return res.json(await report(Math.round(lat*10000)/10000,Math.round(lon*10000)/10000));
  } catch {
    return res.status(502).json({error:'The data provider did not respond. Please try again.'});
  }
};
