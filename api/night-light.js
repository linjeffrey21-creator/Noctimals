const satellite = 'https://di-lawimagery1.img.arcgis.com/arcgis/rest/services/NighttimeLightsMDNB/ImageServer/identify';
const period = '1764547200000,1767225599999';

async function json(endpoint, params = {}, init = {}) {
  const url = new URL(endpoint);
  for (const [key, value] of Object.entries(params)) url.searchParams.set(key, value);
  const response = await fetch(url, { ...init, signal: AbortSignal.timeout(9000) });
  if (!response.ok) throw new Error('Data provider unavailable');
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
  const area = 'around:650,' + lat + ',' + lon;
  const mapQuery = '[out:json][timeout:7];(node["highway"="street_lamp"](' + area + ');nwr["light_source"](' + area + ');nwr["lit"="yes"]["leisure"](' + area + ');nwr["amenity"="parking"](' + area + ');nwr["landuse"~"^(commercial|retail|industrial)$"](' + area + '););out tags;';
  const results = await Promise.allSettled([
    json(satellite, {f:'json',geometry:JSON.stringify({x:lon,y:lat,spatialReference:{wkid:4326}}),geometryType:'esriGeometryPoint',returnCatalogItems:'false',time:period}),
    json('https://overpass.kumi.systems/api/interpreter',{data:mapQuery}),
    json('https://api.open-meteo.com/v1/elevation',{latitude:lat,longitude:lon}),
  ]);
  const [pixel, map, terrain] = results.map(result => result.status === 'fulfilled' ? result.value : null);
  const radiance = pixel?.value && Number.isFinite(Number(pixel.value)) && Number(pixel.value) >= 0 ? Number(pixel.value) : null;
  const sources = map ? {mappedLamps:0,mappedLighting:0,litRecreation:0,parking:0,commercialOrIndustrial:0} : null;
  for (const {tags} of map?.elements ?? []) {
    if (tags.highway === 'street_lamp') sources.mappedLamps++;
    else if (tags.light_source) sources.mappedLighting++;
    else if (tags.leisure && tags.lit === 'yes') sources.litRecreation++;
    else if (tags.amenity === 'parking') sources.parking++;
    else if (tags.landuse) sources.commercialOrIndustrial++;
  }
  return {radiance, sources, elevation:terrain?.elevation?.[0] ?? null, aiEnabled:Boolean(process.env.GEMINI_API_KEY)};
}

async function explain(input) {
  const key = process.env.GEMINI_API_KEY;
  if (!key) return null;
  const numeric = value => typeof value === 'number' && Number.isFinite(value) ? value : null;
  const sources = input.sources && Object.fromEntries(['mappedLamps','mappedLighting','litRecreation','parking','commercialOrIndustrial'].map(name => [name,numeric(input.sources[name])]));
  const evidence = {radiance:numeric(input.radiance),elevation:numeric(input.elevation),sources};
  const prompt = 'Explain this nighttime lighting evidence to a student in at most 100 words. Radiance is December 2025 VIIRS monthly radiance in nW/cm²/sr, an area reading around 500 m scale. Elevation is the point elevation in meters; it cannot establish terrain shielding. Source counts are incomplete OpenStreetMap tags within 650 m. Parking and developed land are only possible contributors. Null means unavailable. Do not attribute radiance to individual sources or infer ground lux. Suggest one change to try in Noctimals. Evidence: ' + JSON.stringify(evidence);
  const data = await json('https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent',{}, {
    method:'POST', headers:{'Content-Type':'application/json','x-goog-api-key':key},
    body:JSON.stringify({contents:[{parts:[{text:prompt}]}],generationConfig:{maxOutputTokens:512,thinkingConfig:{thinkingBudget:0}}}),
  });
  return data.candidates?.[0]?.content?.parts?.map(part=>part.text || '').join('').trim() || null;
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
    if (input.action === 'explain') return res.json({explanation:await explain(input)});
    const {lat,lon} = input;
    if (!Number.isFinite(lat) || !Number.isFinite(lon) || Math.abs(lat)>90 || Math.abs(lon)>180) return res.status(400).json({error:'Choose a valid location.'});
    return res.json(await report(Math.round(lat*10000)/10000,Math.round(lon*10000)/10000));
  } catch {
    return res.status(502).json({error:'The data provider did not respond. Please try again.'});
  }
};
