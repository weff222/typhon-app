// Tauri updater for TYPHON. All state is shown in Settings > Informacje > Aktualizacja.
// Runs only inside Tauri; no-op in a browser.
(function () {
  const T = window.__TAURI__;
  if (!T || !T.core || !T.core.invoke || !T.core.Channel) return;
  const invoke = T.core.invoke;
  const Channel = T.core.Channel;

  let updateInfo = null;
  let busy = false;
  window.reefUpdateState = window.reefUpdateState || {
    status: 'idle', version: null, progress: 0, detail: '', error: ''
  };

  function setState(patch) {
    Object.assign(window.reefUpdateState, patch);
    if (typeof window.reefScheduleRender === 'function') window.reefScheduleRender();
  }
  const mb = bytes => (bytes / 1024 / 1024).toLocaleString('pl-PL', { minimumFractionDigits: 1, maximumFractionDigits: 1 });

  async function checkUpdate() {
    if (busy) return;
    busy = true;
    setState({ status: 'checking', progress: 0, detail: '', error: '' });
    try {
      const info = await invoke('plugin:updater|check');
      if (info && info.version) {
        updateInfo = info;
        setState({ status: 'available', version: info.version, detail: '', error: '' });
      } else {
        updateInfo = null;
        setState({ status: 'none', version: null, detail: '', error: '' });
      }
    } catch (e) {
      updateInfo = null;
      setState({ status: 'error', error: 'Nie udało się sprawdzić aktualizacji. Sprawdź połączenie z internetem.', detail: '', version: null });
    } finally {
      busy = false;
    }
  }

  async function startUpdate() {
    if (busy) return;
    if (!updateInfo) { await checkUpdate(); if (!updateInfo) return; }
    busy = true;
    setState({ status: 'downloading', progress: 0, detail: `0,0 / ${updateInfo.size ? mb(updateInfo.size) : '…'} MB`, error: '' });
    let downloaded = 0, total = Number(updateInfo.size) || 0, lastTime = Date.now(), lastBytes = 0, speed = 0;
    const windows = /Windows/i.test(navigator.userAgent);
    try {
      const onEvent = new Channel();
      onEvent.onmessage = e => {
        if (!e || !e.event) return;
        if (e.event === 'Started') {
          total = Number(e.data?.contentLength) || total;
          setState({ status: 'downloading', progress: 0, detail: total ? `0,0 / ${mb(total)} MB` : 'Łączenie…' });
        } else if (e.event === 'Progress') {
          downloaded += Number(e.data?.chunkLength) || 0;
          const now = Date.now(), dt = (now - lastTime) / 1000;
          if (dt >= 0.4) { speed = (downloaded - lastBytes) / dt / 1048576; lastBytes = downloaded; lastTime = now; }
          const pct = total ? Math.min(100, (downloaded / total) * 100) : 0;
          const detail = total
            ? `${mb(downloaded)} / ${mb(total)} MB${speed > 0 ? ` · ${speed.toLocaleString('pl-PL', { minimumFractionDigits: 1, maximumFractionDigits: 1 })} MB/s` : ''}`
            : `${mb(downloaded)} MB`;
          setState({ status: 'downloading', progress: pct, detail });
        } else if (e.event === 'Finished') {
          setState({ status: 'installing', progress: 100, detail: '' });
        }
      };
      await invoke('plugin:updater|download_and_install', {
        rid: updateInfo.rid,
        onEvent,
        restartAfterInstall: windows
      });
      // Windows installer restarts the app itself. Other systems need an explicit restart.
      setState({ status: windows ? 'installing' : 'installed', progress: 100, detail: '', version: updateInfo.version });
    } catch (e) {
      const message = e && e.message ? e.message : String(e || 'Nieznany błąd');
      setState({ status: 'error', error: `Nie udało się zainstalować aktualizacji: ${message}`, progress: 0, detail: '' });
    } finally {
      busy = false;
    }
  }

  async function restartApp() {
    try {
      await invoke('reef_restart');
    } catch {
      try {
        if (T.process?.relaunch) await T.process.relaunch();
        else throw new Error('brak restartu');
      } catch {
        setState({ status: 'error', error: 'Zamknij i uruchom TYPHON ponownie, aby dokończyć aktualizację.' });
      }
    }
  }

  function retryUpdate() {
    if (updateInfo && !['none', 'error'].includes(window.reefUpdateState.status)) startUpdate();
    else checkUpdate();
  }

  window.reefCheckUpdate = checkUpdate;
  window.reefStartUpdate = startUpdate;
  window.reefRestartApp = restartApp;
  window.reefRetryUpdate = retryUpdate;
  setTimeout(checkUpdate, 2500);
})();
