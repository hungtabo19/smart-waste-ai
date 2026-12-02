// 스마트 쓰레기 자동 분류 시스템 (리디자인 버전)
const CATEGORIES = {
  blue: { key: 'plastic', label: '플라스틱 (Plastic)', color: '#3b82f6', guide: '내용물을 비우고 플라스틱류로 배출하세요.' },
  yellow: { key: 'paper', label: '종이 (Paper)', color: '#f59e0b', guide: '테이프를 제거하고 반듯하게 펴서 종이류로 배출하세요.' },
  gray: { key: 'metal', label: '금속/캔 (Metal)', color: '#64748b', guide: '내용물을 비우고 압착하여 캔류로 배출하세요.' },
  green: { key: 'glass', label: '유리 (Glass)', color: '#10b981', guide: '깨지지 않게 주의하며 병류로 분리배출하세요.' },
  red: { key: 'food', label: '음식물 (Food)', color: '#ef4444', guide: '물기를 최대한 제거한 뒤 음식물 쓰레기로 배출하세요.' }
};

let webcamStream = null;
let isScanning = true;
let scanLoopId = null;
let lastDetectedColor = null;
let lastDetectTime = 0;

const stats = {
  plastic: 0,
  paper: 0,
  metal: 0,
  glass: 0,
  food: 0,
  total: 0
};

const webcamEl = document.getElementById('webcam');
const canvas = document.getElementById('scan-canvas');
const ctx = canvas.getContext('2d');
const camStatusEl = document.getElementById('cam-status');
const toggleCamBtn = document.getElementById('toggle-cam-btn');
const resetStatsBtn = document.getElementById('reset-stats-btn');
const liveResultEl = document.getElementById('live-result');
const targetLabelEl = document.getElementById('target-label');

// 초기화 및 카메라 시작
window.addEventListener('DOMContentLoaded', () => {
  startCamera();
  renderStats();
});

async function startCamera() {
  try {
    webcamStream = await navigator.mediaDevices.getUserMedia({ 
      video: { facingMode: 'environment', width: { ideal: 640 }, height: { ideal: 480 } } 
    });
    webcamEl.srcObject = webcamStream;
    webcamEl.hidden = false;
    isScanning = true;
    camStatusEl.textContent = '카메라 작동 중';
    camStatusEl.className = 'badge ready';
    toggleCamBtn.textContent = '⏹ 카메라 끄기';
    
    webcamEl.onloadeddata = () => {
      startScanLoop();
    };
  } catch (err) {
    camStatusEl.textContent = '카메라 권한 필요';
    camStatusEl.className = 'badge';
    camStatusEl.style.background = '#fee2e2';
    camStatusEl.style.color = '#991b1b';
    alert('카메라 접근 권한을 허용해주세요.');
  }
}

toggleCamBtn.addEventListener('click', () => {
  if (isScanning) {
    stopCamera();
    camStatusEl.textContent = '카메라 꺼짐';
    camStatusEl.className = 'badge';
    toggleCamBtn.textContent = '📷 카메라 켜기';
  } else {
    startCamera();
  }
});

function stopCamera() {
  isScanning = false;
  if (scanLoopId) {
    cancelAnimationFrame(scanLoopId);
    scanLoopId = null;
  }
  if (webcamStream) {
    webcamStream.getTracks().forEach(t => t.stop());
    webcamStream = null;
  }
}

// 실시간 스캔 루프
function startScanLoop() {
  const scan = () => {
    if (!isScanning) return;

    if (webcamEl.readyState === webcamEl.HAVE_ENOUGH_DATA) {
      canvas.width = webcamEl.videoWidth || 640;
      canvas.height = webcamEl.videoHeight || 480;

      // 비디오 프레임 캔버스에 그리기
      ctx.drawImage(webcamEl, 0, 0, canvas.width, canvas.height);

      // 중앙 타겟 영역 색상 분석
      const detectedColorKey = analyzeCenterColor();
      updateTargetUI(detectedColorKey);

      // 인식 결과 업데이트 (1.5초 쿨타임)
      const now = Date.now();
      if (detectedColorKey && (now - lastDetectTime > 1500)) {
        registerDetection(detectedColorKey);
        lastDetectTime = now;
      }
    }

    scanLoopId = requestAnimationFrame(scan);
  };

  scan();
}

// 중앙 100x100 영역 색상 분석
function analyzeCenterColor() {
  const w = canvas.width;
  const h = canvas.height;
  const boxSize = 100;
  const startX = (w - boxSize) / 2;
  const startY = (h - boxSize) / 2;

  try {
    const imgData = ctx.getImageData(startX, startY, boxSize, boxSize);
    const data = imgData.data;
    let rSum = 0, gSum = 0, bSum = 0;
    const count = data.length / 4;

    for (let i = 0; i < data.length; i += 4) {
      rSum += data[i];
      gSum += data[i + 1];
      bSum += data[i + 2];
    }

    const r = rSum / count;
    const g = gSum / count;
    const b = bSum / count;
    const brightness = (r + g + b) / 3;

    if (brightness < 30 || brightness > 230) return null;

    // 색상 판별 조건
    if (b > r + 30 && b > g + 20 && b > 70) return 'blue';     // 플라스틱
    if (r > 120 && g > 110 && b < 100 && r > b + 35) return 'yellow'; // 종이
    if (Math.abs(r - g) < 22 && Math.abs(g - b) < 22 && brightness >= 50 && brightness <= 170) return 'gray'; // 금속
    if (g > r + 20 && g > b + 20 && g > 60) return 'green';    // 유리
    if (r > 120 && r > g + 25 && r > b + 25) return 'red';     // 음식물

    return null;
  } catch (e) {
    return null;
  }
}

function updateTargetUI(colorKey) {
  if (colorKey) {
    const info = CATEGORIES[colorKey];
    targetLabelEl.textContent = `✅ ${info.label.split(' ')[0]} 감지됨`;
    targetLabelEl.style.borderColor = info.color;
    targetLabelEl.style.color = info.color;
  } else {
    targetLabelEl.textContent = '라벨을 박스 안에 맞추세요';
    targetLabelEl.style.borderColor = '#334155';
    targetLabelEl.style.color = '#fff';
  }
}

// 인식 결과 등록
function registerDetection(colorKey) {
  const info = CATEGORIES[colorKey];
  stats[info.key]++;
  stats.total++;

  liveResultEl.innerHTML = `
    <div class="active-result">
      <div class="ar-left">
        <span class="ar-tag" style="background:${info.color}">${info.label}</span>
        <span class="ar-guide">${info.guide}</span>
      </div>
      <div class="ar-right" style="color:${info.color}">인식 완료!</div>
    </div>
  `;

  renderStats();
}

// 빠른 테스트 버튼 이벤트
document.querySelectorAll('.q-btn').forEach(btn => {
  btn.addEventListener('click', () => {
    const colorKey = btn.dataset.color;
    registerDetection(colorKey);
  });
});

function renderStats() {
  document.getElementById('total-badge').textContent = `총 ${stats.total}건`;
  document.getElementById('count-plastic').textContent = stats.plastic;
  document.getElementById('count-paper').textContent = stats.paper;
  document.getElementById('count-metal').textContent = stats.metal;
  document.getElementById('count-glass').textContent = stats.glass;
  document.getElementById('count-food').textContent = stats.food;

  drawChart();
}

// 미니 바 차트 그리기
function drawChart() {
  const chartCanvas = document.getElementById('bar-chart');
  if (!chartCanvas) return;
  const cctx = chartCanvas.getContext('2d');
  const w = chartCanvas.width;
  const h = chartCanvas.height;
  cctx.clearRect(0, 0, w, h);

  const keys = ['plastic', 'paper', 'metal', 'glass', 'food'];
  const colors = ['#3b82f6', '#f59e0b', '#64748b', '#10b981', '#ef4444'];
  const labels = ['플라스틱', '종이', '금속', '유리', '음식물'];
  
  const maxVal = Math.max(1, ...keys.map(k => stats[k]));
  const barW = 38;
  const gap = (w - keys.length * barW) / (keys.length + 1);
  const bottom = h - 28;
  const maxH = h - 45;

  keys.forEach((k, idx) => {
    const x = gap + idx * (barW + gap);
    const val = stats[k];
    const barH = (val / maxVal) * maxH;
    const y = bottom - barH;

    // 바 그리기
    cctx.fillStyle = colors[idx];
    cctx.beginPath();
    cctx.roundRect(x, y, barW, Math.max(4, barH), 6);
    cctx.fill();

    // 수치 텍스트
    cctx.fillStyle = '#f8fafc';
    cctx.font = 'bold 11px sans-serif';
    cctx.textAlign = 'center';
    cctx.fillText(val, x + barW / 2, y - 6);

    // 라벨 텍스트
    cctx.fillStyle = '#94a3b8';
    cctx.font = '11px sans-serif';
    cctx.fillText(labels[idx], x + barW / 2, h - 8);
  });
}

resetStatsBtn.addEventListener('click', () => {
  Object.keys(stats).forEach(k => stats[k] = 0);
  liveResultEl.innerHTML = `
    <div class="placeholder-text">
      <div class="p-icon">🎯</div>
      <p>카메라 중앙 박스에 색상 라벨을 비추거나<br />위의 빠른 테스트 버튼을 눌러보세요.</p>
    </div>
  `;
  renderStats();
});
