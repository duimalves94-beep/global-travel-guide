import Globe from 'globe.gl';
import * as THREE from 'three';

const BASE = import.meta.env.BASE_URL;
const asset = (path) => `${BASE}${path.replace(/^\//, '')}`;

const HOME = { lat: 25, lng: 100, altitude: 1.9 };
const QUICK = ['CN', 'JP', 'FR', 'IT', 'SG', 'NO', 'US', 'NZ'];
const SHORT = { KP: '朝鲜', TF: '法属南极', CYN: '北塞浦路斯', SOL: '索马里兰' };
const CONTINENT = {
  Asia: '亚洲',
  Europe: '欧洲',
  Africa: '非洲',
  'North America': '北美洲',
  'South America': '南美洲',
  Oceania: '大洋洲',
  Antarctica: '南极洲',
  'Seven seas (open ocean)': '远洋',
};

const motion = window.matchMedia('(prefers-reduced-motion: reduce)');
const $ = (id) => document.getElementById(id);

const els = {
  globe: $('globe'),
  chips: $('chips'),
  dockLabel: $('dock-label'),
  panel: $('panel'),
  search: $('q'),
  form: $('search-form'),
  results: $('results'),
  rotate: $('rotate'),
  reset: $('reset'),
  loader: $('loader'),
  loaderTitle: $('loader-title'),
  loaderSub: $('loader-sub'),
  retry: $('retry'),
  live: $('live'),
  filters: document.querySelector('.filters'),
};

const state = {
  hoverId: null,
  active: null,
  rotating: !motion.matches,
  cursor: -1,
  results: [],
  composing: false,
  view: 'guides',
  bloggerId: null,
};

let globe;
let features = [];
let destinations = [];
let guides = [];
let bloggers = [];
let bloggerEntries = [];
const byIso2 = new Map();
const byIso3 = new Map();
const destByKey = new Map();
const nicheByKey = new Map();
const heroesByIso2 = new Map();
let searchItems = [];
let cloudsMesh = null;

function esc(value) {
  return String(value ?? '').replace(/[&<>"']/g, (ch) => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;',
  }[ch]));
}

function norm(value) {
  return String(value ?? '').toLowerCase().replace(/[\s·・,，.。\-—'’]/g, '');
}

function flyMs() {
  return motion.matches ? 0 : 1300;
}

function destKey(item) {
  return item.iso2 || item.iso3;
}

function featureId(feature) {
  const p = feature.properties;
  return p.iso3 || p.iso2 || p.nameEn;
}

function findGuide(item) {
  if (!item) return null;
  const iso2 = item.iso2 || item.properties?.iso2;
  const iso3 = item.iso3 || item.properties?.iso3;
  return byIso2.get(iso2) || byIso3.get(iso3) || null;
}

function findDest(iso) {
  if (!iso) return null;
  const key = String(iso).toUpperCase();
  return destByKey.get(key) || destinations.find((item) => item.iso2 === key || item.iso3 === key) || null;
}

function nicheRecord(item) {
  if (!item) return null;
  const iso2 = item.iso2 || item.properties?.iso2;
  const iso3 = item.iso3 || item.properties?.iso3;
  return nicheByKey.get(iso2) || nicheByKey.get(iso3) || null;
}

function nicheSpots(item) {
  return nicheRecord(item)?.spots || [];
}

function bloggerCards(item) {
  if (!item) return [];
  const iso2 = item.iso2 || item.properties?.iso2;
  const iso3 = item.iso3 || item.properties?.iso3;
  return bloggerEntries.filter((entry) => (
    (iso2 && (entry.iso2 === iso2 || entry.countryKey === iso2))
    || (iso3 && (entry.iso3 === iso3 || entry.countryKey === iso3))
  ));
}

function heroFor(item) {
  if (!item) return null;
  const iso2 = item.iso2 || item.properties?.iso2;
  return (iso2 && heroesByIso2.get(iso2)) || null;
}

function displayName(item) {
  const guide = findGuide(item);
  if (guide) return guide.name;
  const iso2 = item.iso2 || item.properties?.iso2;
  const iso3 = item.iso3 || item.properties?.iso3;
  const nameZh = item.nameZh || item.properties?.nameZh;
  const nameEn = item.nameEn || item.properties?.nameEn;
  return SHORT[iso2] || SHORT[iso3] || nameZh || nameEn;
}

function continentOf(item) {
  const guide = findGuide(item);
  if (guide) return guide.continent;
  const raw = item.continent || item.properties?.continent;
  return CONTINENT[raw] || raw || '';
}

function isVisited(item) {
  return Boolean(findGuide(item)?.visited);
}

function hasBlogger(item, bloggerId = state.bloggerId) {
  const cards = bloggerCards(item);
  if (!bloggerId) return cards.length > 0;
  return cards.some((entry) => entry.bloggerId === bloggerId);
}

function isActiveDest(item) {
  if (!state.active) return false;
  const iso2 = item.iso2 || item.properties?.iso2;
  const iso3 = item.iso3 || item.properties?.iso3;
  return (state.active.iso2 && iso2 === state.active.iso2)
    || (state.active.iso3 && iso3 === state.active.iso3);
}

function inCurrentView(item) {
  if (state.view === 'visited') return isVisited(item);
  if (state.view === 'guides') return Boolean(findGuide(item));
  if (state.view === 'bloggers') return hasBlogger(item);
  return true;
}

function capColor(feature) {
  const dest = destFromFeature(feature);
  if (isActiveDest(dest)) return 'rgba(214, 104, 67, 0.7)';
  if (featureId(feature) === state.hoverId) return 'rgba(224, 164, 59, 0.52)';
  if (!inCurrentView(dest) && state.view !== 'guides') return 'rgba(246, 236, 216, 0.1)';
  if (isVisited(dest)) return 'rgba(224, 164, 59, 0.72)';
  if (state.view === 'bloggers' && hasBlogger(dest)) return 'rgba(74, 137, 184, 0.42)';
  if (findGuide(dest)) return 'rgba(79, 138, 101, 0.4)';
  return 'rgba(168, 176, 122, 0.38)';
}

function strokeColor(feature) {
  const dest = destFromFeature(feature);
  if (isActiveDest(dest) || featureId(feature) === state.hoverId) return 'rgba(255, 246, 220, 0.96)';
  if (state.view === 'bloggers' && hasBlogger(dest)) return 'rgba(186, 220, 236, 0.95)';
  if (isVisited(dest)) return 'rgba(214, 104, 67, 0.95)';
  if (findGuide(dest)) return 'rgba(79, 138, 101, 0.9)';
  return 'rgba(91, 70, 54, 0.42)';
}

function capAltitude(feature) {
  const dest = destFromFeature(feature);
  if (isActiveDest(dest)) return 0.016;
  if (featureId(feature) === state.hoverId) return 0.01;
  if (isVisited(dest)) return 0.008;
  if (findGuide(dest) || (state.view === 'bloggers' && hasBlogger(dest))) return 0.004;
  return 0.001;
}

function destFromFeature(feature) {
  const p = feature.properties;
  return destByKey.get(p.iso2) || destByKey.get(p.iso3) || {
    iso2: p.iso2,
    iso3: p.iso3,
    nameZh: p.nameZh,
    nameEn: p.nameEn,
    continent: p.continent,
    feature,
  };
}

function paint() {
  globe
    .polygonCapColor(capColor)
    .polygonStrokeColor(strokeColor)
    .polygonAltitude(capAltitude);
}

function stopRotate() {
  state.rotating = false;
  globe.controls().autoRotate = false;
  syncRotate();
}

function syncRotate() {
  els.rotate.classList.toggle('is-on', state.rotating);
  els.rotate.setAttribute('aria-pressed', String(state.rotating));
  els.rotate.title = state.rotating ? '暂停地球自转' : '开始地球自转';
}

function layout() {
  if (!globe) return;
  globe.width(window.innerWidth);
  globe.height(window.innerHeight);
  const open = document.body.classList.contains('has-panel');
  if (!open) {
    globe.globeOffset([0, 0]);
    return;
  }
  if (window.innerWidth <= 860) {
    const headerBlock = 168;
    const panelTop = window.innerHeight * 0.34;
    const visibleMid = headerBlock + Math.max(0, panelTop - headerBlock) / 2;
    const shift = Math.round(window.innerHeight / 2 - visibleMid);
    globe.globeOffset([0, -shift]);
  } else {
    globe.globeOffset([-210, 0]);
  }
}

function announce(text) {
  els.live.textContent = text;
}

function syncHash() {
  if (!state.active) {
    if (location.hash) history.replaceState(null, '', `${location.pathname}${location.search}`);
    document.title = '全球旅行指南';
    return;
  }
  const parts = [state.active.iso2 || state.active.iso3];
  if (state.active.guide && state.active.cityId) parts.push(state.active.cityId);
  if (state.active.attractionId) parts.push(state.active.attractionId);
  const hash = `#${parts.join('/')}`;
  if (location.hash !== hash) history.replaceState(null, '', hash);
  document.title = `${state.active.name} · 全球旅行指南`;
}

function currentCity(guide = state.active?.guide) {
  if (!guide) return null;
  return guide.cities.find((city) => city.id === state.active.cityId) || guide.cities[0];
}

function flyTo(coords) {
  const mobile = window.innerWidth <= 860;
  globe.pointOfView({
    lat: coords.lat,
    lng: coords.lng,
    altitude: coords.altitude + (mobile ? 0.28 : 0),
  }, flyMs());
}

function featureCenter(feature) {
  const coords = [];
  const walk = (node) => {
    if (typeof node?.[0] === 'number') coords.push(node);
    else if (Array.isArray(node)) node.forEach(walk);
  };
  walk(feature.geometry?.coordinates);
  if (!coords.length) return null;
  const step = Math.max(1, Math.floor(coords.length / 60));
  let lat = 0;
  let lng = 0;
  let count = 0;
  for (let i = 0; i < coords.length; i += step) {
    lng += coords[i][0];
    lat += coords[i][1];
    count += 1;
  }
  return { lat: lat / count, lng: lng / count, altitude: 1.45 };
}

function destCamera(dest) {
  const guide = findGuide(dest);
  if (guide?.camera) return { ...guide.camera };
  if (dest.lat != null && dest.lng != null) {
    return { lat: dest.lat, lng: dest.lng, altitude: dest.micro ? 0.78 : 1.42 };
  }
  if (dest.feature) return featureCenter(dest.feature);
  return HOME;
}

function markerData() {
  const list = [];
  destinations.filter((dest) => dest.micro && !isActiveDest(dest)).forEach((dest) => {
    list.push({
      kind: 'micro',
      name: dest.nameZh,
      label: dest.nameZh,
      lat: dest.lat,
      lng: dest.lng,
      dest,
      showLabel: true,
      active: false,
    });
  });

  if (!state.active?.guide) {
    guides.forEach((guide) => {
      if (guide.iso2 === 'SG' || guide.iso2 === 'MC') return;
      const city = guide.cities[0];
      list.push({
        kind: 'city',
        name: city.name,
        label: `[ ${city.name} ]`,
        lat: city.lat,
        lng: city.lng,
        guide,
        city,
        showLabel: false,
        active: false,
      });
    });
    return list;
  }

  const guide = state.active.guide;
  guide.cities.forEach((city) => {
    const cityActive = city.id === state.active.cityId && !state.active.attractionId;
    list.push({
      kind: 'city',
      name: city.name,
      label: `[ ${city.name} ]`,
      lat: city.lat,
      lng: city.lng,
      guide,
      city,
      showLabel: cityActive,
      active: cityActive,
    });
    if (city.id !== state.active.cityId) return;
    city.attractions.forEach((attraction) => {
      list.push({
        kind: 'attraction',
        name: attraction.name,
        label: attraction.name,
        lat: attraction.lat,
        lng: attraction.lng,
        guide,
        city,
        attraction,
        showLabel: false,
        active: attraction.id === state.active.attractionId,
      });
    });
  });

  nicheSpots(state.active).forEach((spot) => {
    if (!Number.isFinite(spot.lat) || !Number.isFinite(spot.lng)) return;
    list.push({
      kind: 'niche',
      name: spot.name,
      label: spot.name,
      lat: spot.lat,
      lng: spot.lng,
      dest: state.active,
      spot,
      showLabel: false,
      active: state.active.nicheId === spot.id,
    });
  });
  return list;
}

function syncMarkers() {
  globe.htmlElementsData(markerData());
}

function syncRings() {
  if (motion.matches) {
    globe.ringsData([]);
    return;
  }
  const guide = state.active?.guide;
  if (!guide) {
    const click = state.active?.click;
    globe.ringsData(click ? [{ lat: click.lat, lng: click.lng }] : []);
    return;
  }
  const city = currentCity(guide);
  const attraction = city?.attractions.find((item) => item.id === state.active.attractionId);
  const point = attraction || city;
  globe.ringsData(point ? [{ lat: point.lat, lng: point.lng }] : []);
}

function highlightChips() {
  document.querySelectorAll('.chip').forEach((button) => {
    const on = state.view === 'bloggers'
      ? state.bloggerId === button.dataset.blogger
      : (state.active?.iso2 === button.dataset.iso || state.active?.iso3 === button.dataset.iso);
    button.classList.toggle('is-on', on);
    button.setAttribute('aria-pressed', String(on));
    if (on) button.scrollIntoView({ inline: 'center', block: 'nearest', behavior: motion.matches ? 'auto' : 'smooth' });
  });
}

function splitCaption(caption) {
  const text = String(caption || '').trim();
  const idx = text.search(/[。！？]/);
  if (idx >= 8 && idx <= 42 && idx < text.length - 1) {
    return { title: text.slice(0, idx + 1), rest: text.slice(idx + 1).trim() };
  }
  return { title: text, rest: '' };
}

function nearbyGuides(active) {
  const same = guides.filter((guide) => guide.continent === active.continent && guide.iso2 !== active.iso2);
  return (same.length ? same : guides).slice(0, 4);
}

function nicheHtml(active) {
  const spots = nicheSpots(active);
  if (!spots.length) return '';
  const cards = spots.map((spot) => `
    <li>
      <button type="button" class="niche-card ${active.nicheId === spot.id ? 'is-on' : ''}" data-action="niche" data-niche="${esc(spot.id)}">
        <strong>${esc(spot.name)}</strong>
        <em>${esc(spot.nameEn)}</em>
        <span class="region">${esc(spot.region)}</span>
        <span class="desc">${esc(spot.desc)}</span>
      </button>
    </li>
  `).join('');
  return `
    <h3>小众景点</h3>
    <p class="section-lead">离开最拥挤的那条线之后，这些地方更能看见当地自己的节奏。</p>
    <ul class="niche-list">${cards}</ul>
  `;
}

function heroHtml(active) {
  const hero = heroFor(active);
  if (!hero?.imageUrl) return '';
  return `
    <figure class="hero-photo">
      <div class="hero-frame">
        <img src="${esc(hero.imageUrl)}" alt="${esc(hero.imageAlt || `${hero.placeZh}（${hero.placeEn}）`)}" loading="lazy" decoding="async" onerror="this.classList.add('is-missing')" />
      </div>
      <figcaption>
        <span class="hero-place">${esc(hero.placeZh)} · ${esc(hero.placeEn)}</span>
        <a class="hero-credit" href="${esc(hero.sourcePage)}" target="_blank" rel="noopener noreferrer">${esc(hero.attribution)}</a>
      </figcaption>
    </figure>
  `;
}

function bloggerCoverHtml(entry) {
  const src = entry.imageThumbUrl || entry.imageUrl;
  if (!src) return '';
  return `
    <a class="blogger-cover" href="${esc(entry.videoUrl)}" target="_blank" rel="noopener noreferrer">
      <img
        class="blogger-cover-img"
        src="${esc(src)}"
        alt="${esc(entry.imageAlt || entry.videoTitle)}"
        loading="lazy"
        decoding="async"
        referrerpolicy="no-referrer"
        data-fallback="${esc(entry.fallbackImageUrl || '')}"
        data-fallback-attr="${esc(entry.fallbackImageAttribution || '')}"
        onerror="window.__onAtlasPhotoError && window.__onAtlasPhotoError(this)"
      />
    </a>
    <p class="blogger-fallback-note" hidden></p>
  `;
}

function detailsHtml(entry) {
  if (!Array.isArray(entry.details) || !entry.details.length) return '';
  const items = entry.details.map((detail) => `<li>${esc(detail)}</li>`).join('');
  return `
    <div class="field-notes">
      <p class="field-notes-label">博主实拍细节</p>
      <ul>${items}</ul>
    </div>
  `;
}

function bloggerHtml(active) {
  const cards = bloggerCards(active);
  if (!cards.length) return '';
  const html = cards.map((entry) => {
    const copy = splitCaption(entry.caption);
    const cover = bloggerCoverHtml(entry);
    return `
    <article class="blogger-card${cover ? ' has-cover' : ''}">
      ${cover}
      <div class="blogger-card-top">
        <button type="button" class="blogger-badge" data-action="blogger" data-blogger="${esc(entry.bloggerId)}">${esc(entry.blogger)}</button>
        <span class="dest-tag">${esc(entry.spotZh)}</span>
      </div>
      <h4>${esc(copy.title)}</h4>
      ${copy.rest ? `<p class="caption">${esc(copy.rest)}</p>` : ''}
      ${detailsHtml(entry)}
      <p class="video-title">原视频：${esc(entry.videoTitle)}</p>
      <a class="watch-link" href="${esc(entry.videoUrl)}" target="_blank" rel="noopener">去 B 站观看</a>
    </article>
  `;
  }).join('');
  return `
    <h3>B站博主足迹</h3>
    <p class="section-lead">镜头下的这里。点博主名字，可以在地球上只看他拍过的地方。</p>
    <div class="blogger-list">${html}</div>
  `;
}

function nearbyHtml(active) {
  const picks = nearbyGuides(active);
  if (!picks.length) return '';
  const links = picks.map((guide) => `
    <button type="button" data-action="open" data-iso="${esc(guide.iso2)}">${esc(guide.name)}</button>
  `).join('');
  return `
    <h3>附近已有攻略</h3>
    <div class="soon-links">${links}</div>
  `;
}

function badgesHtml(guide, dest) {
  const bits = [];
  if (guide?.visited || dest?.visited) bits.push('<span class="visited-badge">已去过</span>');
  if (guide) bits.push('<span class="guide-badge">完整攻略</span>');
  return bits.length ? `<div class="badge-row">${bits.join('')}</div>` : '';
}

function guideHtml(active) {
  const guide = active.guide;
  const city = currentCity(guide);
  const sights = city.attractions.map((attraction, index) => `
    <li>
      <button type="button" class="sight ${attraction.id === active.attractionId ? 'is-on' : ''}" data-action="sight" data-city="${esc(city.id)}" data-sight="${esc(attraction.id)}">
        <span class="num">${String(index + 1).padStart(2, '0')}</span>
        <span>
          <strong>${esc(attraction.name)}</strong>
          <em>${esc(attraction.nameEn)}</em>
          <span class="desc">${esc(attraction.desc)}</span>
        </span>
      </button>
    </li>
  `).join('');
  const tabs = guide.cities.map((item) => `
    <button type="button" class="city-tab" role="tab" data-action="city" data-city="${esc(item.id)}" aria-selected="${item.id === city.id}">${esc(item.name)}</button>
  `).join('');
  const tips = guide.tips.map((tip) => `<li>${esc(tip)}</li>`).join('');
  return `
    ${heroHtml(active)}
    <div class="panel-head">
      <p class="eyebrow">${esc(guide.continent)} · 建议停留 ${esc(guide.stay)}</p>
      <h2 id="panel-title">${esc(guide.name)}</h2>
      <p class="en">${esc(guide.nameEn)}</p>
      ${badgesHtml(guide, active)}
      <p class="tagline">${esc(guide.tagline)}</p>
    </div>
    <div class="panel-body">
      <p class="summary">${esc(guide.summary)}</p>
      <dl class="facts">
        <dt>最佳时节</dt><dd>${esc(guide.bestTime)}</dd>
        <dt>建议停留</dt><dd>${esc(guide.stay)}</dd>
      </dl>
      <h3>推荐城市</h3>
      <div class="city-tabs" role="tablist">${tabs}</div>
      <p class="blurb">${esc(city.blurb)}</p>
      ${city.bestTime ? `<p class="city-time">这一站的时节：${esc(city.bestTime)}</p>` : ''}
      <h3>景点</h3>
      <ol class="sights">${sights}</ol>
      <h3>旅行贴士</h3>
      <ul class="tips">${tips}</ul>
      ${nicheHtml(active)}
      ${bloggerHtml(active)}
      <p class="fine">开放时间、预约和票价会变，出发前再核对官方信息。博主视频来自已核对的公开链接。</p>
    </div>
  `;
}

function placeHtml(active) {
  return `
    ${heroHtml(active)}
    <div class="panel-head">
      <p class="eyebrow">${esc(active.continent || '世界')}</p>
      <h2 id="panel-title">${esc(active.name)}</h2>
      <p class="en">${esc(active.nameEn || '')}</p>
      ${badgesHtml(null, active)}
      <p class="tagline">先看小众去处，再决定要不要走近。</p>
    </div>
    <div class="panel-body">
      ${nicheHtml(active)}
      ${bloggerHtml(active)}
      ${nearbyHtml(active)}
      <p class="fine">这些推荐用来打开方向，开放时间和交通出发前再核对。</p>
    </div>
  `;
}

window.__onAtlasPhotoError = (img) => handlePhotoError(img);

function handlePhotoError(img) {
  if (!(img instanceof HTMLImageElement)) return;
  if (img.dataset.fallbackUsed === '1') {
    img.classList.add('is-missing');
    img.removeAttribute('src');
    const note = img.closest('.blogger-card')?.querySelector('.blogger-fallback-note');
    if (note) note.hidden = true;
    return;
  }
  img.dataset.fallbackUsed = '1';
  const fallback = img.dataset.fallback;
  if (fallback) {
    img.src = fallback;
    img.referrerPolicy = 'no-referrer';
    const note = img.closest('.blogger-card')?.querySelector('.blogger-fallback-note');
    const attr = img.dataset.fallbackAttr;
    if (note && attr) {
      note.hidden = false;
      note.textContent = attr;
    }
    return;
  }
  img.classList.add('is-missing');
  img.removeAttribute('src');
}

function renderPanel({ keepScroll = false } = {}) {
  const previous = els.panel.querySelector('.panel-scroll');
  const top = keepScroll ? previous?.scrollTop || 0 : 0;
  const closeLabel = state.active.guide ? '关闭指南' : '关闭';
  els.panel.innerHTML = `<button type="button" class="close" data-action="close" aria-label="${closeLabel}">×</button><div class="panel-scroll">${state.active.guide ? guideHtml(state.active) : placeHtml(state.active)}</div>`;
  els.panel.classList.add('open');
  els.panel.inert = false;
  els.panel.setAttribute('aria-hidden', 'false');
  const scroller = els.panel.querySelector('.panel-scroll');
  if (scroller) scroller.scrollTop = top;
}

function openGuide(guide, { cityId, attractionId, fly = 'country', nicheId = null } = {}) {
  const city = guide.cities.find((item) => item.id === cityId) || guide.cities[0];
  const attraction = city.attractions.find((item) => item.id === attractionId) || null;
  const previous = state.active;
  const keep = previous?.guide?.iso2 === guide.iso2 && previous?.cityId === city.id;
  const dest = findDest(guide.iso2) || findDest(guide.iso3);
  state.active = {
    iso2: guide.iso2,
    iso3: guide.iso3,
    guide,
    cityId: city.id,
    attractionId: attraction?.id || null,
    nicheId,
    name: guide.name,
    nameEn: guide.nameEn,
    continent: guide.continent,
    visited: Boolean(guide.visited),
    lat: dest?.lat,
    lng: dest?.lng,
  };
  stopRotate();
  document.body.classList.add('has-panel');
  layout();
  renderPanel({ keepScroll: keep });
  syncMarkers();
  syncRings();
  paint();
  highlightChips();
  syncHash();
  announce(`已打开${guide.name}的旅行指南`);
  if (fly === 'sight' && attraction) flyTo({ lat: attraction.lat, lng: attraction.lng, altitude: 0.46 });
  else if (fly === 'city') flyTo({ lat: city.lat, lng: city.lng, altitude: 0.72 });
  else if (fly === 'niche' && nicheId) {
    const spot = nicheSpots(guide).find((item) => item.id === nicheId);
    if (spot) flyTo({ lat: spot.lat, lng: spot.lng, altitude: 0.7 });
    else flyTo({ ...guide.camera });
  } else flyTo({ ...guide.camera });
}

function openPlace(dest, coords) {
  const guide = findGuide(dest);
  if (guide) {
    openGuide(guide, { fly: 'country' });
    return;
  }
  state.active = {
    iso2: dest.iso2,
    iso3: dest.iso3,
    guide: null,
    name: displayName(dest),
    nameEn: dest.nameEn,
    continent: continentOf(dest),
    visited: false,
    click: coords || (dest.lat != null ? { lat: dest.lat, lng: dest.lng } : null),
    lat: dest.lat,
    lng: dest.lng,
    nicheId: null,
  };
  stopRotate();
  document.body.classList.add('has-panel');
  layout();
  renderPanel();
  syncMarkers();
  syncRings();
  paint();
  highlightChips();
  syncHash();
  announce(`已打开${state.active.name}`);
  const target = coords
    ? { lat: coords.lat, lng: coords.lng, altitude: dest.micro ? 0.82 : 1.42 }
    : destCamera(dest);
  if (target) flyTo(target);
}

function closePanel({ flyHome = false } = {}) {
  state.active = null;
  document.body.classList.remove('has-panel');
  els.panel.classList.remove('open');
  els.panel.inert = true;
  els.panel.setAttribute('aria-hidden', 'true');
  layout();
  syncMarkers();
  syncRings();
  paint();
  highlightChips();
  syncHash();
  announce('已关闭指南');
  if (flyHome) flyTo(HOME);
}

function setView(view, { bloggerId = null } = {}) {
  state.view = view;
  state.bloggerId = view === 'bloggers' ? bloggerId : null;
  document.querySelectorAll('.filter-btn').forEach((button) => {
    const on = button.dataset.view === view;
    button.classList.toggle('is-on', on);
    button.setAttribute('aria-selected', String(on));
  });
  renderChips();
  paint();
  highlightChips();
  if (view === 'visited') announce('正在查看已去过的 21 国');
  else if (view === 'guides') announce('正在查看全部攻略');
  else announce(bloggerId ? `正在查看${bloggers.find((item) => item.id === bloggerId)?.name || '博主'}的路线` : '正在查看 B 站博主路线');
}

function focusBlogger(bloggerId) {
  setView('bloggers', { bloggerId });
  const keys = new Set(
    bloggerEntries.filter((entry) => entry.bloggerId === bloggerId).map((entry) => entry.iso2 || entry.iso3),
  );
  const first = destinations.find((dest) => keys.has(dest.iso2) || keys.has(dest.iso3));
  if (first) flyTo(destCamera(first));
}

function buildSearch() {
  const items = [];
  destinations.forEach((dest) => {
    const guide = findGuide(dest);
    items.push({
      type: '国家',
      title: displayName(dest),
      titleEn: dest.nameEn,
      subtitle: `${continentOf(dest)}${guide?.visited ? ' · 已去过' : ''}`,
      hay: [displayName(dest), dest.nameZh, dest.nameEn, dest.iso2, dest.iso3, guide?.tagline, ...(guide?.aliases || [])].join(' '),
      dest,
      guide,
    });
    nicheSpots(dest).forEach((spot) => {
      items.push({
        type: '小众',
        title: spot.name,
        titleEn: spot.nameEn,
        subtitle: `${displayName(dest)} · ${spot.region}`,
        hay: [spot.name, spot.nameEn, spot.region, dest.nameZh, dest.nameEn].join(' '),
        dest,
        guide,
        spot,
      });
    });
  });
  guides.forEach((guide) => {
    guide.cities.forEach((city) => {
      items.push({
        type: '城市',
        title: city.name,
        titleEn: city.nameEn,
        subtitle: `${guide.name} · ${guide.continent}`,
        hay: [city.name, city.nameEn, ...(city.aliases || []), guide.name, guide.nameEn].join(' '),
        guide,
        dest: findDest(guide.iso2),
        city,
      });
      city.attractions.forEach((attraction) => {
        items.push({
          type: '景点',
          title: attraction.name,
          titleEn: attraction.nameEn,
          subtitle: `${city.name} · ${guide.name}`,
          hay: [attraction.name, attraction.nameEn, ...(attraction.aliases || []), city.name, guide.name].join(' '),
          guide,
          dest: findDest(guide.iso2),
          city,
          attraction,
        });
      });
    });
  });
  bloggers.forEach((blogger) => {
    items.push({
      type: '博主',
      title: blogger.name,
      titleEn: blogger.id,
      subtitle: 'B站旅行博主',
      hay: [blogger.name, blogger.id].join(' '),
      blogger,
    });
  });
  searchItems = items;
}

function score(item, query) {
  const q = norm(query);
  if (!q) return 1;
  const title = norm(item.title);
  const en = norm(item.titleEn);
  const hay = norm(item.hay);
  if (title === q || en === q) return 100;
  if (title.startsWith(q) || en.startsWith(q)) return 80;
  if (title.includes(q) || en.includes(q)) return 60;
  if (hay.includes(q)) return 40;
  return 0;
}

function canSearch(query) {
  const q = norm(query);
  if (!q) return false;
  return /[\u3400-\u9fff]/.test(query) ? q.length >= 1 : q.length >= 2;
}

function updateSearch() {
  const query = els.search.value.trim();
  let results;
  if (!query) {
    results = QUICK.map((iso) => searchItems.find((item) => item.type === '国家' && (item.dest?.iso2 === iso || item.dest?.iso3 === iso))).filter(Boolean);
  } else if (!canSearch(query)) {
    results = [];
  } else {
    results = searchItems
      .map((item) => ({ item, score: score(item, query) }))
      .filter((row) => row.score > 0)
      .sort((a, b) => b.score - a.score)
      .slice(0, 8)
      .map((row) => row.item);
  }
  state.results = results;
  state.cursor = results.length ? 0 : -1;
  renderSearch(query);
}

function renderSearch(query) {
  const open = document.activeElement === els.search || !els.results.hidden;
  if (!open && !query) {
    closeSearch();
    return;
  }
  els.results.hidden = false;
  els.search.setAttribute('aria-expanded', 'true');
  if (!query && !state.results.length) {
    els.results.innerHTML = '<li class="result-hint">输入国家、城市、小众景点或博主</li>';
    return;
  }
  if (query && !state.results.length) {
    els.results.innerHTML = `<li class="result-empty">没有找到「${esc(query)}」。试试「新加坡」「挪威」或「Linksphotograph」。</li>`;
    return;
  }
  const hint = query ? '' : '<li class="result-hint">可搜国家、城市、小众景点和博主</li>';
  els.results.innerHTML = hint + state.results.map((item, index) => `
    <li>
      <button type="button" class="result ${index === state.cursor ? 'is-active' : ''}" role="option" data-index="${index}" aria-selected="${index === state.cursor}">
        <span class="kind">${esc(item.type)}</span>
        <strong>${esc(item.title)}</strong>
        <small>${esc(item.subtitle)}${item.titleEn ? ` · ${esc(item.titleEn)}` : ''}</small>
      </button>
    </li>
  `).join('');
}

function closeSearch() {
  els.results.hidden = true;
  els.results.innerHTML = '';
  els.search.setAttribute('aria-expanded', 'false');
  state.cursor = -1;
}

function choose(item) {
  closeSearch();
  els.search.value = '';
  els.search.blur();
  if (item.blogger) {
    focusBlogger(item.blogger.id);
    return;
  }
  if (item.attraction) openGuide(item.guide, { cityId: item.city.id, attractionId: item.attraction.id, fly: 'sight' });
  else if (item.city) openGuide(item.guide, { cityId: item.city.id, fly: 'city' });
  else if (item.spot) {
    if (item.guide) openGuide(item.guide, { fly: 'niche', nicheId: item.spot.id });
    else {
      openPlace(item.dest, { lat: item.spot.lat, lng: item.spot.lng });
      state.active.nicheId = item.spot.id;
      renderPanel();
      flyTo({ lat: item.spot.lat, lng: item.spot.lng, altitude: 0.85 });
    }
  } else if (item.guide) openGuide(item.guide, { fly: 'country' });
  else if (item.dest) openPlace(item.dest);
}

function applyHash() {
  const raw = decodeURIComponent(location.hash.replace(/^#/, ''));
  if (!raw) return;
  const [iso, cityId, attractionId] = raw.split('/');
  const key = iso.toUpperCase();
  const guide = byIso2.get(key) || byIso3.get(key);
  if (!guide) {
    const dest = findDest(key);
    if (dest) openPlace(dest, null);
    return;
  }
  const city = guide.cities.find((item) => item.id === cityId);
  const attraction = city?.attractions.find((item) => item.id === attractionId);
  openGuide(guide, {
    cityId: city?.id,
    attractionId: attraction?.id,
    fly: attraction ? 'sight' : city ? 'city' : 'country',
  });
}

function markerElement(d) {
  const button = document.createElement('button');
  button.type = 'button';
  button.className = `marker ${d.kind}${d.showLabel ? ' show-label' : ''}${d.active ? ' is-active' : ''}`;
  const owner = d.guide?.name || d.dest?.nameZh || d.name;
  button.setAttribute('aria-label', `${d.name}，${owner}`);
  button.innerHTML = `<span class="dot"></span><span class="name">${esc(d.label)}</span>`;
  button.addEventListener('click', (event) => {
    event.stopPropagation();
    if (d.kind === 'micro') openPlace(d.dest, { lat: d.lat, lng: d.lng });
    else if (d.kind === 'niche') {
      if (d.dest?.guide || findGuide(d.dest)) {
        const guide = d.dest.guide || findGuide(d.dest);
        openGuide(guide, { fly: 'niche', nicheId: d.spot.id });
      } else {
        openPlace(d.dest, { lat: d.lat, lng: d.lng });
        state.active.nicheId = d.spot.id;
        renderPanel();
      }
    } else if (d.attraction) openGuide(d.guide, { cityId: d.city.id, attractionId: d.attraction.id, fly: 'sight' });
    else openGuide(d.guide, { cityId: d.city.id, fly: 'city' });
  });
  return button;
}

function revealLoader() {
  els.loader.classList.add('is-hidden');
}

function showFatal(message) {
  els.loaderTitle.textContent = '地球没有展开';
  els.loaderSub.textContent = message;
  els.retry.hidden = false;
  els.loader.classList.remove('is-hidden');
}

function addClouds() {
  const loader = new THREE.TextureLoader();
  loader.load(asset('textures/earth-clouds.png'), (texture) => {
    texture.colorSpace = THREE.SRGBColorSpace;
    const radius = globe.getGlobeRadius() * 1.012;
    cloudsMesh = new THREE.Mesh(
      new THREE.SphereGeometry(radius, 64, 64),
      new THREE.MeshPhongMaterial({
        map: texture,
        transparent: true,
        depthWrite: false,
        opacity: 0.52,
      }),
    );
    cloudsMesh.renderOrder = 2;
    globe.scene().add(cloudsMesh);
  });
}

function spinClouds() {
  if (cloudsMesh && !motion.matches) cloudsMesh.rotation.y += 0.00032;
  requestAnimationFrame(spinClouds);
}

function paintAtlasOceans() {
  const material = globe.globeMaterial();
  const image = material.map?.image;
  if (!image || material.userData.atlasPainted) return false;
  const canvas = document.createElement('canvas');
  canvas.width = image.width || image.videoWidth;
  canvas.height = image.height || image.videoHeight;
  if (!canvas.width || !canvas.height) return false;
  const ctx = canvas.getContext('2d');
  ctx.drawImage(image, 0, 0, canvas.width, canvas.height);
  const frame = ctx.getImageData(0, 0, canvas.width, canvas.height);
  const px = frame.data;
  for (let i = 0; i < px.length; i += 4) {
    const r = px[i];
    const g = px[i + 1];
    const b = px[i + 2];
    const ice = r > 190 && g > 190 && b > 190;
    const ocean = !ice && b > r + 14 && b > g + 2 && r < 150;
    if (ocean) {
      px[i] = Math.min(255, r * 0.35 + 46);
      px[i + 1] = Math.min(255, g * 0.55 + 118);
      px[i + 2] = Math.min(255, b * 0.45 + 150);
    } else if (!ice) {
      px[i] = Math.min(255, r * 1.04 + 10);
      px[i + 1] = Math.min(255, g * 1.03 + 8);
      px[i + 2] = Math.min(255, b * 0.9 + 4);
    }
  }
  ctx.putImageData(frame, 0, 0);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = globe.renderer().capabilities.getMaxAnisotropy();
  material.map = texture;
  material.color = new THREE.Color('#ffffff');
  material.needsUpdate = true;
  material.userData.atlasPainted = true;
  return true;
}

function tuneLights() {
  globe.lights().forEach((light) => {
    if (light.isAmbientLight) light.intensity = Math.PI * 1.25;
    if (light.isDirectionalLight) {
      light.intensity = Math.PI * 0.42;
      light.position.set(1.5, 0.55, 1.15);
    }
  });
  const material = globe.globeMaterial();
  const maxAniso = globe.renderer().capabilities.getMaxAnisotropy();
  if (material.bumpScale !== undefined) material.bumpScale = 3.2;
  if (material.shininess !== undefined) material.shininess = 2;
  if (material.map) material.map.anisotropy = maxAniso;
  if (material.bumpMap) material.bumpMap.anisotropy = maxAniso;
  if (!paintAtlasOceans()) {
    const wait = () => {
      if (!paintAtlasOceans()) requestAnimationFrame(wait);
    };
    requestAnimationFrame(wait);
  }
}

function renderChips() {
  if (state.view === 'visited') {
    const visited = guides.filter((guide) => guide.visited);
    els.dockLabel.textContent = `已去过 ${visited.length} 国`;
    els.chips.innerHTML = visited.map((guide) => `
      <button type="button" class="chip is-visited" data-iso="${esc(guide.iso2)}" aria-pressed="false">${esc(guide.name)}</button>
    `).join('');
    return;
  }
  if (state.view === 'bloggers') {
    els.dockLabel.textContent = state.bloggerId ? '博主路线' : 'B站博主';
    els.chips.innerHTML = bloggers.map((blogger) => `
      <button type="button" class="chip" data-blogger="${esc(blogger.id)}" aria-pressed="false">${esc(blogger.name)}</button>
    `).join('');
    return;
  }
  els.dockLabel.textContent = `${guides.length} 国已上线`;
  els.chips.innerHTML = guides.map((guide) => `
    <button type="button" class="chip ${guide.visited ? 'is-visited' : ''}" data-iso="${esc(guide.iso2)}" aria-pressed="false">${esc(guide.name)}</button>
  `).join('');
}

function bindUi() {
  els.filters.addEventListener('click', (event) => {
    const button = event.target.closest('[data-view]');
    if (!button) return;
    setView(button.dataset.view);
  });

  els.chips.addEventListener('click', (event) => {
    const button = event.target.closest('.chip');
    if (!button) return;
    if (button.dataset.blogger) {
      focusBlogger(button.dataset.blogger);
      return;
    }
    const guide = byIso2.get(button.dataset.iso);
    if (guide) openGuide(guide, { fly: 'country' });
  });

  els.panel.addEventListener('click', (event) => {
    const link = event.target.closest('a.watch-link, a.hero-credit, a.blogger-cover');
    if (link) return;
    const button = event.target.closest('[data-action]');
    if (!button) return;
    const { action, city, sight, iso, niche, blogger } = button.dataset;
    if (action === 'close') closePanel();
    if (action === 'city') openGuide(state.active.guide, { cityId: city, fly: 'city' });
    if (action === 'sight') openGuide(state.active.guide, { cityId: city, attractionId: sight, fly: 'sight' });
    if (action === 'open') {
      const guide = byIso2.get(iso);
      if (guide) openGuide(guide, { fly: 'country' });
    }
    if (action === 'niche') {
      const spot = nicheSpots(state.active).find((item) => item.id === niche);
      if (!spot) return;
      state.active.nicheId = spot.id;
      renderPanel({ keepScroll: true });
      syncMarkers();
      if (Number.isFinite(spot.lat) && Number.isFinite(spot.lng)) {
        flyTo({ lat: spot.lat, lng: spot.lng, altitude: 0.78 });
      }
    }
    if (action === 'blogger') focusBlogger(blogger);
  });

  els.rotate.addEventListener('click', () => {
    state.rotating = !state.rotating;
    globe.controls().autoRotate = state.rotating;
    syncRotate();
  });
  els.reset.addEventListener('click', () => closePanel({ flyHome: true }));
  els.retry.addEventListener('click', () => location.reload());

  els.globe.addEventListener('pointerdown', () => {
    if (state.rotating) stopRotate();
  });

  els.search.addEventListener('focus', updateSearch);
  els.search.addEventListener('input', () => {
    if (!state.composing) updateSearch();
  });
  els.search.addEventListener('compositionstart', () => { state.composing = true; });
  els.search.addEventListener('compositionend', () => {
    state.composing = false;
    updateSearch();
  });
  els.form.addEventListener('submit', (event) => {
    event.preventDefault();
    const item = state.results[Math.max(state.cursor, 0)];
    if (item) choose(item);
  });
  els.search.addEventListener('keydown', (event) => {
    if (els.results.hidden || !state.results.length) return;
    if (event.key === 'ArrowDown') {
      event.preventDefault();
      state.cursor = (state.cursor + 1) % state.results.length;
      renderSearch(els.search.value.trim());
    } else if (event.key === 'ArrowUp') {
      event.preventDefault();
      state.cursor = (state.cursor - 1 + state.results.length) % state.results.length;
      renderSearch(els.search.value.trim());
    } else if (event.key === 'Enter' && state.results[state.cursor]) {
      event.preventDefault();
      choose(state.results[state.cursor]);
    }
  });
  els.results.addEventListener('mousedown', (event) => event.preventDefault());
  els.results.addEventListener('click', (event) => {
    const button = event.target.closest('[data-index]');
    if (!button) return;
    choose(state.results[Number(button.dataset.index)]);
  });
  document.addEventListener('pointerdown', (event) => {
    if (!els.form.contains(event.target)) closeSearch();
  });
  window.addEventListener('keydown', (event) => {
    const tag = document.activeElement?.tagName;
    if (event.key === '/' && tag !== 'INPUT' && tag !== 'TEXTAREA') {
      event.preventDefault();
      els.search.focus();
    } else if (event.key === 'Escape') {
      if (!els.results.hidden) closeSearch();
      else if (state.active) closePanel();
    }
  });
  window.addEventListener('resize', layout);
  window.addEventListener('hashchange', () => {
    const raw = decodeURIComponent(location.hash.replace(/^#/, ''));
    if (!raw) {
      if (state.active) closePanel();
      return;
    }
    const [iso, cityId = '', attractionId = ''] = raw.split('/');
    const key = iso.toUpperCase();
    const current = (state.active?.iso2 || state.active?.iso3 || '').toUpperCase();
    const same = current === key
      && (state.active?.cityId || '') === cityId
      && (state.active?.attractionId || '') === attractionId;
    if (!same) applyHash();
  });
}

function setupGlobe() {
  globe = new Globe(els.globe, {
    animateIn: false,
    rendererConfig: {
      antialias: true,
      alpha: true,
      powerPreference: 'high-performance',
      failIfMajorPerformanceCaveat: false,
    },
  })
    .globeImageUrl(asset('textures/earth-day.jpg'))
    .bumpImageUrl(asset('textures/earth-topology.png'))
    .backgroundColor('rgba(0,0,0,0)')
    .showAtmosphere(true)
    .atmosphereColor('#f6d7a4')
    .atmosphereAltitude(0.24)
    .polygonsData(features)
    .polygonCapCurvatureResolution(4)
    .polygonSideColor(() => 'rgba(91, 70, 54, 0.28)')
    .polygonsTransitionDuration(motion.matches ? 0 : 280)
    .polygonLabel((feature) => {
      const dest = destFromFeature(feature);
      const name = displayName(dest);
      const bits = [];
      if (isVisited(dest)) bits.push('已去过');
      bits.push(findGuide(dest) ? '查看旅行指南' : '小众景点与博主足迹');
      return `<div class="tip"><strong>${esc(name)}</strong><span>${esc(bits.join(' · '))}</span></div>`;
    })
    .onPolygonHover((feature) => {
      const next = feature ? featureId(feature) : null;
      if (next === state.hoverId) return;
      state.hoverId = next;
      paint();
    })
    .onPolygonClick((feature, _event, coords) => {
      openPlace(destFromFeature(feature), coords);
    })
    .htmlLat('lat')
    .htmlLng('lng')
    .htmlAltitude(0.012)
    .htmlTransitionDuration(0)
    .htmlElement(markerElement)
    .htmlElementVisibilityModifier((el, visible) => {
      el.style.opacity = visible ? '1' : '0';
      el.style.pointerEvents = visible ? 'auto' : 'none';
    })
    .ringsData([])
    .ringLat('lat')
    .ringLng('lng')
    .ringAltitude(0.003)
    .ringColor(() => ['rgba(214, 104, 67, 0.7)', 'rgba(224, 164, 59, 0)'])
    .ringMaxRadius(2.4)
    .ringPropagationSpeed(1.5)
    .ringRepeatPeriod(1500)
    .onGlobeReady(() => {
      tuneLights();
      revealLoader();
    });

  const controls = globe.controls();
  controls.autoRotate = state.rotating;
  controls.autoRotateSpeed = 0.28;
  controls.enableDamping = true;
  controls.dampingFactor = 0.08;
  controls.enablePan = false;
  controls.minDistance = globe.getGlobeRadius() * 1.2;
  controls.maxDistance = globe.getGlobeRadius() * 3.9;
  controls.zoomSpeed = 0.55;
  controls.rotateSpeed = 0.48;
  globe.renderer().setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.75));
  layout();
  paint();
  syncMarkers();
  flyTo(HOME);
  addClouds();
  spinClouds();
  setTimeout(revealLoader, 8000);
}

function indexDestinations(geoFeatures, microstates) {
  destinations = [];
  destByKey.clear();
  geoFeatures.forEach((feature) => {
    const p = feature.properties;
    const dest = {
      iso2: p.iso2 || '',
      iso3: p.iso3,
      nameZh: SHORT[p.iso2] || SHORT[p.iso3] || p.nameZh,
      nameEn: p.nameEn,
      continent: p.continent,
      feature,
      micro: false,
    };
    destinations.push(dest);
    if (dest.iso2) destByKey.set(dest.iso2, dest);
    if (dest.iso3) destByKey.set(dest.iso3, dest);
  });
  microstates.forEach((item) => {
    const dest = {
      iso2: item.iso2,
      iso3: item.iso3,
      nameZh: item.nameZh,
      nameEn: item.nameEn,
      continent: item.continent,
      lat: item.lat,
      lng: item.lng,
      micro: true,
    };
    destinations.push(dest);
    destByKey.set(dest.iso2, dest);
    destByKey.set(dest.iso3, dest);
  });
}

async function main() {
  bindUi();
  syncRotate();
  try {
    const [geoRes, guideRes, nicheRes, bloggerRes, microRes, heroRes] = await Promise.all([
      fetch(asset('data/countries.geojson')),
      fetch(asset('data/guides.json')),
      fetch(asset('data/niche-spots.json')),
      fetch(asset('data/bloggers.json')),
      fetch(asset('data/microstates.json')),
      fetch(asset('data/heroes.json')),
    ]);
    if (![geoRes, guideRes, nicheRes, bloggerRes, microRes, heroRes].every((res) => res.ok)) {
      throw new Error('bad status');
    }
    const geo = await geoRes.json();
    const guideData = await guideRes.json();
    const nicheData = await nicheRes.json();
    const bloggerData = await bloggerRes.json();
    const microData = await microRes.json();
    const heroData = await heroRes.json();
    features = geo.features || [];
    guides = guideData.countries || [];
    bloggers = bloggerData.bloggers || [];
    bloggerEntries = bloggerData.entries || [];
    Object.entries(nicheData).forEach(([key, value]) => nicheByKey.set(key, value));
    Object.entries(heroData).forEach(([key, value]) => heroesByIso2.set(key, value));
    guides.forEach((guide) => {
      byIso2.set(guide.iso2, guide);
      byIso3.set(guide.iso3, guide);
    });
    indexDestinations(features, microData.countries || []);
    buildSearch();
    renderChips();
    setupGlobe();
    applyHash();
  } catch (error) {
    console.error(error);
    showFatal('指南数据没有载入。请通过本地服务器打开这个站点，然后重试。');
  }
}

main();
