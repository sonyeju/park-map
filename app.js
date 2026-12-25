(function () {
  'use strict';

  // ===== State =====
  const state = {
    mode: 'overall', // 'overall' | 'wheelchair' | 'elderly' | 'children'
    region: 'all',
    tier: 'all', // 'all' | 'excellent' | 'good' | 'caution'
    query: '',
    sortBy: 'score-desc', // 'score-desc' | 'score-asc' | 'distance'
    selectedId: null,
    userLoc: null, // { lat, lng }
    tileProvider: 'osmkr', // 'osmkr' | 'esri'
    mobileExpanded: false,
  };

  let baseTileLayer = null;
  let fallbackTriggered = false;

  const TILE_PROVIDERS = {
    osmkr: {
      url: 'https://tiles.osm.kr/hot/{z}/{x}/{y}.png',
      maxZoom: 19,
      attribution: '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a> &middot; OSM Korea',
      soft: true,
    },
    esri: {
      url: 'https://server.arcgisonline.com/ArcGIS/rest/services/World_Street_Map/MapServer/tile/{z}/{y}/{x}',
      maxZoom: 19,
      attribution: 'Tiles &copy; Esri',
      soft: false,
    },
  };

  const MODE_LABEL = {
    overall: '종합',
    wheelchair: '휠체어',
    elderly: '노인',
    children: '아동',
  };

  // ===== DOM Refs =====
  const el = {
    map: document.getElementById('map'),
    mapFallback: document.getElementById('mapFallback'),
    sidebar: document.getElementById('sidebar'),
    mobileToggleBtn: document.getElementById('mobileToggleBtn'),
    searchInput: document.getElementById('searchInput'),
    searchClear: document.getElementById('searchClear'),
    nearestBtn: document.getElementById('nearestBtn'),
    resultCount: document.getElementById('resultCount'),
    sortToggle: document.getElementById('sortToggle'),
    sortLabel: document.getElementById('sortLabel'),
    parkList: document.getElementById('parkList'),
    regionStrip: document.getElementById('regionStrip'),
    tileToggleBtn: document.getElementById('tileToggleBtn'),
    tileToggleLabel: document.getElementById('tileToggleLabel'),
    aboutBtn: document.getElementById('aboutBtn'),
    aboutModal: document.getElementById('aboutModal'),
    aboutClose: document.getElementById('aboutClose'),
    detailDrawer: document.getElementById('detailDrawer'),
    detailHead: document.getElementById('detailHead'),
    detailClose: document.getElementById('detailClose'),
    detailBadges: document.getElementById('detailBadges'),
    detailTitle: document.getElementById('detailTitle'),
    detailAddress: document.getElementById('detailAddress'),
    detailHeroScore: document.getElementById('detailHeroScore'),
    detailHeroTier: document.getElementById('detailHeroTier'),
    detailGroupScores: document.getElementById('detailGroupScores'),
    detailSummary: document.getElementById('detailSummary'),
    detailStrengths: document.getElementById('detailStrengths'),
    detailCautions: document.getElementById('detailCautions'),
    detailTip: document.getElementById('detailTip'),
    detailTags: document.getElementById('detailTags'),
    detailSources: document.getElementById('detailSources'),
    kakaoNavBtn: document.getElementById('kakaoNavBtn'),
    naverNavBtn: document.getElementById('naverNavBtn'),
    toast: document.getElementById('toast'),
  };

  let map = null;
  let userMarker = null;
  const markerMap = new Map();
  let toastTimer = null;

  // ===== Helpers =====
  function showToast(msg) {
    el.toast.textContent = msg;
    el.toast.classList.add('is-show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => {
      el.toast.classList.remove('is-show');
    }, 2600);
  }

  function escapeHtml(str) {
    return String(str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function getScore(park, mode = state.mode) {
    return park.scores[mode];
  }

  function formatScore(val) {
    return Number(val).toFixed(1);
  }

  function formatDistance(km) {
    if (km == null) return '';
    return km < 1 ? `${Math.round(km * 1000)}m` : `${km.toFixed(1)}km`;
  }

  function matchesTier(score, tier) {
    if (tier === 'all') return true;
    if (tier === 'excellent') return score >= 8.5;
    if (tier === 'good') return score >= 7.0;
    if (tier === 'caution') return score < 5.5;
    return true;
  }

  function getFilteredParks() {
    const q = state.query.trim().toLowerCase();

    const filtered = window.PARKS_DATA.filter((park) => {
      if (state.region !== 'all' && park.regionGroup !== state.region) return false;
      const sc = getScore(park);
      if (!matchesTier(sc, state.tier)) return false;
      if (q) {
        const hay = [
          park.name,
          park.region,
          park.type,
          park.address,
          park.verdict,
          ...park.tags,
        ]
          .join(' ')
          .toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    }).map((park) => ({
      park,
      score: getScore(park),
      distanceKm: state.userLoc
        ? window.getDistanceKm(state.userLoc.lat, state.userLoc.lng, park.lat, park.lng)
        : null,
    }));

    filtered.sort((a, b) => {
      if (state.sortBy === 'distance' && a.distanceKm != null && b.distanceKm != null) {
        return a.distanceKm - b.distanceKm;
      }
      if (state.sortBy === 'score-asc') {
        return a.score - b.score || a.park.name.localeCompare(b.park.name, 'ko');
      }
      return b.score - a.score || a.park.name.localeCompare(b.park.name, 'ko');
    });

    return filtered;
  }

  // ===== Map Init =====
  function initMap() {
    if (typeof window.L === 'undefined') {
      el.mapFallback.classList.add('is-visible');
      return;
    }

    map = L.map('map', {
      center: [36.35, 127.8],
      zoom: 7,
      minZoom: 6,
      maxZoom: 18,
      zoomControl: false,
      preferCanvas: false,
    });

    setTileProvider('osmkr');

    L.control.zoom({ position: 'bottomright' }).addTo(map);

    // Desktop initial offset so Korea sits neatly in the visible map area
    if (window.innerWidth > 900) {
      map.setView([36.28, 127.2], 7);
    }

    map.on('zoomend', () => {
      updateMarkerLabels();
    });
  }

  function setTileProvider(providerKey, isAutoFallback = false) {
    if (!map) return;
    const cfg = TILE_PROVIDERS[providerKey];
    if (!cfg) return;

    state.tileProvider = providerKey;
    el.map.classList.toggle('map-tiles-soft', cfg.soft);
    el.tileToggleLabel.textContent = providerKey === 'osmkr' ? 'Esri 지도' : '한국어 지도';

    if (baseTileLayer) {
      map.removeLayer(baseTileLayer);
    }

    const layer = L.tileLayer(cfg.url, {
      maxZoom: cfg.maxZoom,
      attribution: cfg.attribution,
    });

    let tileErrors = 0;
    layer.on('tileerror', () => {
      tileErrors += 1;
      if (providerKey === 'osmkr' && !fallbackTriggered && tileErrors >= 4) {
        fallbackTriggered = true;
        setTileProvider('esri', true);
        showToast('기본 한국어 지도가 차단되어 Esri 지도로 자동 전환했습니다.');
      } else if (providerKey === 'esri' && tileErrors >= 6) {
        el.mapFallback.classList.add('is-visible');
      }
    });
    layer.on('tileload', () => {
      el.mapFallback.classList.remove('is-visible');
    });

    layer.addTo(map);
    baseTileLayer = layer;
    if (isAutoFallback) {
      fallbackTriggered = true;
    }
  }

  function createPinIcon(park, score, isActive) {
    const tier = window.getScoreTier(score);
    const showName = map && map.getZoom() >= 10;
    const html = `
      <div class="park-pin ${isActive ? 'is-active' : ''}" style="--pin-color:${tier.color};">
        ${formatScore(score)}
        ${showName ? `<span class="park-pin-name">${escapeHtml(park.name)}</span>` : ''}
      </div>
    `;
    return L.divIcon({
      className: 'park-marker-wrap',
      html,
      iconSize: [0, 0],
      iconAnchor: [0, 0],
    });
  }

  function syncMarkers(items) {
    if (!map) return;
    const visibleIds = new Set(items.map((x) => x.park.id));

    // Remove hidden markers
    for (const [id, marker] of markerMap.entries()) {
      if (!visibleIds.has(id)) {
        map.removeLayer(marker);
        markerMap.delete(id);
      }
    }

    // Add / update visible markers
    items.forEach(({ park, score }) => {
      const isActive = park.id === state.selectedId;
      const tier = window.getScoreTier(score);
      const tooltipHtml = `
        <strong>${escapeHtml(park.name)}</strong>
        <span style="margin-left:6px;font-weight:900;color:#6ee7b7;">${formatScore(score)}/10</span>
        <div style="font-size:11px;opacity:0.85;margin-top:2px;">${escapeHtml(park.region)} · ${tier.label}</div>
      `;

      if (markerMap.has(park.id)) {
        const marker = markerMap.get(park.id);
        marker.setIcon(createPinIcon(park, score, isActive));
        marker.setZIndexOffset(isActive ? 2000 : Math.round(score * 10));
        marker.setTooltipContent(tooltipHtml);
      } else {
        const marker = L.marker([park.lat, park.lng], {
          icon: createPinIcon(park, score, isActive),
          zIndexOffset: isActive ? 2000 : Math.round(score * 10),
        });
        marker.bindTooltip(tooltipHtml, {
          direction: 'top',
          offset: [0, -34],
          className: 'park-tooltip',
          opacity: 1,
        });
        marker.on('click', () => {
          selectPark(park.id, true);
        });
        marker.addTo(map);
        markerMap.set(park.id, marker);
      }
    });
  }

  function updateMarkerLabels() {
    if (!map) return;
    for (const [id, marker] of markerMap.entries()) {
      const park = window.PARKS_DATA.find((p) => p.id === id);
      if (!park) continue;
      marker.setIcon(createPinIcon(park, getScore(park), id === state.selectedId));
    }
  }

  // ===== Render Region Strip =====
  function renderRegionStrip() {
    el.regionStrip.innerHTML = window.REGION_LIST.map(
      (r) => `
      <button
        type="button"
        class="region-chip ${state.region === r.key ? 'is-active' : ''}"
        data-region="${escapeHtml(r.key)}"
      >${escapeHtml(r.label)}</button>
    `
    ).join('');

    el.regionStrip.querySelectorAll('.region-chip').forEach((btn) => {
      btn.addEventListener('click', () => {
        const key = btn.getAttribute('data-region');
        state.region = key;
        renderRegionStrip();
        renderAll();

        const target = window.REGION_LIST.find((r) => r.key === key);
        if (map && target) {
          const lngOffset = window.innerWidth > 900 && key === 'all' ? -0.6 : 0;
          map.flyTo([target.center[0], target.center[1] + lngOffset], target.zoom, {
            duration: 0.7,
          });
        }
      });
    });
  }

  // ===== Render Sidebar List =====
  function renderList(items) {
    const modeName = MODE_LABEL[state.mode];
    el.resultCount.innerHTML = `<strong>${items.length}</strong>개 공원 · ${modeName} 10점 기준`;

    const sortText =
      state.sortBy === 'distance'
        ? '가까운 순'
        : state.sortBy === 'score-asc'
          ? '점수 낮은 순'
          : '점수 높은 순';
    el.sortLabel.textContent = sortText;

    if (!items.length) {
      el.parkList.innerHTML = `
        <div class="empty-state">
          조건에 맞는 공원이 없습니다.<br />
          지역이나 점수 필터를 넓혀보세요.
        </div>
      `;
      return;
    }

    el.parkList.innerHTML = items
      .map(({ park, score, distanceKm }) => {
        const tier = window.getScoreTier(score);
        const isSelected = park.id === state.selectedId;
        return `
          <button
            type="button"
            class="park-card ${isSelected ? 'is-selected' : ''}"
            data-id="${escapeHtml(park.id)}"
            role="listitem"
          >
            <div class="score-square" style="background:${tier.color};">
              <span class="score-square-val">${formatScore(score)}</span>
              <span class="score-square-unit">/ 10</span>
            </div>
            <div class="park-card-body">
              <div class="park-card-top">
                <span class="park-card-name">${escapeHtml(park.name)}</span>
                <span class="park-card-region">${escapeHtml(park.region)}</span>
              </div>
              <p class="park-card-verdict">${escapeHtml(park.verdict)}</p>
              <div class="park-card-footer">
                <span class="mini-tag" style="background:${tier.bg};color:${tier.text};">${tier.short}</span>
                ${park.isStudySite ? `<span class="mini-tag is-study">${escapeHtml(park.studyStage || '원논문 조사지')}</span>` : ''}
                ${park.tags[0] ? `<span class="mini-tag">${escapeHtml(park.tags[0])}</span>` : ''}
                ${distanceKm != null ? `<span class="dist-tag">${formatDistance(distanceKm)}</span>` : ''}
              </div>
            </div>
          </button>
        `;
      })
      .join('');

    el.parkList.querySelectorAll('.park-card').forEach((card) => {
      card.addEventListener('click', () => {
        const id = card.getAttribute('data-id');
        selectPark(id, true);
      });
    });
  }

  // ===== Render Detail Drawer =====
  function openDetailDrawer(park) {
    const focusScore = getScore(park, state.mode);
    const tier = window.getScoreTier(focusScore);

    el.detailHead.style.background = `linear-gradient(135deg, ${tier.color} 0%, #0f172a 145%)`;

    const badges = [
      `<span class="head-badge">${escapeHtml(park.region)}</span>`,
      `<span class="head-badge">${escapeHtml(park.type)}</span>`,
    ];
    if (park.isStudySite) {
      badges.push(`<span class="head-badge" style="background:rgba(255,255,255,0.28);">${escapeHtml(park.studyStage || '원논문 조사지')}</span>`);
    }
    el.detailBadges.innerHTML = badges.join('');

    el.detailTitle.textContent = park.name;
    el.detailAddress.textContent = park.address;
    el.detailHeroScore.textContent = formatScore(focusScore);
    el.detailHeroTier.textContent = `${MODE_LABEL[state.mode]} · ${tier.label}`;

    // Target-group 10-point summary strip (NO raw checklist items shown!)
    const groups = [
      { key: 'wheelchair', label: '휠체어' },
      { key: 'elderly', label: '노인' },
      { key: 'children', label: '아동' },
    ];
    el.detailGroupScores.innerHTML = groups
      .map((g) => {
        const sc = park.scores[g.key];
        const gt = window.getScoreTier(sc);
        const isFocus = state.mode === g.key;
        return `
          <div class="group-score-pill ${isFocus ? 'is-focus' : ''}">
            <div class="group-score-label">${g.label}</div>
            <div class="group-score-num" style="color:${gt.color};">${formatScore(sc)}</div>
          </div>
        `;
      })
      .join('');

    el.detailSummary.textContent = park.summary;
    el.detailStrengths.innerHTML = park.strengths
      .map((s) => `<li><span class="bullet-good">●</span><span>${escapeHtml(s)}</span></li>`)
      .join('');
    el.detailCautions.innerHTML = park.cautions
      .map((c) => `<li><span class="bullet-warn">▲</span><span>${escapeHtml(c)}</span></li>`)
      .join('');
    el.detailTip.textContent = park.tip;

    el.detailTags.innerHTML = park.tags
      .map((t) => `<span class="detail-tag">${escapeHtml(t)}</span>`)
      .join('');
    el.detailSources.innerHTML = `<strong>참고 출처:</strong> ${park.sources.map(escapeHtml).join(' · ')}`;

    const encodedName = encodeURIComponent(park.name);
    el.kakaoNavBtn.href = `https://map.kakao.com/link/to/${encodedName},${park.lat},${park.lng}`;
    el.naverNavBtn.href = `https://map.naver.com/p/search/${encodedName}`;

    el.detailDrawer.classList.add('is-open');
  }

  function closeDetailDrawer() {
    state.selectedId = null;
    el.detailDrawer.classList.remove('is-open');
    renderAll();
  }

  function selectPark(id, flyTo = false) {
    const park = window.PARKS_DATA.find((p) => p.id === id);
    if (!park) return;

    state.selectedId = id;
    if (window.innerWidth <= 900) {
      el.sidebar.classList.remove('is-expanded');
      state.mobileExpanded = false;
    }

    openDetailDrawer(park);
    renderAll();

    if (map && flyTo) {
      const targetZoom = Math.max(map.getZoom(), 12);
      map.flyTo([park.lat, park.lng], targetZoom, { duration: 0.65 });
    }
  }

  // ===== Main Render =====
  function renderAll() {
    const items = getFilteredParks();
    renderList(items);
    syncMarkers(items);
  }

  // ===== GPS Nearest Park Finder (급똥맵 inspiration!) =====
  function handleFindNearest() {
    if (!navigator.geolocation) {
      showToast('이 브라우저에서는 위치 기능을 사용할 수 없습니다.');
      return;
    }
    el.nearestBtn.disabled = true;
    el.nearestBtn.querySelector('span').textContent = '내 위치 확인 중...';

    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const lat = pos.coords.latitude;
        const lng = pos.coords.longitude;
        state.userLoc = { lat, lng };
        state.region = 'all';
        state.tier = 'all';
        state.query = '';
        state.sortBy = 'distance';
        el.searchInput.value = '';
        el.searchClear.classList.remove('is-visible');

        // Reset tier buttons
        document.querySelectorAll('.tier-btn').forEach((b) => {
          b.classList.toggle('is-active', b.getAttribute('data-tier') === 'all');
        });
        renderRegionStrip();

        if (map) {
          if (userMarker) map.removeLayer(userMarker);
          userMarker = L.marker([lat, lng], {
            icon: L.divIcon({
              className: 'park-marker-wrap',
              html: '<div class="user-loc-dot"></div>',
              iconSize: [18, 18],
              iconAnchor: [9, 9],
            }),
            zIndexOffset: 3000,
          }).addTo(map);
        }

        const items = getFilteredParks();
        if (items.length) {
          const nearest = items[0];
          showToast(
            `가장 가까운 공원: ${nearest.park.name} (${formatDistance(nearest.distanceKm)})`
          );
          selectPark(nearest.park.id, true);
        }

        el.nearestBtn.disabled = false;
        el.nearestBtn.querySelector('span').textContent = '내 주변 가까운 공원 바로 찾기';
      },
      () => {
        el.nearestBtn.disabled = false;
        el.nearestBtn.querySelector('span').textContent = '내 주변 가까운 공원 바로 찾기';
        showToast('위치 권한이 허용되지 않았습니다. 지역 버튼으로 빠르게 이동해 보세요.');
      },
      { enableHighAccuracy: false, timeout: 8000 }
    );
  }

  // ===== Event Bindings =====
  function bindEvents() {
    // Mode switcher (종합 / 휠체어 / 노인 / 아동)
    document.querySelectorAll('.mode-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        state.mode = btn.getAttribute('data-mode');
        document.querySelectorAll('.mode-btn').forEach((b) => {
          const active = b === btn;
          b.classList.toggle('is-active', active);
          b.setAttribute('aria-selected', String(active));
        });
        renderAll();
        if (state.selectedId) {
          const selected = window.PARKS_DATA.find((p) => p.id === state.selectedId);
          if (selected) openDetailDrawer(selected);
        }
      });
    });

    // Tier filters
    document.querySelectorAll('.tier-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        state.tier = btn.getAttribute('data-tier');
        document.querySelectorAll('.tier-btn').forEach((b) => b.classList.toggle('is-active', b === btn));
        renderAll();
      });
    });

    // Search
    el.searchInput.addEventListener('input', () => {
      state.query = el.searchInput.value;
      el.searchClear.classList.toggle('is-visible', state.query.length > 0);
      renderAll();
    });

    el.searchClear.addEventListener('click', () => {
      state.query = '';
      el.searchInput.value = '';
      el.searchClear.classList.remove('is-visible');
      el.searchInput.focus();
      renderAll();
    });

    // Sort toggle
    el.sortToggle.addEventListener('click', () => {
      if (state.userLoc) {
        const order = ['distance', 'score-desc', 'score-asc'];
        state.sortBy = order[(order.indexOf(state.sortBy) + 1) % order.length];
      } else {
        state.sortBy = state.sortBy === 'score-desc' ? 'score-asc' : 'score-desc';
      }
      renderAll();
    });

    // Nearest park CTA
    el.nearestBtn.addEventListener('click', handleFindNearest);

    // Tile provider toggle (OSM Korea <-> Esri World Street Map)
    el.tileToggleBtn.addEventListener('click', () => {
      const next = state.tileProvider === 'osmkr' ? 'esri' : 'osmkr';
      setTileProvider(next);
    });

    // Detail drawer close
    el.detailClose.addEventListener('click', closeDetailDrawer);

    // Mobile sheet toggle
    el.mobileToggleBtn.addEventListener('click', () => {
      state.mobileExpanded = !state.mobileExpanded;
      el.sidebar.classList.toggle('is-expanded', state.mobileExpanded);
      el.mobileToggleBtn.style.transform = state.mobileExpanded ? 'rotate(180deg)' : '';
    });

    // About modal
    el.aboutBtn.addEventListener('click', () => {
      el.aboutModal.classList.add('is-open');
    });
    el.aboutClose.addEventListener('click', () => {
      el.aboutModal.classList.remove('is-open');
    });
    el.aboutModal.addEventListener('click', (e) => {
      if (e.target === el.aboutModal) el.aboutModal.classList.remove('is-open');
    });

    // ESC closes modals/drawer
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') {
        if (el.aboutModal.classList.contains('is-open')) {
          el.aboutModal.classList.remove('is-open');
        } else if (state.selectedId) {
          closeDetailDrawer();
        }
      }
    });
  }

  // ===== Boot =====
  initMap();
  renderRegionStrip();
  bindEvents();
  renderAll();
})();
