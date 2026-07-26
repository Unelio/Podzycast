'use strict';

const global = require('./helper_global');
const { setItemCounts } = require('./helper_navigation');
const fs = require('fs');
const { translateSync } = require('./i18n');

/**
 * Helper to mark a Podcast as Favorite (subscribe to it)
 * when clicking the heart icon.
 *
 * @param {DOMElement} _Self
 * @param {String} _ArtistName
 * @param {String} _CollectionName
 * @param {String} _Artwork30
 * @param {String} _Artwork60
 * @param {String} _Artwork100
 * @param {String} _FeedUrl
 */
function setFavorite(_Self, _ArtistName, _CollectionName, _Artwork30, _Artwork60, _Artwork100, _FeedUrl) {
    if (typeof _FeedUrl !== 'string' || _FeedUrl.trim() === '' || _FeedUrl === 'undefined' || _FeedUrl === 'null') {
        console.error('Invalid feed URL, favorite not saved:', _FeedUrl);
        return;
    }

    let Feed = {
        'artistName': global.sanitizeString(_ArtistName),
        'collectionName': global.sanitizeString(_CollectionName),
        'artworkUrl30': global.sanitizeString(_Artwork30),
        'artworkUrl60': global.sanitizeString(_Artwork60),
        'artworkUrl100': global.sanitizeString(_Artwork100),
        'feedUrl': _FeedUrl,
        'addToInbox': true,
        'feedUrlStatus': 200 // Set default URL status to 200
    };

    if (_Self !== null) {
        _Self.classList.remove('bi-bookmark-heart');
        _Self.classList.add('set-favorite', 'bi-bookmark-heart-fill');
        _Self.setAttribute('title', translateSync('Unsubscribe'));
    }

    let JsonContent = [];

    if (global.fileExistsAndIsNotEmpty(global.saveFilePath)) {
        JsonContent = JSON.parse(fs.readFileSync(global.saveFilePath, 'utf-8'));
    } else {
        fs.writeFileSync(global.saveFilePath, JSON.stringify(JsonContent, null, 2));
    }

    if (!global.isAlreadySaved(_FeedUrl)) {
        JsonContent.push(Feed);
    }

    fs.writeFileSync(global.saveFilePath, JSON.stringify(JsonContent, null, 2));
    global.refreshStatisticsFile();

    setItemCounts();
}
module.exports.setFavorite = setFavorite;
