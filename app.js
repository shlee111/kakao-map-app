// === 전역 변수 ===
let map;
let originMarker = null;
let destMarker = null;
let routeLine = null;
let originCoord = null;
let destCoord = null;
let evMarkers = [];
let evCircle = null;
let evCenterMarker = null;
let evMode = false;
let evRadius = 5000;
let evStationsData = [];
let activeInfoWindow = null;
let highlightedItem = null;
let currentFilter = 'all';

// === 사업자 정보 매핑 (busiId 기준) ===
const BUSI_MAP = {
  'ME': { label: '환경부',         color: '#27ae60', emoji: '🌿' },
  'HE': { label: '한국전력',       color: '#f39c12', emoji: '⚡' },
  'EV': { label: '에버온',         color: '#8e44ad', emoji: '🟣' },
  'GS': { label: 'GS칼텍스',       color: '#2980b9', emoji: '🔵' },
  'SK': { label: 'SK일렉링크',     color: '#e74c3c', emoji: '🔴' },
  'JE': { label: '제주전기차',     color: '#16a085', emoji: '🟢' },
  'BE': { label: '브라이트(워터)', color: '#1abc9c', emoji: '💧' },
  'KC': { label: '한국자동차환경협회', color: '#e67e22', emoji: '🟠' },
  'PO': { label: '포스코ICT',      color: '#2c3e50', emoji: '⬛' },
  'HS': { label: '현대오일뱅크',   color: '#c0392b', emoji: '🔴' },
  'KP': { label: 'KT',             color: '#3498db', emoji: '🔵' },
  'AH': { label: '아하',           color: '#e74c3c', emoji: '🅰' },
  'AL': { label: '아론',           color: '#9b59b6', emoji: '🟣' },
  'AM': { label: '아마노코리아',   color: '#2ecc71', emoji: '🟢' },
  'BN': { label: '비나텍',         color: '#f1c40f', emoji: '🟡' },
  'CV': { label: '채비',           color: '#e74c3c', emoji: '🔴' },
  'CP': { label: '차지포인트',     color: '#3498db', emoji: '🔵' },
};

function getBusiInfo(busiId) {
  return BUSI_MAP[busiId] || { label: busiId || '기타', color: '#95a5a6', emoji: '⚪' };
}

// 충전기 타입 분류
function getChargerSpeed(chgerType) {
  const fast = ['01', '03', '04', '05', '06'];
  return fast.includes(String(chgerType)) ? 'fast' : 'slow';
}

function getChargerLabel(chgerType) {
  return {
    '01': 'DC차데모', '02': 'AC완속', '03': 'DC차데모+AC3상',
    '04': 'DC콤보', '05': 'DC차데모+DC콤보',
    '06': 'DC차데모+AC3상+DC콤보', '07': 'AC3상', '08': 'AC완속(완속)'
  }[String(chgerType)] || '기타';
}

// 충전소 그룹핑 (statId 기준)
function groupStations(items) {
  const gmap = {};
  items.forEach(item => {
    const id = item.statId;
    if (!gmap[id]) {
      gmap[id] = {
        statId: id,
        statNm: item.statNm,
        addr: item.addr,
        lat: item.lat,
        lng: item.lng,
        busiId: item.busiId,
        busiNm: item.busiNm,
        hasFast: false,
        hasSlow: false,
        hasAvailable: false,
        chargers: []
      };
    }
    const speed = getChargerSpeed(item.chgerType);
    if (speed === 'fast') gmap[id].hasFast = true;
    else gmap[id].hasSlow = true;
    if (item.stat === '2') gmap[id].hasAvailable = true;
    gmap[id].chargers.push(item);
  });
  return Object.values(gmap);
}

function getGroupStat(group) {
  return group.chargers.some(c => c.stat === '2') ? '2' : '9';
}

// 마커 이미지: 사업자 색상 기반 SVG 커스텀 마커
function getMarkerImage(group) {
  const busi = getBusiInfo(group.busiId);
  const available = getGroupStat(group) === '2';
  const { hasFast, hasSlow } = group;

  // 속도 아이콘
  let speedIcon = '';
  if (hasFast && hasSlow) speedIcon = '±';
  else if (hasFast) speedIcon = '⚡';
  else speedIcon = '🔌';

  // SVG 마커 생성 (사업자 색상)
  const fillColor = available ? busi.color : '#aaa';
  const strokeColor = available ? darkenColor(busi.color) : '#777';

  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="36" height="44">
    <path d="M18 2 C9.16 2 2 9.16 2 18 C2 28 18 42 18 42 C18 42 34 28 34 18 C34 9.16 26.84 2 18 2Z"
      fill="${fillColor}" stroke="${strokeColor}" stroke-width="2"/>
    <circle cx="18" cy="18" r="9" fill="white" opacity="0.9"/>
    <text x="18" y="22" text-anchor="middle" font-size="11" font-weight="bold" fill="${fillColor}">${hasFast ? '⚡' : '🔌'}</text>
  </svg>`;

  const encoded = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
  return new kakao.maps.MarkerImage(encoded, new kakao.maps.Size(36, 44), { offset: new kakao.maps.Point(18, 44) });
}

// 색상 어둡게
function darkenColor(hex) {
  const r = parseInt(hex.slice(1,3),16);
  const g = parseInt(hex.slice(3,5),16);
  const b = parseInt(hex.slice(5,7),16);
  return `rgb(${Math.max(0,r-40)},${Math.max(0,g-40)},${Math.max(0,b-40)})`;
}

// 인포윈도우
function makeInfoContent(group) {
  const available = getGroupStat(group) === '2';
  const busi = getBusiInfo(group.busiId);
  const { hasFast, hasSlow } = group;
  const types = [...new Set(group.chargers.map(c => getChargerLabel(c.chgerType)))].join(', ');

  let typeBadges = '';
  if (hasFast) typeBadges += `<span style="padding:2px 6px;border-radius:3px;font-size:11px;font-weight:700;background:#ebf3ff;color:#3182f6;">⚡ 급속</span> `;
  if (hasSlow) typeBadges += `<span style="padding:2px 6px;border-radius:3px;font-size:11px;font-weight:700;background:#e8f8ef;color:#27ae60;">🔌 완속</span>`;

  return `<div style="padding:8px;font-size:13px;min-width:200px;">
    <div style="display:flex;align-items:center;gap:6px;margin-bottom:4px;">
      <span style="display:inline-block;width:10px;height:10px;border-radius:50%;background:${busi.color};flex-shrink:0;"></span>
      <b>${group.statNm}</b>
    </div>
    <div style="font-size:11px;color:#888;margin-bottom:2px;">${busi.label}</div>
    <div style="font-size:12px;color:#666;margin-bottom:6px;">${group.addr}</div>
    <div style="display:flex;gap:6px;align-items:center;flex-wrap:wrap;">
      ${typeBadges}
      <span style="padding:2px 6px;border-radius:3px;font-size:11px;font-weight:700;
        background:${available?'#e8f8ef':'#fdecea'};color:${available?'#27ae60':'#e74c3c'};">
        ${available?'충전가능':'사용불가'}
      </span>
    </div>
    <div style="margin-top:4px;font-size:11px;color:#aaa;">총 ${group.chargers.length}기 · ${types}</div>
  </div>`;
}

// === 1. 초기화 ===
async function init() {
  const res = await fetch('/api/config');
  const { kakaoJsKey } = await res.json();
  const script = document.createElement('script');
  script.src = `//dapi.kakao.com/v2/maps/sdk.js?appkey=${kakaoJsKey}&autoload=false&libraries=services`;
  script.onload = () => {
    kakao.maps.load(() => {
      initMap();
      setupSearch();
      setupEvButton();
      setupFilterButtons();
      setupResize();
    });
  };
  document.head.appendChild(script);
}

// === 2. 지도 ===
function initMap() {
  const container = document.getElementById('map');
  map = new kakao.maps.Map(container, {
    center: new kakao.maps.LatLng(37.5665, 126.9780),
    level: 6
  });
}

// === 3. 리사이즈 ===
function setupResize() {
  const handle = document.getElementById('resize-handle');
  const sidebar = document.getElementById('sidebar');
  const MIN_WIDTH = 260, MAX_WIDTH = 600;
  let isResizing = false, startX, startWidth;

  handle.addEventListener('mousedown', (e) => {
    isResizing = true; startX = e.clientX; startWidth = sidebar.offsetWidth;
    handle.classList.add('dragging');
    document.body.style.cursor = 'col-resize';
    document.body.style.userSelect = 'none';
    e.preventDefault();
  });
  document.addEventListener('mousemove', (e) => {
    if (!isResizing) return;
    const newWidth = Math.min(MAX_WIDTH, Math.max(MIN_WIDTH, startWidth + (e.clientX - startX)));
    sidebar.style.width = newWidth + 'px';
    if (map) kakao.maps.event.trigger(map, 'resize');
  });
  document.addEventListener('mouseup', () => {
    if (!isResizing) return;
    isResizing = false;
    handle.classList.remove('dragging');
    document.body.style.cursor = '';
    document.body.style.userSelect = '';
  });
}

// === 4. 필터 ===
function setupFilterButtons() {
  document.querySelectorAll('.filter-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('.filter-btn').forEach(b => b.classList.remove('active'));
      btn.classList.add('active');
      currentFilter = btn.dataset.filter;
      renderEvList(evStationsData);
    });
  });
}

// === 5. EV 버튼 ===
function setupEvButton() {
  const btn = document.getElementById('ev-btn');
  const radiusSlider = document.getElementById('ev-radius-slider');
  const radiusLabel = document.getElementById('ev-radius-label');

  radiusSlider.addEventListener('input', () => {
    evRadius = parseInt(radiusSlider.value) * 1000;
    radiusLabel.textContent = radiusSlider.value + ' km';
    if (evCircle) evCircle.setRadius(evRadius);
  });

  btn.addEventListener('click', () => {
    if (evMarkers.length > 0 || evCenterMarker) {
      clearEv();
      btn.textContent = '⚡ 기준점 찍기';
      btn.style.background = '';
      evMode = false;
      map.setCursor('');
      return;
    }
    if (!evMode) {
      evMode = true;
      btn.textContent = '📍 지도를 클릭해 기준점 설정';
      btn.style.background = '#e67e22';
      map.setCursor('crosshair');
    }
  });

  kakao.maps.event.addListener(map, 'click', async (mouseEvent) => {
    if (!evMode) return;
    const latlng = mouseEvent.latLng;
    clearEv();

    evCenterMarker = new kakao.maps.Marker({
      position: latlng, map: map, title: '검색 기준점',
      image: new kakao.maps.MarkerImage(
        'https://maps.google.com/mapfiles/ms/icons/yellow-dot.png',
        new kakao.maps.Size(40, 40)
      ),
      zIndex: 10
    });

    evCircle = new kakao.maps.Circle({
      center: latlng, radius: evRadius,
      strokeWeight: 2, strokeColor: '#3182f6', strokeOpacity: 0.7,
      strokeStyle: 'dashed', fillColor: '#3182f6', fillOpacity: 0.07
    });
    evCircle.setMap(map);

    evMode = false;
    map.setCursor('');
    btn.textContent = '⚡ 검색 중...';
    btn.style.background = '#3182f6';
    btn.disabled = true;

    try {
      const lat = latlng.getLat(), lng = latlng.getLng();
      const res = await fetch(`/api/ev-stations?lat=${lat}&lng=${lng}&radius=${evRadius}`);
      const data = await res.json();
      const items = data.items?.item || [];

      if (items.length === 0) {
        alert(`반경 ${evRadius/1000}km 내 EV 충전소가 없습니다.`);
        btn.textContent = '⚡ 기준점 찍기';
        btn.style.background = '';
        btn.disabled = false;
        return;
      }

      evStationsData = groupStations(items);
      renderEvMarkers(evStationsData);
      renderEvList(evStationsData);
      renderBusiLegend(evStationsData);
      document.getElementById('ev-list-section').style.display = 'block';
      btn.textContent = `🗑️ EV 충전소 지우기 (${evStationsData.length}개소)`;
      btn.style.background = '#e74c3c';
    } catch (err) {
      alert('EV 충전소 검색 실패: ' + err.message);
      btn.textContent = '⚡ 기준점 찍기';
      btn.style.background = '';
    } finally {
      btn.disabled = false;
    }
  });
}

// === 6. 마커 렌더링 ===
function renderEvMarkers(groups) {
  evMarkers.forEach(m => m.marker.setMap(null));
  evMarkers = [];

  groups.forEach((group, idx) => {
    const pos = new kakao.maps.LatLng(parseFloat(group.lat), parseFloat(group.lng));
    const marker = new kakao.maps.Marker({
      position: pos, map: map, title: group.statNm,
      image: getMarkerImage(group)
    });

    const infowindow = new kakao.maps.InfoWindow({ content: makeInfoContent(group) });

    kakao.maps.event.addListener(marker, 'click', () => {
      openInfoWindow(infowindow, marker);
      highlightListItem(idx);
    });

    evMarkers.push({ marker, infowindow, idx });
  });
}

// === 7. 리스트 렌더링 ===
function renderEvList(groups) {
  const listEl = document.getElementById('ev-list');
  const titleEl = document.getElementById('ev-list-title');

  let filtered = groups;
  if (currentFilter === 'available') filtered = groups.filter(g => getGroupStat(g) === '2');
  else if (currentFilter === 'fast')  filtered = groups.filter(g => g.hasFast);
  else if (currentFilter === 'slow')  filtered = groups.filter(g => g.hasSlow);

  titleEl.textContent = `충전소 목록 (${filtered.length}개소)`;

  if (filtered.length === 0) {
    listEl.innerHTML = '<div style="padding:16px;text-align:center;color:#aaa;font-size:13px;">해당 충전소가 없습니다</div>';
    return;
  }

  listEl.innerHTML = filtered.map((group) => {
    const available = getGroupStat(group) === '2';
    const originalIdx = evStationsData.indexOf(group);
    const busi = getBusiInfo(group.busiId);
    const { hasFast, hasSlow } = group;
    return `
      <div class="ev-list-item" data-idx="${originalIdx}">
        <div class="ev-busi-dot" style="background:${busi.color};" title="${busi.label}"></div>
        <div class="ev-item-info">
          <div class="ev-item-name">${group.statNm}</div>
          <div class="ev-item-busi">${busi.label}</div>
          <div class="ev-item-addr">${group.addr}</div>
        </div>
        <div class="ev-item-badges">
          ${hasFast ? '<span class="ev-item-badge fast">⚡급속</span>' : ''}
          ${hasSlow ? '<span class="ev-item-badge slow">🔌완속</span>' : ''}
          <span class="ev-item-badge ${available ? 'available' : 'unavailable'}">${available ? '가능' : '불가'}</span>
        </div>
      </div>
    `;
  }).join('');

  listEl.querySelectorAll('.ev-list-item').forEach(item => {
    item.addEventListener('click', () => {
      const idx = parseInt(item.dataset.idx);
      const markerObj = evMarkers[idx];
      if (!markerObj) return;
      map.panTo(markerObj.marker.getPosition());
      openInfoWindow(markerObj.infowindow, markerObj.marker);
      highlightListItem(idx);
    });
  });
}

// === 8. 사업자 범례 동적 생성 ===
function renderBusiLegend(groups) {
  const legendEl = document.getElementById('ev-busi-legend');
  const seen = {};
  groups.forEach(g => { seen[g.busiId] = getBusiInfo(g.busiId); });

  legendEl.innerHTML = Object.entries(seen).map(([id, info]) => `
    <span class="legend-item">
      <span style="display:inline-block;width:10px;height:10px;border-radius:50%;background:${info.color};"></span>
      ${info.label}
    </span>
  `).join('');
}

function openInfoWindow(infowindow, marker) {
  if (activeInfoWindow) activeInfoWindow.close();
  infowindow.open(map, marker);
  activeInfoWindow = infowindow;
}

function highlightListItem(idx) {
  if (highlightedItem) highlightedItem.classList.remove('highlighted');
  const item = document.querySelector(`.ev-list-item[data-idx="${idx}"]`);
  if (item) {
    item.classList.add('highlighted');
    item.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
    highlightedItem = item;
  }
}

function clearEv() {
  evMarkers.forEach(m => m.marker.setMap(null));
  evMarkers = [];
  evStationsData = [];
  if (activeInfoWindow) { activeInfoWindow.close(); activeInfoWindow = null; }
  if (evCircle) { evCircle.setMap(null); evCircle = null; }
  if (evCenterMarker) { evCenterMarker.setMap(null); evCenterMarker = null; }
  document.getElementById('ev-list-section').style.display = 'none';
  document.getElementById('ev-list').innerHTML = '';
}

// === 검색 ===
function setupSearch() {
  const ps = new kakao.maps.services.Places();
  setupSearchInput('originInput', 'originResults', ps, (place) => {
    originCoord = { x: place.x, y: place.y };
    if (originMarker) originMarker.setMap(null);
    originMarker = new kakao.maps.Marker({ position: new kakao.maps.LatLng(place.y, place.x), map });
    map.setCenter(new kakao.maps.LatLng(place.y, place.x));
  });
  setupSearchInput('destInput', 'destResults', ps, (place) => {
    destCoord = { x: place.x, y: place.y };
    if (destMarker) destMarker.setMap(null);
    destMarker = new kakao.maps.Marker({
      position: new kakao.maps.LatLng(place.y, place.x), map,
      image: new kakao.maps.MarkerImage('https://t1.daumcdn.net/mapjsapi/images/marker.png', new kakao.maps.Size(29, 42))
    });
  });
  document.getElementById('searchBtn').addEventListener('click', findRoute);
}

function setupSearchInput(inputId, resultsId, ps, onSelect) {
  const input = document.getElementById(inputId);
  const resultsBox = document.getElementById(resultsId);
  let debounce;
  input.addEventListener('input', () => {
    clearTimeout(debounce);
    const keyword = input.value.trim();
    if (!keyword) { resultsBox.classList.remove('active'); return; }
    debounce = setTimeout(() => {
      ps.keywordSearch(keyword, (data, status) => {
        if (status !== kakao.maps.services.Status.OK) {
          resultsBox.innerHTML = '<div class="result-item">검색 결과 없음</div>';
          resultsBox.classList.add('active'); return;
        }
        resultsBox.innerHTML = data.slice(0, 5).map((place, i) => `
          <div class="result-item" data-idx="${i}">
            <div class="name">${place.place_name}</div>
            <div class="address">${place.road_address_name || place.address_name}</div>
          </div>`).join('');
        resultsBox.classList.add('active');
        resultsBox.querySelectorAll('.result-item').forEach(item => {
          item.addEventListener('click', () => {
            const place = data[item.dataset.idx];
            input.value = place.place_name;
            resultsBox.classList.remove('active');
            onSelect(place);
          });
        });
      });
    }, 300);
  });
}

async function findRoute() {
  if (!originCoord || !destCoord) { alert('출발지와 도착지를 모두 선택해주세요!'); return; }
  const btn = document.getElementById('searchBtn');
  btn.disabled = true; btn.textContent = '경로 검색 중...';
  try {
    const res = await fetch(`/api/directions?origin=${originCoord.x},${originCoord.y}&destination=${destCoord.x},${destCoord.y}`);
    const data = await res.json();
    if (!data.routes?.length) { alert('경로를 찾을 수 없습니다.'); return; }
    drawRoute(data.routes[0]);
  } catch (err) {
    alert('경로 검색 실패: ' + err.message);
  } finally {
    btn.disabled = false; btn.textContent = '경로 찾기';
  }
}

function drawRoute(route) {
  if (routeLine) routeLine.setMap(null);
  const linePath = [];
  route.sections.forEach(s => s.roads.forEach(r => {
    for (let i = 0; i < r.vertexes.length; i += 2)
      linePath.push(new kakao.maps.LatLng(r.vertexes[i+1], r.vertexes[i]));
  }));
  routeLine = new kakao.maps.Polyline({ path: linePath, strokeWeight: 6, strokeColor: '#3182f6', strokeOpacity: 0.85, strokeStyle: 'solid' });
  routeLine.setMap(map);
  const bounds = new kakao.maps.LatLngBounds();
  linePath.forEach(l => bounds.extend(l));
  map.setBounds(bounds);

  const info = document.getElementById('routeInfo');
  info.innerHTML = `
    <div class="label">거리</div><div class="value">${(route.summary.distance/1000).toFixed(1)} km</div>
    <div class="label">예상 소요시간</div><div class="value">${Math.round(route.summary.duration/60)}분</div>
    <div class="label">통행료</div><div class="value">${route.summary.fare.toll.toLocaleString()}원</div>
    <div class="label">예상 택시비</div><div class="value">${route.summary.fare.taxi.toLocaleString()}원</div>
  `;
  info.classList.add('active');
}

init();
