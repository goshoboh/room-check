// ===== 設定 =====

// Apps Script を「ウェブアプリ」としてデプロイしたときの URL（/exec で終わるやつ）
const API_URL = 'https://script.google.com/macros/s/AKfycbyzsg4jq3lydy32fHyVZ2AILuS9bl2L6SJE3P3CS-011E5BPMBIgTXMQh202_al8Yu2/exec'; // ←ここを書き換えてください

// 30秒ごとにリロード
const RELOAD_INTERVAL_MS = 30 * 1000;

// ===== 状態 =====

let rows = []; // { rowNumber, roomName, room, water, flower, note, priority }
let noteModalState = {
  index: null
};

// ===== DOM取得 =====

const gridEl = document.getElementById('grid');
const noteModalEl = document.getElementById('note-modal');
const noteTextEl = document.getElementById('note-text');
const noteCancelBtn = document.getElementById('note-cancel');
const noteSaveBtn = document.getElementById('note-save');
const resetChecksBtn = document.getElementById('reset-checks');

// ===== 初期化 =====

document.addEventListener('DOMContentLoaded', () => {
  fetchAndRender();

  // 30秒おきにバックグラウンドリロード
  setInterval(fetchAndRender, RELOAD_INTERVAL_MS);

  setupModalEvents();

  document.getElementById('set-all-flower')
  .addEventListener('click', setAllFlowerTrue);

  if (resetChecksBtn) {
    resetChecksBtn.addEventListener('click', onResetClick);
  }


   // Service Worker 登録（対応ブラウザのみ）
  if ('serviceWorker' in navigator) {
    navigator.serviceWorker
      .register('./sw.js')
      .catch((err) => {
        console.error('Service Worker registration failed:', err);
      });
  }
});

// ===== データ取得 & 描画 =====

function fetchAndRender() {
  fetch(`${API_URL}?action=list`)
    .then((res) => res.json())
    .then((data) => {
      if (!data || !Array.isArray(data.rows)) return;
      rows = data.rows;
      renderGrid();
    })
    .catch((err) => {
      console.error('list error', err);
    });
}

function renderGrid() {
  gridEl.innerHTML = '';

  rows.forEach((row, index) => {
    const rowDiv = document.createElement('div');
    rowDiv.className = 'grid-row';
    rowDiv.dataset.index = String(index);

    // 有効なボタンだけで完了判定
    const flags = [];
    if (row.room !== null && row.room !== undefined) flags.push(row.room);
    if (row.water !== null && row.water !== undefined) flags.push(row.water);
    if (row.flower !== null && row.flower !== undefined) flags.push(row.flower);

    const allDone = flags.length > 0 && flags.every(Boolean);

    if (allDone) {
      rowDiv.classList.add('row-complete');
    } else if (row.priority) {
      rowDiv.classList.add('row-priority');
    }

    // 1列目: 客室名
    const roomCell = document.createElement('div');
    roomCell.className = 'cell room-name';
    roomCell.textContent = row.roomName || '';
    rowDiv.appendChild(roomCell);

    // 2列目: 部屋
    if (row.room !== null && row.room !== undefined) {
      rowDiv.appendChild(createToggleButton('部', 'room', !!row.room, index));
    } else {
      const empty = document.createElement('div');
      empty.className = 'cell empty-cell';
      rowDiv.appendChild(empty);
    }

    // 3列目: 水
    if (row.water !== null && row.water !== undefined) {
      rowDiv.appendChild(createToggleButton('水', 'water', !!row.water, index));
    } else {
      const empty = document.createElement('div');
      empty.className = 'cell empty-cell';
      rowDiv.appendChild(empty);
    }

    // 4列目: 花
    if (row.flower !== null && row.flower !== undefined) {
      rowDiv.appendChild(createToggleButton('花', 'flower', !!row.flower, index));
    } else {
      const empty = document.createElement('div');
      empty.className = 'cell empty-cell';
      rowDiv.appendChild(empty);
    }

    // 5列目: 備考セル（必ず5列目になる）
    const noteCell = document.createElement('div');
    noteCell.className = 'cell note-cell';
    if (row.note && row.note.trim() !== '') {
      noteCell.classList.add('has-text');
      noteCell.textContent = row.note.trim();
      noteCell.title = row.note.trim();
    } else {
      noteCell.textContent = '';
      noteCell.title = 'タップして備考を入力';
    }
    noteCell.dataset.index = String(index);
    noteCell.tabIndex = 0;
    noteCell.setAttribute('role', 'button');

    noteCell.addEventListener('click', () => {
      openNoteModal(index);
    });
    noteCell.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        openNoteModal(index);
      }
    });

    rowDiv.appendChild(noteCell);

    gridEl.appendChild(rowDiv);
  });
}

// 花をすべてtrueに
function setAllFlowerTrue() {
  // rows をループして、flower が null でない行だけ TRUE に変更
  rows.forEach(row => {
    if (row.flower !== null && row.flower !== undefined) {
      row.flower = true;     // フロント側を即時更新
      sendUpdate(row.rowNumber, 'flower', true);  // シートに更新
    }
  });

  // 画面を再描画
  renderGrid();
}



// チェック状態・備考・優先表示をリセット
function onResetClick() {
  const ok = window.confirm('リセットしますか');
  if (!ok) return;

  const body = new URLSearchParams();
  body.append('action', 'reset');

  fetch(API_URL, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/x-www-form-urlencoded;charset=utf-8'
    },
    body
  })
    .then((res) => res.json())
    .then((data) => {
      if (!data || data.success !== true) {
        console.error('reset error', data);
        window.alert('リセットに失敗しました。');
        return;
      }

      // シートの内容を再取得して画面を最新化
      fetchAndRender();
    })
    .catch((err) => {
      console.error('reset network error', err);
      window.alert('通信エラーでリセットに失敗しました。');
    });
}


function createToggleButton(label, field, isOn, index) {
  const btn = document.createElement('button');
  btn.type = 'button';
  btn.className = 'cell toggle-btn ' + field + ' ' + (isOn ? 'on' : 'off');
  btn.textContent = label;
  btn.dataset.field = field;
  btn.dataset.index = String(index);
  btn.setAttribute('aria-pressed', isOn ? 'true' : 'false');

  btn.addEventListener('click', onToggleClick);

  return btn;
}

function onToggleClick(event) {
  const btn = event.currentTarget;
  const index = Number(btn.dataset.index);
  const field = btn.dataset.field;

  const row = rows[index];
  if (!row) return;

  const newValue = !row[field];
  // フロント側で即反映
  row[field] = newValue;
  renderGrid();

  // バックグラウンドでシート更新
  sendUpdate(row.rowNumber, field, newValue);
}

// ===== 備考モーダル =====

function setupModalEvents() {
  noteCancelBtn.addEventListener('click', closeNoteModal);
  noteSaveBtn.addEventListener('click', onNoteSave);

  // モーダル背景クリックで閉じる
  noteModalEl.addEventListener('click', (e) => {
    if (e.target === noteModalEl) {
      closeNoteModal();
    }
  });

  // Escキーで閉じる
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && !noteModalEl.classList.contains('hidden')) {
      closeNoteModal();
    }
  });
}

function openNoteModal(index) {
  noteModalState.index = index;
  const row = rows[index];
  if (!row) return;

  document.getElementById('note-room-name').textContent = row.roomName;
  noteTextEl.value = row.note || '';

  noteModalEl.classList.remove('hidden');
  noteModalEl.setAttribute('aria-hidden', 'false');

  // 少し遅らせてフォーカス
  setTimeout(() => {
    noteTextEl.focus();
  }, 0);
}

function closeNoteModal() {
  noteModalEl.classList.add('hidden');
  noteModalEl.setAttribute('aria-hidden', 'true');
  noteModalState.index = null;
}

function onNoteSave() {
  const index = noteModalState.index;
  if (index == null) return;
  const row = rows[index];
  if (!row) return;

  const text = noteTextEl.value || '';
  // フロント側で即反映
  row.note = text;
  renderGrid();

  // バックグラウンドで更新
  sendUpdate(row.rowNumber, 'note', text);

  closeNoteModal();
}

// ===== 更新API呼び出し =====

function sendUpdate(rowNumber, field, value) {
  if (!rowNumber || !field) return;

  const body = new URLSearchParams();
  body.append('action', 'update');
  body.append('row', String(rowNumber));
  body.append('field', field);

  if (field === 'note') {
    body.append('value', value);
  } else {
    body.append('value', value ? 'TRUE' : 'FALSE');
  }

  fetch(API_URL, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/x-www-form-urlencoded;charset=utf-8'
    },
    body
  })
    .then((res) => res.json())
    .then((data) => {
      if (!data || data.success !== true) {
        console.error('update error', data);
      }
    })
    .catch((err) => {
      console.error('update network error', err);
    });
}
