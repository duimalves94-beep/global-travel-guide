import { readFileSync } from 'node:fs';

const guides = JSON.parse(readFileSync(new URL('../public/data/guides.json', import.meta.url), 'utf8'));
const geo = JSON.parse(readFileSync(new URL('../public/data/countries.geojson', import.meta.url), 'utf8'));
const niche = JSON.parse(readFileSync(new URL('../public/data/niche-spots.json', import.meta.url), 'utf8'));
const bloggers = JSON.parse(readFileSync(new URL('../public/data/bloggers.json', import.meta.url), 'utf8'));
const micro = JSON.parse(readFileSync(new URL('../public/data/microstates.json', import.meta.url), 'utf8'));
const heroes = JSON.parse(readFileSync(new URL('../public/data/heroes.json', import.meta.url), 'utf8'));

const iso2 = new Set(geo.features.map((feature) => feature.properties.iso2).filter(Boolean));
const iso3 = new Set(geo.features.map((feature) => feature.properties.iso3).filter(Boolean));
const microByIso2 = new Map((micro.countries || []).map((item) => [item.iso2, item]));
const errors = [];

const VISITED = ['ES', 'FR', 'IT', 'GR', 'MA', 'CN', 'JP', 'US', 'PT', 'BE', 'DE', 'CH', 'LU', 'NL', 'CZ', 'MC', 'SG', 'MY', 'ID', 'KR', 'CA'];

if (!Array.isArray(guides.countries) || guides.countries.length < 20) {
  errors.push(`需要至少 20 个国家，当前 ${guides.countries?.length || 0}`);
}

function finiteCoord(lat, lng) {
  return Number.isFinite(lat) && lat >= -90 && lat <= 90 && Number.isFinite(lng) && lng >= -180 && lng <= 180;
}

const seen = new Set();
for (const country of guides.countries) {
  for (const key of ['iso2', 'iso3', 'name', 'nameEn', 'continent', 'summary', 'bestTime', 'stay', 'tips', 'camera', 'cities']) {
    if (country[key] == null || country[key] === '') errors.push(`${country.iso2 || country.name} 缺少 ${key}`);
  }
  const microState = microByIso2.get(country.iso2);
  const inGeo = iso2.has(country.iso2) && iso3.has(country.iso3);
  if (!inGeo) {
    if (!microState) errors.push(`${country.name} 的 iso2 ${country.iso2} 不在国界数据里`);
    else if (microState.iso3 !== country.iso3) errors.push(`${country.name} 的 iso3 与微型国家坐标表不一致`);
    else if (!finiteCoord(microState.lat, microState.lng) && !finiteCoord(country.camera?.lat, country.camera?.lng) && !finiteCoord(country.pin?.lat, country.pin?.lng)) {
      errors.push(`${country.name} 是微型国家，但缺少可用坐标`);
    }
  }
  if (seen.has(country.iso2)) errors.push(`重复的 iso2 ${country.iso2}`);
  seen.add(country.iso2);
  if (!Array.isArray(country.tips) || country.tips.length < 3) errors.push(`${country.name} 的贴士太少`);
  if (!country.cities || country.cities.length < 2 || country.cities.length > 4) {
    errors.push(`${country.name} 应有 2–4 个城市，当前 ${country.cities?.length || 0}`);
  }
  if (!finiteCoord(country.camera?.lat, country.camera?.lng) || !Number.isFinite(country.camera?.altitude)) {
    errors.push(`${country.name} 的 camera 无效`);
  }
  for (const city of country.cities || []) {
    if (!Number.isFinite(city.lat) || city.lat < -90 || city.lat > 90) errors.push(`${city.name} 纬度无效`);
    if (!Number.isFinite(city.lng) || city.lng < -180 || city.lng > 180) errors.push(`${city.name} 经度无效`);
    if (!city.blurb || !city.name || !city.id) errors.push(`${country.name} / ${city.name || city.id} 缺少城市字段`);
    if (!Array.isArray(city.attractions) || city.attractions.length < 2) {
      errors.push(`${city.name} 至少需要 2 个景点`);
    }
    for (const sight of city.attractions || []) {
      if (!sight.name || !sight.desc || !sight.id) errors.push(`${city.name} 的景点字段不完整`);
      if (!Number.isFinite(sight.lat) || !Number.isFinite(sight.lng)) errors.push(`${sight.name} 坐标无效`);
    }
  }
}

for (const code of VISITED) {
  const country = guides.countries.find((item) => item.iso2 === code);
  if (!country) errors.push(`已去过的 ${code} 不在 guides.json 里`);
  else if (country.visited !== true) errors.push(`${country.name} 应标记 visited: true`);
}

const visitedCount = guides.countries.filter((item) => item.visited === true).length;
if (visitedCount !== 21) errors.push(`visited: true 应为 21 国，当前 ${visitedCount}`);

function nicheFor(iso2Code, iso3Code) {
  return (iso2Code && niche[iso2Code]) || (iso3Code && niche[iso3Code]) || null;
}

function checkNiche(label, iso2Code, iso3Code) {
  const record = nicheFor(iso2Code, iso3Code);
  if (!record) {
    errors.push(`${label} 缺少小众景点`);
    return;
  }
  if (!Array.isArray(record.spots) || record.spots.length < 2) {
    errors.push(`${label} 的小众景点少于 2 个`);
    return;
  }
  for (const spot of record.spots) {
    for (const key of ['name', 'nameEn', 'region', 'desc']) {
      if (!spot[key] || !String(spot[key]).trim()) errors.push(`${label} / ${spot.id || spot.name || '未命名'} 缺少 ${key}`);
    }
  }
}

if (geo.features.length !== 177) errors.push(`国界应为 177 条，当前 ${geo.features.length}`);

for (const feature of geo.features) {
  const p = feature.properties;
  const label = p.nameZh || p.nameEn || p.iso3;
  checkNiche(label, p.iso2, p.iso3);
}

for (const item of micro.countries || []) {
  if (!finiteCoord(item.lat, item.lng)) errors.push(`${item.nameZh} 微型国家坐标无效`);
  checkNiche(item.nameZh, item.iso2, item.iso3);
}

if (!Array.isArray(bloggers.bloggers) || !bloggers.bloggers.length) errors.push('bloggers.json 缺少博主列表');
if (!Array.isArray(bloggers.entries) || bloggers.entries.length !== 96) {
  errors.push(`博主条目应为 96 条，当前 ${bloggers.entries?.length || 0}`);
}

function isHttpsUrl(value) {
  try {
    const url = new URL(String(value || ''));
    return url.protocol === 'https:';
  } catch {
    return false;
  }
}

function isHttpUrl(value) {
  try {
    const url = new URL(String(value || ''));
    return url.protocol === 'https:' || url.protocol === 'http:';
  } catch {
    return false;
  }
}

const bloggerIds = new Set((bloggers.bloggers || []).map((item) => item.id));
for (const entry of bloggers.entries || []) {
  if (!entry.blogger || !bloggerIds.has(entry.bloggerId)) errors.push(`${entry.bvid || entry.id} 的博主无效`);
  if (!/^BV[0-9A-Za-z]+$/.test(entry.bvid || '')) errors.push(`${entry.id || entry.videoTitle} 的 BV 号无效`);
  const expected = `https://www.bilibili.com/video/${entry.bvid}/`;
  if (entry.videoUrl !== expected) errors.push(`${entry.bvid} 的视频链接应为 ${expected}`);
  if (!entry.caption || !String(entry.caption).trim()) errors.push(`${entry.bvid} 缺少 caption`);
  if (!entry.videoTitle || !String(entry.videoTitle).trim()) errors.push(`${entry.bvid} 缺少视频标题`);
  if (!entry.iso2 && !entry.iso3 && !entry.countryKey) errors.push(`${entry.bvid} 缺少国家代码`);
  if (!Array.isArray(entry.details) || entry.details.length < 2 || entry.details.length > 3) {
    errors.push(`${entry.bvid} 的 details 应为 2–3 条`);
  } else {
    for (const detail of entry.details) {
      if (!detail || !String(detail).trim()) errors.push(`${entry.bvid} 的 details 含空条目`);
    }
  }
  if (!isHttpsUrl(entry.imageUrl)) errors.push(`${entry.bvid} 缺少有效 imageUrl`);
  if (!isHttpsUrl(entry.imageThumbUrl) || !String(entry.imageThumbUrl).includes('@640w_360h_1c.webp')) {
    errors.push(`${entry.bvid} 缺少有效 imageThumbUrl`);
  }
  if (!entry.imageAlt || !String(entry.imageAlt).trim()) errors.push(`${entry.bvid} 缺少 imageAlt`);
  if (!isHttpsUrl(entry.fallbackImageUrl)) errors.push(`${entry.bvid} 缺少有效 fallbackImageUrl`);
  if (!entry.fallbackImageAttribution || !String(entry.fallbackImageAttribution).trim()) {
    errors.push(`${entry.bvid} 缺少 fallbackImageAttribution`);
  }
}

const sgEntries = (bloggers.entries || []).filter((entry) => entry.iso2 === 'SG' || entry.countryKey === 'SG');
if (sgEntries.length !== 2) errors.push(`新加坡应有 2 条博主记录，当前 ${sgEntries.length}`);
for (const entry of sgEntries) {
  if (entry.iso2 !== 'SG' || entry.countryKey !== 'SG') errors.push(`${entry.bvid} 的新加坡国家代码不完整`);
}

const heroEntries = Object.entries(heroes || {});
if (heroEntries.length !== 57) errors.push(`国家风景图应为 57 张，当前 ${heroEntries.length}`);
for (const code of VISITED) {
  if (!heroes[code]) errors.push(`已去过的 ${code} 缺少风景图`);
}
for (const country of guides.countries) {
  if (!heroes[country.iso2]) errors.push(`${country.name} 缺少风景图`);
}
if (!heroes.MC) errors.push('摩纳哥缺少风景图');
if (!heroes.SG) errors.push('新加坡缺少风景图');
if (!heroes.NO) errors.push('挪威缺少风景图');

for (const [iso2, hero] of heroEntries) {
  if (!/^[A-Z]{2}$/.test(iso2)) errors.push(`风景图国家代码无效：${iso2}`);
  for (const key of ['placeZh', 'placeEn', 'imageAlt', 'attribution', 'license']) {
    if (!hero[key] || !String(hero[key]).trim()) errors.push(`${iso2} 风景图缺少 ${key}`);
  }
  if (!isHttpsUrl(hero.imageUrl)) errors.push(`${iso2} 风景图缺少有效 imageUrl`);
  if (!isHttpsUrl(hero.sourcePage)) errors.push(`${iso2} 风景图缺少有效 sourcePage`);
  if (hero.licenseUrl && !isHttpUrl(hero.licenseUrl)) errors.push(`${iso2} 风景图 licenseUrl 无效`);
}

if (errors.length) {
  console.error(errors.join('\n'));
  process.exit(1);
}

console.log(`OK ${guides.countries.length} 个国家，已去过 ${visitedCount} 国，国界 ${geo.features.length} 条，小众目的地 ${geo.features.length + (micro.countries || []).length}，博主 ${bloggers.entries.length} 条，风景图 ${heroEntries.length} 张`);
