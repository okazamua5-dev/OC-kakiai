/* OC描き合い — ランダムOC交換フロントエンド
 *
 * バックエンド: Supabase プロジェクト「oc-kakiai」 の public.oc_exchange_queue テーブル
 *   client_id : uuid (PK, ブラウザ側で生成して localStorage に保存)
 *   name      : text (<= 30文字)
 *   note      : text (<= 140文字)
 *   art       : text (<= 250000文字) 画像URL / データURL / テキスト絵
 *   status    : 'waiting' | 'matched'
 *   partner_id: uuid (相手の client_id) / null
 *
 * 公開用 publishable キーはブラウザに埋め込んでも問題ないキータイプです。
 * service_role キーは絶対に埋め込まないでください。
 */
(() => {
  'use strict';

  const SUPABASE_URL = 'https://tfizkipxbntseeydarxl.supabase.co';
  const ANON_KEY = 'sb_publishable_scsYTigh1EVaNe-w_ahqjg_Gd1cFf9U';
  const TABLE = 'oc_exchange_queue';
  const ART_MAX = 250000;
  const POLL_MS = 6000;
  const LS_ID_KEY = 'oc-kakiai:client-id';
  const LS_AUTO_KEY = 'oc-kakiai:auto-match';

  /* ---------------- ユーティリティ ---------------- */
  const $ = (sel) => document.querySelector(sel);

  function getClientId() {
    let id = localStorage.getItem(LS_ID_KEY);
    if (!id || !/^[0-9a-f]{8}-[0-9a-f-]{27,}$/i.test(id)) {
      id = crypto.randomUUID();
      localStorage.setItem(LS_ID_KEY, id);
    }
    return id;
  }
  const MY_ID = getClientId();

  let toastTimer = null;
  function toast(message, isError = false) {
    const el = $('#toast');
    el.textContent = message;
    el.classList.toggle('is-error', isError);
    el.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => { el.hidden = true; }, 4200);
  }

  function showFormError(message) {
    const el = $('#form-error');
    if (!message) { el.hidden = true; el.textContent = ''; return; }
    el.textContent = message;
    el.hidden = false;
  }

  async function rest(path, options = {}) {
    const { method = 'GET', body = null, prefer = null } = options;
    const headers = {
      apikey: ANON_KEY,
      Authorization: `Bearer ${ANON_KEY}`,
    };
    if (body !== null) headers['Content-Type'] = 'application/json';
    if (prefer) headers.Prefer = prefer;

    const res = await fetch(`${SUPABASE_URL}/rest/v1/${path}`, {
      method,
      headers,
      body: body !== null ? JSON.stringify(body) : undefined,
    });
    const text = await res.text();
    let data = null;
    if (text) { try { data = JSON.parse(text); } catch { data = text; } }
    if (!res.ok) {
      const msg = (data && (data.message || data.error_description || data.error)) || `HTTP ${res.status}`;
      throw new Error(msg);
    }
    return data;
  }

  const encodeVal = (v) => encodeURIComponent(String(v));

  /* ---------------- アート表示（安全にDOM生成） ---------------- */
  function isImageArt(art) {
    return typeof art === 'string' && (art.startsWith('data:image/') || /^https?:\/\//i.test(art));
  }

  function renderArtInto(container, art) {
    container.textContent = '';
    if (!art) return;
    if (isImageArt(art)) {
      const img = document.createElement('img');
      img.src = art;
      img.alt = 'OCイラスト';
      img.loading = 'lazy';
      img.addEventListener('error', () => {
        container.textContent = '';
        const pre = document.createElement('pre');
        pre.textContent = art;
        container.appendChild(pre);
      });
      container.appendChild(img);
    } else {
      const pre = document.createElement('pre');
      pre.textContent = art;
      container.appendChild(pre);
    }
  }

  /* ---------------- 画像ファイルの軽量化 ---------------- */
  function fileToDataUrl(file) {
    return new Promise((resolve, reject) => {
      const url = URL.createObjectURL(file);
      const img = new Image();
      img.onload = () => {
        try {
          let { width, height } = img;
          const maxEdge = 720;
          const scale = Math.min(1, maxEdge / Math.max(width, height));
          width = Math.round(width * scale);
          height = Math.round(height * scale);

          const canvas = document.createElement('canvas');
          canvas.width = width;
          canvas.height = height;
          const ctx = canvas.getContext('2d');
          ctx.fillStyle = '#ffffff';
          ctx.fillRect(0, 0, width, height);
          ctx.drawImage(img, 0, 0, width, height);

          let quality = 0.78;
          let dataUrl = canvas.toDataURL('image/jpeg', quality);
          // 250,000文字制限に収まるまで画質を落とす
          while (dataUrl.length > ART_MAX && quality > 0.3) {
            quality -= 0.12;
            dataUrl = canvas.toDataURL('image/jpeg', quality);
          }
          resolve(dataUrl);
        } catch (e) {
          reject(e);
        } finally {
          URL.revokeObjectURL(url);
        }
      };
      img.onerror = () => { URL.revokeObjectURL(url); reject(new Error('画像を読み込めませんでした。別の画像でお試しください。')); };
      img.src = url;
    });
  }

  /* ---------------- フォーム ---------------- */
  let currentMode = 'upload';
  let artValue = '';

  function updatePreview() {
    const box = $('#art-preview');
    const body = $('#art-preview-body');
    if (!artValue) { box.hidden = true; body.textContent = ''; return; }
    box.hidden = false;
    renderArtInto(body, artValue);
  }

  document.querySelectorAll('.seg-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      currentMode = btn.dataset.mode;
      document.querySelectorAll('.seg-btn').forEach((b) => {
        const active = b === btn;
        b.classList.toggle('is-active', active);
        b.setAttribute('aria-selected', String(active));
      });
      document.querySelectorAll('.mode-panel').forEach((p) => {
        p.hidden = p.dataset.panel !== currentMode;
      });
      // 前モードの値を破棄してプレビューを同期する
      if (currentMode === 'upload') artValue = '';
      if (currentMode === 'url') artValue = $('#art-url').value.trim();
      if (currentMode === 'text') artValue = $('#art-text').value;
      updatePreview();
    });
  });

  $('#art-file').addEventListener('change', async (e) => {
    const file = e.target.files && e.target.files[0];
    if (!file) return;
    try {
      artValue = await fileToDataUrl(file);
      updatePreview();
      showFormError('');
    } catch (err) {
      showFormError(err.message || '画像の読み込みに失敗しました。');
    }
  });

  $('#art-url').addEventListener('input', (e) => { artValue = e.target.value.trim(); updatePreview(); });
  $('#art-text').addEventListener('input', (e) => { artValue = e.target.value; updatePreview(); });

  /* ---------------- 状態管理 ---------------- */
  let myRow = null;
  let matching = false;

  function showFormOnly() {
    myRow = null;
    $('#form-card').hidden = false;
    $('#my-card').hidden = true;
    $('#partner-card').hidden = true;
  }

  function renderMyRow(row) {
    myRow = row;
    $('#form-card').hidden = true;
    $('#my-card').hidden = false;

    renderArtInto($('#my-art'), row.art);
    $('#my-name').textContent = row.name || '';
    $('#my-note').textContent = row.note || '';

    const badge = $('#my-status-badge');
    const matched = row.status === 'matched' && row.partner_id;
    badge.textContent = matched ? 'matched — 交換相手が決定！' : 'waiting — 待機中';
    badge.className = `badge ${matched ? 'badge-matched' : 'badge-waiting'}`;
    $('#my-status-title').textContent = matched ? '🎉 マッチング成立' : '待機中';
    $('#waiting-actions').hidden = matched;
    $('#matched-actions').hidden = !matched;

    if (!matched) $('#partner-card').hidden = true;
  }

  async function fetchMyRow() {
    const rows = await rest(`${TABLE}?client_id=eq.${MY_ID}&select=*`);
    return (rows && rows[0]) || null;
  }

  async function fetchPartnerRow(partnerId) {
    const rows = await rest(`${TABLE}?client_id=eq.${encodeVal(partnerId)}&select=*`);
    return (rows && rows[0]) || null;
  }

  async function fetchWaitingCandidates() {
    const rows = await rest(
      `${TABLE}?status=eq.waiting&client_id=neq.${MY_ID}` +
      `&select=client_id,name,note,art,created_at&order=created_at.asc&limit=50`
    );
    return Array.isArray(rows) ? rows : [];
  }

  async function renderPartner(row) {
    const card = $('#partner-card');
    if (!row) { card.hidden = true; return; }
    card.hidden = false;
    renderArtInto($('#partner-art'), row.art);
    $('#partner-name').textContent = row.name || '';
    $('#partner-note').textContent = row.note || '';
  }

  /* ---------------- ガード付きマッチング ---------------- */
  async function patchRow(filter, body) {
    return rest(`${TABLE}?${filter}`, {
      method: 'PATCH',
      body,
      prefer: 'return=representation',
    });
  }

  async function tryMatchOnce() {
    if (matching || !myRow || myRow.status !== 'waiting') return false;
    matching = true;
    try {
      const candidates = await fetchWaitingCandidates();
      if (candidates.length === 0) return false;

      const partner = candidates[Math.floor(Math.random() * candidates.length)];

      // 1) 相手行を「waitingのときだけ」matched化（競合時は0件が返る）
      const partnerUpdated = await patchRow(
        `client_id=eq.${encodeVal(partner.client_id)}&status=eq.waiting`,
        { status: 'matched', partner_id: MY_ID }
      );
      if (!partnerUpdated || partnerUpdated.length === 0) {
        return false; // すでに誰かとマッチした相手。次回ポーリングで再試行。
      }

      // 2) 自分の行も matched化
      try {
        const mineUpdated = await patchRow(
          `client_id=eq.${MY_ID}&status=eq.waiting`,
          { status: 'matched', partner_id: partner.client_id }
        );
        if (!mineUpdated || mineUpdated.length === 0) {
          throw new Error('自分の行の更新に失敗しました。');
        }
      } catch (e) {
        // ロールバック: 相手をwaitingに戻す
        try {
          await patchRow(`client_id=eq.${encodeVal(partner.client_id)}`, { status: 'waiting', partner_id: null });
        } catch { /* best effort */ }
        throw e;
      }

      toast('🎉 ランダムマッチングが成立しました！');
      await refreshState();
      return true;
    } finally {
      matching = false;
    }
  }

  /* ---------------- キュー表示 ---------------- */
  async function renderQueue() {
    const list = $('#queue-list');
    const countEl = $('#queue-count');
    try {
      const rows = await rest(
        `${TABLE}?status=eq.waiting&select=client_id,name,note,art,created_at&order=created_at.asc&limit=24`
      );
      const items = Array.isArray(rows) ? rows : [];
      const others = items.filter((r) => r.client_id !== MY_ID);
      countEl.textContent = `${others.length}件待機中`;

      list.textContent = '';
      if (others.length === 0) {
        const p = document.createElement('p');
        p.className = 'empty-text';
        p.textContent = myRow ? '待機中の相手はまだいません。登録したまま待つか、友だちを招待してみましょう。' : '待機中のOCはまだいません。最初に登録してみましょう！';
        list.appendChild(p);
        return;
      }
      for (const row of others) {
        const item = document.createElement('div');
        item.className = 'queue-item';

        const thumb = document.createElement('div');
        thumb.className = 'thumb';
        renderArtInto(thumb, row.art);

        const meta = document.createElement('div');
        meta.className = 'meta';
        const name = document.createElement('p');
        name.className = 'q-name';
        name.textContent = row.name || '(名前なし)';
        const note = document.createElement('p');
        note.className = 'q-note';
        note.textContent = row.note || '';
        meta.append(name, note);

        item.append(thumb, meta);
        list.appendChild(item);
      }
    } catch (e) {
      countEl.textContent = '取得失敗';
      list.textContent = '';
      const p = document.createElement('p');
      p.className = 'empty-text';
      p.textContent = '待機中のOCを取得できませんでした。時間をおいて再度お試しください。';
      list.appendChild(p);
    }
  }

  /* ---------------- 全体リフレッシュ ---------------- */
  async function refreshState() {
    try {
      const row = await fetchMyRow();
      if (!row) {
        showFormOnly();
      } else {
        renderMyRow(row);
        if (row.status === 'matched' && row.partner_id) {
          const partner = await fetchPartnerRow(row.partner_id).catch(() => null);
          await renderPartner(partner);
        }
      }
    } catch (e) {
      // オフライン時などは表示を保ったまま次回に再試行
      console.warn('[OC kakiai] refresh failed:', e);
    }
    await renderQueue();

    // 自動マッチング
    const auto = $('#auto-match').checked;
    if (auto && myRow && myRow.status === 'waiting') {
      tryMatchOnce().catch((e) => console.warn('[OC kakiai] auto match failed:', e));
    }
  }

  /* ---------------- イベント ---------------- */
  $('#entry-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    showFormError('');

    const name = $('#name-input').value.trim();
    const note = $('#note-input').value.trim();
    const art = (artValue || '').trim();

    if (!name) return showFormError('OCの名前を入力してください（30文字まで）。');
    if (name.length > 30) return showFormError('OCの名前は30文字までにしてください。');
    if (note.length > 140) return showFormError('メモは140文字までにしてください。');
    if (!art) return showFormError('OCのイラスト（画像・URL・テキスト絵のいずれか）を用意してください。');
    if (art.length > ART_MAX) return showFormError('イラストのデータが大きすぎます。もう少し小さな画像でお試しください。');
    if ((currentMode === 'url') && !/^https?:\/\//i.test(art)) {
      return showFormError('画像URLは https:// または http:// で始まるものにしてください。');
    }

    const btn = $('#submit-btn');
    btn.disabled = true;
    btn.textContent = '登録中…';
    try {
      // 既存行があれば再登録せず状態表示へ
      const existing = await fetchMyRow();
      if (existing) {
        renderMyRow(existing);
        toast('すでに登録済みです。現在の状態を表示しています。');
        await refreshState();
        return;
      }
      const inserted = await rest(TABLE, {
        method: 'POST',
        body: { client_id: MY_ID, name, note, art, status: 'waiting', partner_id: null },
        prefer: 'return=representation',
      });
      const row = (inserted && inserted[0]) || { client_id: MY_ID, name, note, art, status: 'waiting', partner_id: null };
      renderMyRow(row);
      toast('待機キューに登録しました！');
      await refreshState();
      document.getElementById('my-card').scrollIntoView({ behavior: 'smooth', block: 'start' });
    } catch (err) {
      showFormError(`登録に失敗しました: ${err.message}`);
    } finally {
      btn.disabled = false;
      btn.textContent = '登録して待機キューに入る';
    }
  });

  $('#match-btn').addEventListener('click', async () => {
    const btn = $('#match-btn');
    btn.disabled = true;
    btn.textContent = '探し中…';
    try {
      const ok = await tryMatchOnce();
      if (!ok) {
        // 本当に相手がいるか確認して案内を分ける
        const candidates = await fetchWaitingCandidates().catch(() => []);
        if (candidates.length === 0) {
          toast('まだ待機中の相手がいません。しばらく待って自動マッチングをお試しください。');
        } else {
          toast('相手は見つかりましたが、先に他の人と成立したようです。もう一度お試しください。');
        }
      }
    } catch (err) {
      toast(`マッチングに失敗しました: ${err.message}`, true);
    } finally {
      btn.disabled = false;
      btn.textContent = '🎲 今すぐ相手を探す';
    }
  });

  async function deleteMyRow() {
    // matched時は相手参照（FK）があるため先に相手をwaitingへ戻す
    if (myRow && myRow.status === 'matched' && myRow.partner_id) {
      try {
        await patchRow(`client_id=eq.${encodeVal(myRow.partner_id)}`, { status: 'waiting', partner_id: null });
      } catch { /* best effort */ }
    }
    await rest(`${TABLE}?client_id=eq.${MY_ID}`, { method: 'DELETE' });
  }

  $('#cancel-btn').addEventListener('click', async () => {
    if (!confirm('登録を取り消して待機キューから離れますか？')) return;
    try {
      await deleteMyRow();
      // フォームの入力（名前・メモ）は残して再登録しやすくする
      showFormOnly();
      toast('登録を取り消しました。');
      await renderQueue();
    } catch (err) {
      toast(`キャンセルに失敗しました: ${err.message}`, true);
    }
  });

  $('#finish-btn').addEventListener('click', async () => {
    if (!confirm('交換を終えて自分の登録を削除しますか？（相手は待機中に戻ります）')) return;
    try {
      await deleteMyRow();
      showFormOnly();
      toast('おつかれさまでした！また描き合いましょう 🎨');
      await renderQueue();
    } catch (err) {
      toast(`削除に失敗しました: ${err.message}`, true);
    }
  });

  const autoToggle = $('#auto-match');
  autoToggle.checked = localStorage.getItem(LS_AUTO_KEY) !== 'off';
  autoToggle.addEventListener('change', () => {
    localStorage.setItem(LS_AUTO_KEY, autoToggle.checked ? 'on' : 'off');
    if (autoToggle.checked) refreshState();
  });

  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) refreshState();
  });

  /* ---------------- 起動 ---------------- */
  refreshState();
  setInterval(refreshState, POLL_MS);
})();
