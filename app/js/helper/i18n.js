'use strict';

const { ipcRenderer } = require('electron');

function translateSync(phrase) {
    try {
        const translatedPhrase = ipcRenderer.sendSync('i18n-sync', phrase);

        return (translatedPhrase === undefined || translatedPhrase === null || translatedPhrase === '')
            ? phrase
            : translatedPhrase;
    } catch (error) {
        return phrase;
    }
}

module.exports = {
    translateSync
};