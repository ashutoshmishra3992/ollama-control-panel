import { app, BrowserWindow, clipboard, dialog, ipcMain, nativeTheme } from 'electron';
import { join } from 'node:path';
import type {
  ActiveHostSnapshot,
  ChatMessage,
  ChatOptions,
  NavSection,
  SaveHostInput,
} from '../shared/types';
import { store } from './store';
import { localServer } from './localServer';
import {
  abortAllStreams,
  abortChatStream,
  cancelPullModel,
  checkModelUpdates,
  copyModel,
  deleteModel,
  listInstalledModels,
  listRunningModels,
  setModelKeepAlive,
  showModel,
  startChatStream,
  startPullModel,
  testHostConnection,
} from './ollamaClient';
import { getSystemStats } from './systemStats';
import { appTray } from './tray';
import { poller } from './polling';

let mainWindow: BrowserWindow | null = null;
let isQuitting = false;
let statsTimer: NodeJS.Timeout | null = null;

function sendToRenderer(channel: string, payload: unknown): void {
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.webContents.send(channel, payload);
  }
}

function showMainWindow(section?: NavSection): void {
  if (!mainWindow || mainWindow.isDestroyed()) {
    createWindow();
  }
  if (!mainWindow) return;
  if (mainWindow.isMinimized()) mainWindow.restore();
  mainWindow.show();
  mainWindow.focus();
  if (section) {
    sendToRenderer('app:navigate', section);
  }
}

function syncTray(activeSnapshot?: ActiveHostSnapshot | null): void {
  const cfg = store.getConfig();
  const activeHost = cfg.hosts.find((h) => h.id === cfg.activeHostId) || cfg.hosts[0];
  const snap = activeSnapshot !== undefined ? activeSnapshot : poller.getActiveSnapshot();
  appTray.updateState({
    localState: localServer.getStatus().state,
    activeHostId: activeHost.id,
    activeHostName: activeHost.name,
    runningModels: snap?.online ? snap.runningModels : [],
  });
}

function createWindow(): void {
  const cfg = store.getConfig();
  nativeTheme.themeSource = cfg.theme;

  mainWindow = new BrowserWindow({
    width: 1280,
    height: 820,
    minWidth: 960,
    minHeight: 640,
    title: 'Ollama Control Panel',
    backgroundColor: cfg.theme === 'light' ? '#fafafa' : '#09090b',
    autoHideMenuBar: true,
    show: false,
    webPreferences: {
      preload: join(__dirname, '..', 'preload', 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });

  mainWindow.once('ready-to-show', () => {
    mainWindow?.show();
  });

  mainWindow.on('close', (e) => {
    if (!isQuitting && store.getConfig().closeToTray) {
      e.preventDefault();
      mainWindow?.hide();
    }
  });

  mainWindow.on('closed', () => {
    mainWindow = null;
  });

  const devUrl = process.env.VITE_DEV_SERVER_URL;
  if (devUrl) {
    void mainWindow.loadURL(devUrl);
  } else {
    void mainWindow.loadFile(join(__dirname, '..', '..', 'dist', 'index.html'));
  }
}

function registerIpc(): void {
  ipcMain.handle('config:get', () => store.getConfig());

  ipcMain.handle('config:updateSettings', (_e, patch) => {
    const updated = store.updateSettings(patch);
    nativeTheme.themeSource = updated.theme;
    poller.restartTimers();
    void poller.pollActiveHost();
    syncTray();
    return updated;
  });

  ipcMain.handle('hosts:save', (_e, input: SaveHostInput) => {
    const updated = store.saveHost(input);
    void poller.refreshNow();
    syncTray();
    return updated;
  });

  ipcMain.handle('hosts:delete', (_e, hostId: string) => {
    const updated = store.deleteHost(hostId);
    void poller.refreshNow();
    syncTray();
    return updated;
  });

  ipcMain.handle('hosts:test', (_e, input: SaveHostInput) => testHostConnection(input));

  ipcMain.handle('local:status', () => localServer.getStatus());
  ipcMain.handle('local:start', async () => {
    const status = await localServer.start();
    void poller.refreshNow();
    return status;
  });
  ipcMain.handle('local:stop', async () => {
    const status = await localServer.stop();
    void poller.refreshNow();
    return status;
  });
  ipcMain.handle('local:restart', async () => {
    const status = await localServer.restart();
    void poller.refreshNow();
    return status;
  });
  ipcMain.handle('local:pickBinary', async () => {
    if (!mainWindow) return null;
    const result = await dialog.showOpenDialog(mainWindow, {
      title: 'Select Ollama executable',
      properties: ['openFile'],
      filters:
        process.platform === 'win32'
          ? [{ name: 'Executable', extensions: ['exe'] }]
          : undefined,
    });
    if (result.canceled || result.filePaths.length === 0) return null;
    return result.filePaths[0];
  });

  ipcMain.handle('poll:getHostStatuses', () => poller.getHostStatuses());
  ipcMain.handle('poll:getActiveSnapshot', () => poller.getActiveSnapshot());
  ipcMain.handle('poll:refreshNow', () => poller.refreshNow());

  ipcMain.handle('system:stats', () => getSystemStats());

  ipcMain.handle('models:list', (_e, hostId: string) => listInstalledModels(hostId));
  ipcMain.handle('models:listRunning', (_e, hostId: string) => listRunningModels(hostId));
  ipcMain.handle('models:show', (_e, hostId: string, model: string) => showModel(hostId, model));
  ipcMain.handle('models:copy', async (_e, hostId: string, source: string, destination: string) => {
    await copyModel(hostId, source, destination);
    await poller.pollActiveHost();
  });
  ipcMain.handle('models:delete', async (_e, hostId: string, model: string) => {
    await deleteModel(hostId, model);
    await poller.pollActiveHost();
  });
  ipcMain.handle(
    'models:keepAlive',
    async (_e, hostId: string, model: string, keepAlive: string | number) => {
      await setModelKeepAlive(hostId, model, keepAlive);
      await poller.pollActiveHost();
    }
  );
  ipcMain.handle('models:checkUpdates', (_e, hostId: string, modelNames?: string[]) =>
    checkModelUpdates(hostId, modelNames)
  );
  ipcMain.handle('models:startPull', (_e, hostId: string, model: string) => {
    const pullId = startPullModel(hostId, model, (event) => {
      sendToRenderer('models:pullProgress', event);
      if (event.done && !event.cancelled && !event.error) {
        void poller.pollActiveHost();
      }
    });
    return { pullId };
  });
  ipcMain.handle('models:cancelPull', (_e, pullId: string) => {
    cancelPullModel(pullId);
  });

  ipcMain.handle(
    'chat:start',
    (
      _e,
      payload: {
        hostId: string;
        model: string;
        messages: ChatMessage[];
        options?: ChatOptions;
        keepAlive?: string | number;
      }
    ) => {
      const streamId = startChatStream(payload, (event) => {
        sendToRenderer('chat:stream', event);
        if (event.done) {
          void poller.pollActiveHost();
        }
      });
      return { streamId };
    }
  );
  ipcMain.handle('chat:abort', (_e, streamId: string) => {
    abortChatStream(streamId);
  });

  ipcMain.handle('app:setTitle', (_e, title: string) => {
    mainWindow?.setTitle(title);
  });
  ipcMain.handle('app:copyText', (_e, text: string) => {
    clipboard.writeText(text);
  });
}

const gotSingleLock = app.requestSingleInstanceLock();
if (!gotSingleLock) {
  app.quit();
} else {
  app.on('second-instance', () => {
    showMainWindow();
  });

  app.whenReady().then(() => {
    store.init();
    registerIpc();
    createWindow();

    appTray.init({
      onShowWindow: () => showMainWindow(),
      onStartLocal: () => {
        void localServer.start().then(() => poller.refreshNow());
      },
      onStopLocal: () => {
        void localServer.stop().then(() => poller.refreshNow());
      },
      onRestartLocal: () => {
        void localServer.restart().then(() => poller.refreshNow());
      },
      onUnloadModel: (hostId, modelName) => {
        void setModelKeepAlive(hostId, modelName, 0)
          .then(() => {
            sendToRenderer('app:notify', { type: 'success', message: `Unloaded ${modelName}` });
            return poller.pollActiveHost();
          })
          .catch((err) => {
            sendToRenderer('app:notify', {
              type: 'error',
              message: `Failed to unload ${modelName}: ${err instanceof Error ? err.message : String(err)}`,
            });
          });
      },
      onOpenSection: (section) => showMainWindow(section),
      onQuit: () => {
        isQuitting = true;
        app.quit();
      },
    });

    localServer.onChange((status) => {
      sendToRenderer('local:status', status);
      syncTray();
    });

    poller.start({
      onHostStatuses: (statuses) => {
        sendToRenderer('poll:hostStatuses', statuses);
      },
      onActiveSnapshot: (snapshot) => {
        sendToRenderer('poll:activeSnapshot', snapshot);
        syncTray(snapshot);
      },
    });

    // Push local system stats every 2.5s while window exists & is visible
    const pushStats = async () => {
      if (!mainWindow || mainWindow.isDestroyed() || !mainWindow.isVisible()) return;
      const stats = await getSystemStats();
      sendToRenderer('system:stats', stats);
    };
    void pushStats();
    statsTimer = setInterval(() => void pushStats(), 2500);
  });

  app.on('before-quit', () => {
    isQuitting = true;
    if (statsTimer) clearInterval(statsTimer);
    poller.stop();
    abortAllStreams();
    localServer.dispose();
    appTray.destroy();
  });

  app.on('window-all-closed', () => {
    if (isQuitting || !store.getConfig().closeToTray) {
      app.quit();
    }
  });
}
