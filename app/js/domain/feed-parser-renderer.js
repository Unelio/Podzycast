'use strict';

const { ipcRenderer } = require('electron');

function createFeedParser() {
    return {
        parse: (xml, maxItems) => ipcRenderer.invoke('parse-feed-background', xml, maxItems),
        close: () => Promise.resolve()
    };
}

module.exports = { createFeedParser };
