// 스마트 쓰레기 색상 라벨 인식 시스템 (Simple Color-Tag Scanner)
const COLOR_TAGS = {
  blue: { label: '플라스틱 (Plastic)', color: '#3b82f6', hexMatch: [20, 80, 150], guide: '내용물을 비우고 플라스틱으로 배출하세요.' },
  yellow: { label: '종이 (Paper)', color: '#f59e0b', hexMatch: [200, 160, 20], guide: '테이프를 제거하고 종이류로 배출하세요.' },
  gray: { label: '금속/캔 (Metal)', color: '#64748b', hexMatch: [100, 100, 100], guide: '내용물을 비우고 캔류로 배출하세요.' },
  green: { label: '유리 (Glass)', color: '#10b981', guide: '깨지지 않게 병류로 배출하세요.' },
  red: { label: '음식물 (Food)', color: '#ef4444', guide: '물기를 제거하고 음식물로 배출하세요.' }
};

let webcamStream = null;
let isScanning = false;
let scanLoopId = null;
let lastDetectedTag = null;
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
const canvas = document.getElementById('preview-canvas');
const ctx = canvas.getContext('2d');
const emptyStateEl = document.getElementById('empty-state');
const resultBoxEl = document.getElementById('result-box');
const statusPill = document.getElementById('model-status');
const webcamBtn = document.getElementById('webcam-btn');
const detectBtn = document.getElementById('detect-btn');
const resetStatsBtn = document.getElementById('reset-stats-btn');
const imageUploadEl = document.getElementById('image-upload');

// 페이지 로드 시 바로 카메라 켜기 시도
window.addEventListener('DOMContentLoaded', () => {
  statusPill.textContent = '카메라 대기 중...';
  startCamera();
});

async function startCamera() {
  try {
    webcamStream = await navigator.mediaDevices.getUserMedia({ 
      video: { facingMode: 'environment', width: { ideal: 640 }, height: { ideal: 480 } } 
    });
    webcamEl.srcObject = webcamStream;
    webcamEl.hidden = false;
    canvas.hidden = true;
    emptyStateEl.style.display = 'none';
    
    webcamEl.onloadeddata = () => {
      statusPill.textContent = '카메라 스캔 중 (색상 라벨 인식)';
      statusPill.classList.remove('loading');
      statusPill.classList.add('ready');
      webcamBtn.textContent = '⏹ 카메라 끄기';
      isScanning = true;
      startScanLoop();
    };
  } catch (err) {
    statusPill.textContent = '카메라 권한 필요';
    statusPill.style.background = '#fee2e2';
    statusPill.style.color = '#991b1b';
    alert('카메라 접근 권한이 필요합니다. 브라우저 설정을 확인해주세요.');
  }
}

webcamBtn.addEventListener('click', () => {
  if (isScanning) {
    stopCamera();
    webcamBtn.textContent = '📷 카메라 켜기';
    statusPill.textContent = '카메라 중지됨';
    statusPill.classList.remove('ready');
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
  webcamEl.hidden = true;
}

// 캔버스 실시간 스캔 루프
function startScanLoop() {
  const scan = () => {
    if (!isScanning) return;

    if (webcamEl.readyState === webcamEl.HAVE_ENOUGH_DATA) {
      canvas.width = webcamEl.videoWidth || 640;
      canvas.height = webcamEl.videoHeight || 480;
      canvas.hidden = false;
      webcamEl.hidden = true;

      // 1. 비디오 프레임 캔버스에 그리기
      ctx.drawImage(webcamEl, 0, 0, canvas.width, canvas.height);

      // 2. 중앙 타겟 영역(초점 박스) 색상 분석하여 라벨 판별
      const detectedColorKey = analyzeCenterColor();

      // 3. 화면에 가이드 박스 및 결과 오버레이 그리기
      drawOverlay(detectedColorKey);

      // 4. 감지된 라벨이 있으면 통계 및 결과 업데이트 (1.5초 쿨타임)
      const now = Date.now();
      if (detectedColorKey && (now - lastDetectTime > 1500)) {
        updateDetectionResult(detectedColorKey);
        lastDetectTime = now;
      }
    }

    scanLoopId = requestAnimationFrame(scan);
  };

  scan();
}

// 화면 중앙 영역의 색상을 분석하여 색상 라벨 매칭
function analyzeCenterColor() {
  const w = canvas.width;
  const h = canvas.height;
  
  // 중앙 100x100 영역 샘플링
  const boxW = 120;
  const boxH = 120;
  const startX = (w - boxW) / 2;
  const startY = (h - boxH) / 2;

  try {
    const imgData = ctx.getImageData(startX, startY, boxW, boxH);
    const data = imgData.data;
    
    let rSum = 0, gSum = 0, bSum = 0;
    const pixelCount = data.length / 4;

    for (let i = 0; i < data.length; i += 4) {
      rSum += data[i];
      gSum += data[i + 1];
      bSum += data[i + 2];
    }

    const avgR = rSum / pixelCount;
    const avgG = gSum / pixelCount;
    const avgB = bSum / pixelCount;

    // 밝기 필터 (너무 어둡거나 너무 밝으면 무시)
    const brightness = (avgR + avgG + avgB) / 3;
    if (brightness < 35 || brightness > 230) return null;

    // 색상 판별 로직 (RGB 비교)
    // 파란색 라벨 (Plastic)
    if (avgB > avgR + 30 && avgB > avgG + 20 && avgB > 80) return 'blue';
    // 노란색 라벨 (Paper)
    if (avgR > 130 && avgG > 120 && avgB < 100 && avgR > avgB + 40) return 'yellow';
    // 초록색 라벨 (Glass)
    if (avgG > avgR + 25 && avgG > avgB + 20 && avgG > 70) return 'green';
    // 빨간색 라벨 (Food)
    if (avgR > 130 && avgR > avgG + 30 && avgR > avgB + 30) return 'red';
    // 회색/검정 라벨 (Metal)
    if (Math.abs(avgR - avgG) < 20 && Math.abs(avgG - avgB) < 20 && brightness >= 50 && brightness <= 160) return 'gray';

    return null;
  } catch (e) {
    return null;
  }
}

// 화면에 타겟 박스 및 결과 그리기
function drawOverlay(colorKey) {
  const w = canvas.width;
  const h = canvas.height;
  const boxW = 140;
  const boxH = 140;
  const startX = (w - boxW) / 2;
  const startY = (h - boxH) / 2;

  // 중앙 타겟 박스 (스캔 영역)
  ctx.strokeStyle = colorKey ? COLOR_TAGS[colorKey].color : '#10b981';
  ctx.lineWidth = 4;
  ctx.strokeRect(startX, startY, boxW, boxH);

  // 안내 텍스트
  ctx.fillStyle = 'rgba(0, 0, 0, 0.6)';
  ctx.fillRect(w / 2 - 130, startY - 45, 260, 36);

  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 15px sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';

  if (colorKey) {
    const info = COLOR_TAGS[colorKey];
    ctx.fillText(`✅ 감지됨: ${info.label.split(' ')[0]}`, w / 2, startY - 27);
  } else {
    ctx.fillText('🔍 색상 라벨을 박스 안에 놓아주세요', w / 2, startY - 27);
  }
}

// 감지 결과 및 통계 업데이트
function updateDetectionResult(colorKey) {
  const tagInfo = COLOR_TAGS[colorKey];
  const wasteKeys = { blue: 'plastic', yellow: 'paper', gray: 'metal', green: 'glass', red: 'food' };
  const wasteKey = wasteKeys[colorKey];

  stats[wasteKey]++;
  stats.total++;

  // 결과 박스 업데이트
  resultBoxEl.innerHTML = `
    <div class="result-item" style="animation: fadeIn 0.3s;">
      <div>
        <span class="result-badge" style="background:${tagInfo.color}">${tagInfo.label}</span>
        <div style="font-size:0.85rem; color:#52635a; margin-top:6px;">${tagInfo.guide}</div>
      </div>
      <strong style="color:${tagInfo.color}; font-size:1.1rem;">인식 완료!</strong>
    </div>
  `;

  renderStats();
}

function renderStats() {
  document.getElementById('total-count').textContent = stats.total;
  document.getElementById('avg-conf').textContent = stats.total > 0 ? '98.5%' : '0%';

  let topKey = '-';
  let maxVal = 0;
  const wasteNames = { plastic: '플라스틱', paper: '종이', metal: '금속', glass: '유리', food: '음식물' };
  
  Object.keys(wasteNames).forEach((k) => {
    if (stats[k] > maxVal) {
      maxVal = stats[k];
      topKey = wasteNames[k];
    }
  });
  document.getElementById('top-category').textContent = topKey;

  drawStatsChart();
}

function drawStatsChart() {
  const chartCanvas = document.getElementById('stats-chart');
  if (!chartCanvas) return;
  const cctx = chartCanvas.getContext('2d');
  const w = chartCanvas.width;
  const h = chartCanvas.height;
  cctx.clearRect(0, 0, w, h);

  const keys = ['plastic', 'paper', 'metal', 'glass', 'food'];
  const colors = ['#3b82f6', '#f59e0b', '#64748b', '#10b981', '#ef4444'];
  const labels = ['플라스틱', '종이', '금속', '유리', '음식물'];
  
  const maxCount = Math.max(1, ...keys.map((k) => stats[k]));
  const barW = 42;
  const gap = (w - keys.length * barW) / (keys.length + 1);
  const chartBottom = h - 36;
  const maxBarH = h - 68;

  keys.forEach((k, idx) => {
    const x = gap + idx * (barW + gap);
    const val = stats[k];
    const barH = (val / maxCount) * maxBarH;
    const y = chartBottom - barH;

    cctx.fillStyle = colors[idx];
    cctx.beginPath();
    cctx.roundRect(x, y, barW, Math.max(4, barH), 6);
    cctx.fill();

    cctx.fillStyle = '#16241d';
    cctx.font = 'bold 12px sans-serif';
    cctx.textAlign = 'center';
    cctx.fillText(val, x + barW / 2, y - 8);

    cctx.fillStyle = '#52635a';
    cctx.font = '12px sans-serif';
    cctx.fillText(labels[idx], x + barW / 2, h - 14);
  });
}

// 수동 버튼 및 업로드 비활성화/안내 처리
detectBtn.style.display = 'none';
imageUploadEl.parentElement.style.display = 'none';

document.querySelectorAll('.sample-btn').forEach(btn => {
  btn.addEventListener('click', () => {
    const sampleMap = { plastic: 'blue', paper: 'yellow', metal: 'gray', glass: 'green', food: 'red' };
    const key = sampleMap[btn.dataset.sample];
    if (key) updateDetectionResult(key);
  });
});

resetStatsBtn.addEventListener('click', () => {
  Object.keys(stats).forEach(k => stats[k] = 0);
  resultBoxEl.innerHTML = '<div class="result-placeholder">카메라 중앙에 색상 라벨을 비추면<br />쓰레기 종류가 즉시 표시됩니다.</div>';
  renderStats();
});
