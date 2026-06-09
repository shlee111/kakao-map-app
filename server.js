// .env 파일에 적힌 환경변수(API 키 등)를 process.env로 불러오기
// 이걸 해야 process.env.KAKAO_JS_KEY 같은 식으로 접근 가능
require('dotenv').config();

// Express: Node.js에서 웹 서버를 쉽게 만들어주는 프레임워크
const express = require('express');
// CORS: 다른 도메인에서 우리 서버에 요청 보낼 수 있게 허용해주는 미들웨어
const cors = require('cors');

// Express 앱 인스턴스 생성
const app = express();
// 포트 번호 결정: .env에 PORT가 있으면 그 값, 없으면 3000
const PORT = process.env.PORT || 3000;

// === 미들웨어 설정 ===
// 모든 요청에 CORS 헤더 자동으로 추가
app.use(cors());
// 요청 body가 JSON일 때 자동으로 파싱해서 req.body로 사용 가능하게
app.use(express.json());
// 현재 폴더('.')의 정적 파일(html, css, js, 이미지 등)을 자동으로 서빙
// 즉, http://localhost:3000/index.html, /app.js 같은 URL이 알아서 작동
app.use(express.static('.'));

// === API 1: 프론트엔드에 카카오 JavaScript 키 전달 ===
// 클라이언트 코드(app.js)에 키를 직접 하드코딩하지 않고 서버에서 받아오는 구조
// (.env에서 관리하면 키 교체할 때 편하고, GitHub에 코드만 올려도 키는 노출 안 됨)
app.get('/api/config', (req, res) => {
  res.json({ kakaoJsKey: process.env.KAKAO_JS_KEY });
});

// === API 2: 길찾기 프록시 ===
// 브라우저에서 카카오모빌리티 API를 직접 호출하면 CORS 에러 나고
// REST API 키도 브라우저에 노출되므로, 서버가 대신 호출해주는 구조
app.get('/api/directions', async (req, res) => {
  // 쿼리스트링에서 origin(출발지), destination(도착지) 추출
  // 예: /api/directions?origin=126.97,37.56&destination=127.02,37.50
  const { origin, destination } = req.query;

  // 필수 파라미터 검증
  if (!origin || !destination) {
    return res.status(400).json({ error: 'origin과 destination이 필요합니다' });
  }

  try {
    // 카카오모빌리티 자동차 경로 API URL
    // priority=RECOMMEND: 추천 경로 (다른 옵션: TIME=최단시간, DISTANCE=최단거리)
    const url = `https://apis-navi.kakaomobility.com/v1/directions?origin=${origin}&destination=${destination}&priority=RECOMMEND`;

    // fetch로 카카오 API 호출 (Node 18+ 부터 fetch가 내장됨)
    const response = await fetch(url, {
      headers: {
        // 카카오 API는 "KakaoAK 키값" 형식의 인증 헤더 필요
        'Authorization': `KakaoAK ${process.env.KAKAO_REST_KEY}`,
        'Content-Type': 'application/json'
      }
    });

    // 카카오 API가 에러 응답을 줬을 때 처리
    if (!response.ok) {
      const text = await response.text();
      console.error('카카오 API 에러:', response.status, text);
      return res.status(response.status).json({ error: '카카오 API 호출 실패', detail: text });
    }

    // 성공 응답을 JSON으로 파싱해서 그대로 브라우저에 전달
    const data = await response.json();
    res.json(data);
  } catch (err) {
    // 네트워크 에러 등 예외 처리
    console.error('서버 에러:', err);
    res.status(500).json({ error: err.message });
  }
});
app.get('/api/ev-stations', async (req, res) => {
  const { lat, lng } = req.query;
  const radius = parseInt(req.query.radius) || 5000;
  const url = `https://apis.data.go.kr/B552584/EvCharger/getChargerInfo?serviceKey=${process.env.EV_API_KEY}&pageNo=1&numOfRows=9999&lat=${lat}&lng=${lng}&radius=${radius}&dataType=JSON`;

  try {
    const response = await fetch(url);
    const text = await response.text();
    console.log('EV API 응답:', text.substring(0, 300));
    const data = JSON.parse(text);

    // 반경 밖 항목 직접 필터링 (Haversine 거리 계산)
    const items = data.items?.item || [];
    const filtered = items.filter(station => {
      const dist = getDistance(
        parseFloat(lat), parseFloat(lng),
        parseFloat(station.lat), parseFloat(station.lng)
      );
      return dist <= radius;
    });

    res.json({ items: { item: filtered } });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// Haversine 공식: 두 좌표 사이 거리(미터) 계산
function getDistance(lat1, lng1, lat2, lng2) {
  const R = 6371000;
  const dLat = (lat2 - lat1) * Math.PI / 180;
  const dLng = (lng2 - lng1) * Math.PI / 180;
  const a = Math.sin(dLat/2) ** 2 +
            Math.cos(lat1 * Math.PI / 180) * Math.cos(lat2 * Math.PI / 180) *
            Math.sin(dLng/2) ** 2;
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1-a));
}
// 지정한 포트에서 서버 시작
app.listen(PORT, () => {
  console.log(`✅ 서버 실행 중: http://localhost:${PORT}`);
});