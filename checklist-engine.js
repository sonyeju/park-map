/**
 * 사회적 약자 계층을 고려한 공원 환경 평가 체크리스트 채점 엔진
 * 원논문 부록 기준: 총 76문항 (○=1점, △=0.5점, ×=0점)
 *   - 휠체어 이용자: 32문항 (접근성 7 · 이동성 5 · 안전성 10 · 편의성 6 · 정보·안내 4)
 *   - 노인: 28문항 (접근성 5 · 이동성 5 · 안전성 10 · 편의성 7 · 정보·안내 1)
 *   - 아동: 16문항 (접근성 2 · 이동성 3 · 안전성 6 · 편의성 3 · 정보·안내 2)
 *
 * UI에는 개별 체크리스트 결과(○·△·×)를 노출하지 않고,
 * 산출된 총점을 10점 기준으로 환산해 지도와 평가 카드에 표시합니다.
 */

window.CHECKLIST_META = {
  wheelchair: { label: '휠체어', fullLabel: '휠체어 이용자', total: 32, sections: [7, 5, 10, 6, 4] },
  elderly: { label: '노인', fullLabel: '노약자(노인)', total: 28, sections: [5, 5, 10, 7, 1] },
  children: { label: '아동', fullLabel: '아동', total: 16, sections: [2, 3, 6, 3, 2] },
  grandTotal: 76,
};

/**
 * 공원별 76문항 원점수 벡터로 10점 환산 점수를 계산합니다.
 * @param {{ wheelchair: number[], elderly: number[], children: number[] }} cl
 */
window.computeParkScores = function computeParkScores(cl) {
  const sum = (arr) => arr.reduce((a, b) => a + b, 0);
  const round1 = (n) => Math.round(n * 10) / 10;

  if (!cl || !Array.isArray(cl.wheelchair) || !Array.isArray(cl.elderly) || !Array.isArray(cl.children)) {
    throw new Error('유효하지 않은 체크리스트 데이터입니다.');
  }
  if (cl.wheelchair.length !== 32 || cl.elderly.length !== 28 || cl.children.length !== 16) {
    throw new Error(
      `문항 수 불일치 (w=${cl.wheelchair.length}/32, e=${cl.elderly.length}/28, c=${cl.children.length}/16)`
    );
  }

  const wRaw = sum(cl.wheelchair);
  const eRaw = sum(cl.elderly);
  const cRaw = sum(cl.children);
  const totalRaw = wRaw + eRaw + cRaw;

  return {
    overall: round1((totalRaw / 76) * 10),
    wheelchair: round1((wRaw / 32) * 10),
    elderly: round1((eRaw / 28) * 10),
    children: round1((cRaw / 16) * 10),
  };
};

/**
 * 점수 구간별 컬러 및 라벨 (급똥맵 스타일 고대비 직관 컬러)
 */
window.getScoreTier = function getScoreTier(score) {
  if (score >= 8.5) {
    return {
      key: 'excellent',
      label: '매우 우수',
      short: '최상',
      color: '#047857',
      bg: '#ecfdf5',
      border: '#a7f3d0',
      text: '#065f46',
      glow: 'rgba(4, 120, 87, 0.25)',
    };
  }
  if (score >= 7.0) {
    return {
      key: 'good',
      label: '우수',
      short: '우수',
      color: '#15803d',
      bg: '#f0fdf4',
      border: '#bbf7d0',
      text: '#166534',
      glow: 'rgba(21, 128, 61, 0.22)',
    };
  }
  if (score >= 5.5) {
    return {
      key: 'moderate',
      label: '보통 · 부분 주의',
      short: '보통',
      color: '#b45309',
      bg: '#fffbeb',
      border: '#fde68a',
      text: '#92400e',
      glow: 'rgba(180, 83, 9, 0.22)',
    };
  }
  return {
    key: 'caution',
    label: '이용 주의',
    short: '주의',
    color: '#be123c',
    bg: '#fff1f2',
    border: '#fecdd3',
    text: '#9f1239',
    glow: 'rgba(190, 18, 60, 0.22)',
  };
};

/**
 * 두 좌표 사이 직선 거리 계산 (km, Haversine)
 */
window.getDistanceKm = function getDistanceKm(lat1, lng1, lat2, lng2) {
  const R = 6371;
  const dLat = ((lat2 - lat1) * Math.PI) / 180;
  const dLng = ((lng2 - lng1) * Math.PI) / 180;
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos((lat1 * Math.PI) / 180) *
      Math.cos((lat2 * Math.PI) / 180) *
      Math.sin(dLng / 2) *
      Math.sin(dLng / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return R * c;
};
