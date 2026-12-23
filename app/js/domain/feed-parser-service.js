'use strict';

const { createFeedParser } = require('./feed-parser-client');

function registerFeedParserService(ipcMain) {
    let parser = null;
    let activeRequests = 0;
    let idleTimer = null;

    ipcMain.handle('parse-feed-background', async (event, xml, maxItems) => {
        clearTimeout(idleTimer);
        if (parser === null) parser = createFeedParser();
        activeRequests++;
        try {
            return await parser.parse(xml, maxItems);
        } finally {
            activeRequests--;
            if (activeRequests === 0) {
                idleTimer = setTimeout(() => {
                    const idleParser = parser;
                    parser = null;
                    idleParser.close();
                }, 5000);
            }
        }
    });
}

module.exports = { registerFeedParserService };
