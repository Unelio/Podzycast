'use strict';

const { parentPort } = require('worker_threads');
const { parseXmlToJson } = require('./request');

parentPort.on('message', ({ id, xml, maxItems }) => {
    try {
        parentPort.postMessage({ id, result: parseXmlToJson(xml, maxItems) });
    } catch (error) {
        parentPort.postMessage({ id, error: error.message || String(error) });
    }
});
