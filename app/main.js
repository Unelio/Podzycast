'use strict';

const { app, BrowserWindow, ipcMain, Menu, dialog } = require('electron');
const path = require('path');
const url = require('url');
const fs = require('fs');

const { getPreference, preferencesFilePath, saveDirPath } = require('./js/helper/helper_global');
const global = require('./js/helper/helper_global');
const { registerFeedParserService } = require('./js/domain/feed-parser-service');

registerFeedParserService(ipcMain);

app.setName('Podzycast');

let trayEnabled = getPreference('tray_enabled', false);
let menuBarVisible = getPreference('menu_bar_visible', false);

let appIcon = null;
const trayIcon = path.join(__dirname, 'img/podzycast-app_icon_white.png');
const windowIcon = path.join(__dirname, 'img/podzycast-app_icon.png');
let win;
let lastNormalWindowBounds = null;
let isQuitting = false;

const DEFAULT_WINDOW_BOUNDS = {
    height: 900,
    width: 1400
};

function ensurePreferencesFile() {
    if (!fs.existsSync(saveDirPath)) {
        fs.mkdirSync(saveDirPath, { recursive: true });
    }

    if (!fs.existsSync(preferencesFilePath)) {
        fs.writeFileSync(preferencesFilePath, '{}');
    }
}

function readStoredWindowState() {
    ensurePreferencesFile();

    const savedState = getPreference('window_state', null);

    if (savedState === null || typeof savedState !== 'object') {
        return {
            bounds: { ...DEFAULT_WINDOW_BOUNDS },
            isMaximized: false,
            isMinimized: false
        };
    }

    const bounds = savedState.bounds && typeof savedState.bounds === 'object' ? savedState.bounds : {};

    return {
        bounds: {
            height: Math.max(Number(bounds.height) || DEFAULT_WINDOW_BOUNDS.height, DEFAULT_WINDOW_BOUNDS.height),
            width: Math.max(Number(bounds.width) || DEFAULT_WINDOW_BOUNDS.width, DEFAULT_WINDOW_BOUNDS.width),
            x: Number.isFinite(Number(bounds.x)) ? Number(bounds.x) : undefined,
            y: Number.isFinite(Number(bounds.y)) ? Number(bounds.y) : undefined
        },
        isMaximized: Boolean(savedState.isMaximized),
        isMinimized: Boolean(savedState.isMinimized)
    };
}

function saveWindowState() {
    if (!win) {
        return;
    }

    ensurePreferencesFile();

    const isMaximized = win.isMaximized();
    const isMinimized = win.isMinimized();
    const bounds = isMaximized
        ? (lastNormalWindowBounds || win.getNormalBounds())
        : (isMinimized && lastNormalWindowBounds ? lastNormalWindowBounds : win.getBounds());

    if (!isMinimized && !isMaximized) {
        lastNormalWindowBounds = {
            height: bounds.height,
            width: bounds.width,
            x: bounds.x,
            y: bounds.y
        };
    } else if (isMaximized && !lastNormalWindowBounds) {
        lastNormalWindowBounds = {
            height: bounds.height,
            width: bounds.width,
            x: bounds.x,
            y: bounds.y
        };
    }

    global.setPreference('window_state', {
        bounds: {
            height: Math.max(bounds.height, DEFAULT_WINDOW_BOUNDS.height),
            width: Math.max(bounds.width, DEFAULT_WINDOW_BOUNDS.width),
            x: bounds.x,
            y: bounds.y
        },
        isMaximized,
        isMinimized
    });
}

// Request lock to allow only one instance
// of the app running at the time.
const gotTheLock = app.requestSingleInstanceLock();

function createWindow() {
    const windowState = readStoredWindowState();
    trayEnabled = getPreference('tray_enabled', false);
    menuBarVisible = getPreference('menu_bar_visible', false);
    const shouldStartMinimized = trayEnabled && windowState.isMinimized && !windowState.isMaximized;

    const windowOptions = {
        height: windowState.bounds.height,
        width: windowState.bounds.width,
        backgroundColor: '#222222',
        icon: windowIcon,
        autoHideMenuBar: !menuBarVisible,
        minHeight: 900,
        minWidth: 1400,
        show: false,
        webPreferences: {
            nodeIntegration: false,
            contextIsolation: true,
            sandbox: false,
            preload: path.join(__dirname, 'preload.js')
        }
    };

    if (windowState.bounds.x !== undefined) {
        windowOptions.x = windowState.bounds.x;
    }

    if (windowState.bounds.y !== undefined) {
        windowOptions.y = windowState.bounds.y;
    }

    win = new BrowserWindow(windowOptions);
    win.setAutoHideMenuBar(!menuBarVisible);
    win.setMenuBarVisibility(menuBarVisible);
    lastNormalWindowBounds = {
        height: windowState.bounds.height,
        width: windowState.bounds.width,
        x: windowState.bounds.x,
        y: windowState.bounds.y
    };

    win.loadURL(url.format({
        pathname: path.join(__dirname, 'index.html'),
        protocol: 'file:',
        slashed: true
    }));

    // Load language file
    const file = path.join(__dirname, 'translations/' + app.getLocale() + '.json');
    const defaultFile = path.join(__dirname, 'translations/en.json');
    const loadedLanguage = JSON.parse(fs.readFileSync((fs.existsSync(file)) ? file : defaultFile, 'utf8'));

    function translate(_Phrase) {
        return ((loadedLanguage[_Phrase] === undefined) ? _Phrase : loadedLanguage[_Phrase]);
    }

    function updateTrayMenuItem() {
        const menu = Menu.getApplicationMenu();

        if (!menu) {
            return;
        }

        const trayMenuItem = menu.getMenuItemById('tray_enabled');

        if (trayMenuItem) {
            trayMenuItem.checked = trayEnabled;
        }
    }

    function createTrayIcon() {
        if (!trayEnabled || appIcon !== null) {
            return;
        }

        const { Tray } = require('electron');

        appIcon = new Tray(trayIcon);

        const contextMenu = Menu.buildFromTemplate([
            {
                click: () => {
                    win.show();
                },
                label: translate('Open Pozycast')
            },
            {
                click: () => {
                    win.webContents.send('trigger-menu', 'menu-refresh');
                },
                label: translate('Refresh episode list')
            },
            {
                click: () => {
                    app.quit();
                },
                label: translate('Quit Pozycast')
            }
        ]);

        appIcon.setTitle('Podzycast');
        appIcon.setToolTip('Podzycast');
        appIcon.setContextMenu(contextMenu);

        appIcon.on('click', () => {
            win.isVisible() ? win.hide() : win.show();
        });
    }

    // Define menu template
    const template = [
        {
            label: translate('Edit'),
            submenu: [
                {
                    label: translate('Import OPML'),
                    role: 'import',
                    click: () => {
                        const filePaths = dialog.showOpenDialogSync(win, {
                            properties: ['openFile'],
                            filters: [{ name: 'OPML', extensions: ['opml'] }]
                        });

                        if (filePaths === undefined || filePaths.length === 0) {
                            return;
                        }

                        const filePath = filePaths[0];

                        win.webContents.send('trigger-menu', 'menu-opml:import', filePath); // opml.import(win)
                    }
                },
                {
                    label: translate('Export OPML'),
                    role: 'export',
                    click: () => {
                        let filePath = dialog.showSaveDialogSync(win, {
                            filters: [{ name: 'OPML', extensions: ['opml'] }]
                        });

                        if (filePath === undefined) {
                            return;
                        }

                        win.webContents.send('trigger-menu', 'menu-opml:export', filePath); // opml.export(win)

                    }
                },
                { type: 'separator' },
                {
                    label: translate('Cut'),
                    role: 'cut'
                },
                {
                    label: translate('Copy'),
                    role: 'copy'
                },
                {
                    label: translate('Paste'),
                    role: 'paste'
                }
            ]
        },
        {
            label: translate('View'),
            submenu: [
                {
                    label: translate('Hide Sidebar'),
                    type: 'checkbox',
                    checked: global.getPreference('hide_sidebar', false),
                    accelerator: 'Ctrl+S',
                    click: () => win.webContents.send('trigger-menu', 'menu-sidebar:toggle', 'hide_sidebar')
                },
                { type: 'separator' },
                {
                    label: translate('Reset Zoom'),
                    role: 'resetzoom'
                },
                {
                    label: translate('Zoom In'),
                    role: 'zoomin'
                },
                {
                    label: translate('Zoom Out'),
                    role: 'zoomout'
                },
                { type: 'separator' },
                {
                    label: translate('Color Scheme'),
                    submenu: [
                        {
                            label: translate('Use system defaults'),
                            type: 'radio',
                            checked: global.getPreference('systemmode', false),
                            click: () => win.webContents.send('trigger-menu', 'menu-color:system')
                        },
                        {
                            label: translate('Light Mode'),
                            accelerator: 'Ctrl+Alt+L',
                            type: 'radio',
                            checked: global.getPreference('lightmode', false),
                            click: () => win.webContents.send('trigger-menu', 'menu-color:light')
                        },
                        {
                            label: translate('Dark Mode'),
                            accelerator: 'Ctrl+Alt+D',
                            type: 'radio',
                            checked: global.getPreference('darkmode', false),
                            click: () => win.webContents.send('trigger-menu', 'menu-color:dark')
                        }
                    ]
                },
                { role: 'togglefullscreen', label: translate('Toggle Full Screen') }
            ]
        },
        {
            label: translate('Player'),
            submenu: [
                {
                    label: translate('Play/Pause'),
                    accelerator: 'Space',
                    registerAccelerator: false,
                    click: () => win.webContents.send('trigger-menu', 'menu-play-pause')
                },
                { type: 'separator' },
                {
                    label: translate('30sec Reply'),
                    accelerator: 'Left',
                    click: () => win.webContents.send('trigger-menu', 'menu-reply')
                },
                {
                    label: translate('30sec Forward'),
                    accelerator: 'Right',
                    click: () => win.webContents.send('trigger-menu', 'menu-forward')
                },
                { type: 'separator' },
                {
                    label: translate('Volume Up'),
                    accelerator: 'Plus',
                    click: () => win.webContents.send('trigger-menu', 'menu-volume-up')
                },
                {
                    label: translate('Volume Down'),
                    accelerator: '-',
                    click: () => win.webContents.send('trigger-menu', 'menu-volume-down')
                }
            ]
        },
        {
            label: translate('Go To'),
            submenu: [
                {
                    label: translate('New Episodes'),
                    accelerator: 'Ctrl+1',
                    click: () => win.webContents.send('trigger-menu', 'menu-episodes')
                },
                {
                    label: translate('Favorites'),
                    accelerator: 'Ctrl+2',
                    click: () => win.webContents.send('trigger-menu', 'menu-favorites')
                },
                {
                    label: translate('History'),
                    accelerator: 'Ctrl+3',
                    click: () => win.webContents.send('trigger-menu', 'menu-history')
                },
                {
                    label: translate('Statistics'),
                    accelerator: 'Ctrl+4',
                    click: () => win.webContents.send('trigger-menu', 'menu-statistics')
                }
            ]
        },
        {
            label: translate('Settings'),
            submenu: [
                {
                    id: 'tray_enabled',
                    label: translate('Notification Area'),
                    accelerator: 'Ctrl+Alt+M',
                    type: 'checkbox',
                    checked: trayEnabled,
                    click: () => win.webContents.send('trigger-menu', 'toggle-property', 'tray_enabled')
                },
                {
                    label: translate('Proxy Mode'),
                    accelerator: 'Ctrl+Alt+P',
                    type: 'checkbox',
                    checked: global.getPreference('proxy_enabled', false),
                    click: () => win.webContents.send('trigger-menu', 'toggle-property', 'proxy_enabled')
                },
                {
                    label: translate('Track History'),
                    accelerator: 'Ctrl+Alt+H',
                    type: 'checkbox',
                    checked: global.getPreference('track_history', true),
                    click: () => win.webContents.send('trigger-menu', 'toggle-property', 'track_history')
                }
            ]
        }
    ];

    // Register some IPC handler
    ipcMain.handle('sys-language', () => {
        return loadedLanguage;
    });

    ipcMain.handle('i18n', async (event, phrase) => {
        return translate(phrase);
    });

    ipcMain.on('i18n-sync', (event, phrase) => {
        event.returnValue = translate(phrase);
    });

    ipcMain.handle('dark-mode:toggle', () => {
        return true;
    });

    ipcMain.handle('lang', () => {
        return app.getLocale();
    });

    ipcMain.on('tray-enabled-changed', () => {
        trayEnabled = getPreference('tray_enabled', false);

        if (trayEnabled) {
            createTrayIcon();
            updateTrayMenuItem();
            return;
        }

        dialog.showMessageBoxSync(win, {
            buttons: [translate('Close')],
            detail: translate('A restart is required to disable the notification area and apply this change.'),
            title: translate('Restart required'),
            type: 'info'
        });

        app.relaunch();
        app.quit();
    });

    ipcMain.on('show-ctx-menu-playlist', (event, target) => {
        const template = [
            {
                label: translate('Rename'),
                click: () => event.sender.send('ctx-playlist-command', 'ctx-cmd-rename', target)
            },
            {
                label: translate('Delete'),
                click: () => event.sender.send('ctx-playlist-command', 'ctx-cmd-delete', target)
            }
        ];
        const menu = Menu.buildFromTemplate(template);
        menu.popup(BrowserWindow.fromWebContents(event.sender));
    });

    ipcMain.on('show-ctx-menu-podcast', (event, target, feedUrl, submenu) => {
        let submenuTemplate = JSON.parse(submenu);

        for (let index = 0; index < submenuTemplate.length; index++) {
            const element = submenuTemplate[index];
            element['click'] = () => event.sender.send('ctx-podcast-command', 'ctx-cmd-add', target, element.label, feedUrl);
        }

        const template = [
            {
                label: translate('Push to New Episodes'),
                type: 'checkbox',
                checked: global.isAddedToInbox(feedUrl),
                click: () => event.sender.send('ctx-podcast-command', 'ctx-cmd-push', target, null, feedUrl)
            },
            { type: 'separator' },
            {
                label: translate('Unsubscribe'),
                click: () => event.sender.send('ctx-podcast-command', 'ctx-cmd-unsubscribe', target, null, feedUrl)
            }
        ];
        const menu = Menu.buildFromTemplate(template);
        menu.popup(BrowserWindow.fromWebContents(event.sender));
    });

    ipcMain.on('show-ctx-menu-episode', (event, target, submenu) => {
        const submenuTemplate = JSON.parse(submenu);

        for (let index = 0; index < submenuTemplate.length; index++) {
            const element = submenuTemplate[index];
            element['click'] = () => event.sender.send('ctx-episode-command', 'ctx-cmd-add', target, element.label);
        }

        const template = [
            {
                label: translate('Add to playlist'),
                submenu: submenuTemplate
            }
        ];

        const menu = Menu.buildFromTemplate(template);
        menu.popup(BrowserWindow.fromWebContents(event.sender));
    });

    // Create main menu
    const menu = Menu.buildFromTemplate(template);
    Menu.setApplicationMenu(menu);

    win.webContents.on('before-input-event', (event, input) => {
        if (input.type === 'keyDown' && input.control && !input.meta && !input.alt) {
            const key = input.key.toLowerCase();

            if (key === 'i' && input.shift) {
                win.webContents.toggleDevTools();
                event.preventDefault();
                return;
            }

            if (!input.shift && (key === 'f' || key === 'n')) {
                win.webContents.send('trigger-menu', key === 'f' ? 'menu-search-input' : 'menu-new_list-input');
                event.preventDefault();
                return;
            }
        }

        if (input.type !== 'keyDown' || input.key !== 'Alt' || input.isAutoRepeat) {
            return;
        }

        if (input.control || input.shift || input.meta) {
            event.preventDefault();
            return;
        }

        menuBarVisible = !menuBarVisible;
        global.setPreference('menu_bar_visible', menuBarVisible);
        win.setAutoHideMenuBar(!menuBarVisible);
        win.setMenuBarVisibility(menuBarVisible);
        event.preventDefault();
    });

    // Tray icon
    createTrayIcon();

    win.on('resize', saveWindowState);
    win.on('move', saveWindowState);
    win.on('maximize', saveWindowState);
    win.on('unmaximize', saveWindowState);
    win.on('minimize', saveWindowState);
    win.on('restore', saveWindowState);
    win.on('close', (event) => {
        saveWindowState();

        if (trayEnabled && !isQuitting) {
            event.preventDefault();
            win.hide();
        }
    });

    if (windowState.isMaximized) {
        win.maximize();
    }

    win.once('ready-to-show', () => {
        if (!win) {
            return;
        }

        if (shouldStartMinimized) {
            win.show();
            win.minimize();
            return;
        }

        win.show();
    });

    // Quit when all windows are closed
    app.on('window-all-closed', () => {
        app.quit();
    });

    win.on('closed', () => {
        win = null;
    });

    app.on('before-quit', () => {
        isQuitting = true;
    });
}

// Check if this is first instance of the app running.
// If not, block it. If yes, allow it.
if (!gotTheLock) {
    app.quit();
} else {
    app.on('second-instance', () => {
        if (win) {
            if (win.isMinimized()) win.restore();
            win.focus();
        }
    });

    // Create win, load the rest of the app, etc...
    app.on('ready', createWindow);
}
