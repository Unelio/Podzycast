'use strict';

const path = require('path');
const { Worker } = require('worker_threads');

let sharedParser = null;

// All background operations share one worker to limit CPU usage.
function startFeedParser() {
    const worker = new Worker(path.join(__dirname, 'feed-parse-worker.js'));
    const pending = new Map();
    let nextId = 0;
    let failure = null;

    const rejectPending = (error) => {
        failure = error;
        pending.forEach(({ reject }) => reject(error));
        pending.clear();
    };

    worker.on('message', ({ id, result, error }) => {
        const callback = pending.get(id);
        if (!callback) return;
        pending.delete(id);
        if (error) callback.reject(new Error(error));
        else callback.resolve(result);
    });
    worker.on('error', rejectPending);
    worker.on('exit', (code) => rejectPending(new Error(`Feed parser stopped (code ${code})`)));

    return {
        parse(xml, maxItems) {
            if (failure) return Promise.reject(failure);
            return new Promise((resolve, reject) => {
                const id = nextId++;
                pending.set(id, { resolve, reject });
                try {
                    worker.postMessage({ id, xml, maxItems });
                } catch (error) {
                    pending.delete(id);
                    reject(error);
                }
            });
        },
        close() {
            return worker.terminate();
        }
    };
}

function createFeedParser() {
    if (sharedParser === null) {
        sharedParser = { parser: startFeedParser(), users: 0 };
    }
    const shared = sharedParser;
    shared.users++;
    let closed = false;
    return {
        parse: shared.parser.parse,
        close() {
            if (closed) return Promise.resolve();
            closed = true;
            shared.users--;
            if (shared.users === 0) {
                sharedParser = null;
                return shared.parser.close();
            }
            return Promise.resolve();
        }
    };
}

module.exports = { createFeedParser };
