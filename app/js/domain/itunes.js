'use strict';

const { translateSync } = require('../helper/i18n');
const request = require('./request');
const { ITunesSearchApi, Categoires } = require('../classes/itunes_search_api');
const searchView = require('../interface/views/search_view');

/**
 * https://affiliate.itunes.apple.com/resources/documentation/itunes-store-web-service-search-api/#overview
 * Search Podcast:  "https://itunes.apple.com/search?media=podcast&term=freakshow"
 * Search Category: "https://itunes.apple.com/search?media=podcast&limit=10&term=comedy"
 */
function getPodcasts(searchTerm) {
    let itunes = new ITunesSearchApi();
    searchTerm = encodeURIComponent(searchTerm);
    request
        .requestPodcastFeed(itunes.podcast(searchTerm), true)
        .then(async (xml) => {
            const searchResults = await resolveSearchResults(xml);

            if (!searchResults || !Array.isArray(searchResults.results) || searchResults.results.length === 0) {
                searchView.buildResults(await resolveSearchResults(await getTopPodcastsByLanguage()));
                return;
            }

            searchView.buildResults(searchResults);
        })
        .catch((error) => {
            console.error(error);
        });
}
module.exports.getPodcasts = getPodcasts;

/**
 * Pass in a valid Categorie from the itunes_search_api module.
 * And render the Top10 Results.
 * @param {itunes_search_api::Categorie} category
 */
function getTop10(category) {
    let itunes = new ITunesSearchApi();
    request
        .requestPodcastFeed(itunes.top10(category), true)
        .then(async (xml) => {
            searchView.buildResults(await resolveSearchResults(xml));
        })
        .catch((error) => {
            console.error(error);
        });
}
module.exports.getTop10 = getTop10;

/**
 * A pre-defined search to build the
 * discover view with different catagories.
 */
function getDiscover() {
    let itunes = new ITunesSearchApi();
    request
        .requestPodcastFeed(itunes.top10(Categoires.TECHNOLOGY), true)
        .then(async (xml) => {
            searchView.buildDiscover(await resolveSearchResults(xml));
        })
        .catch((error) => {
            console.error(error);
        });
}
module.exports.getDiscover = getDiscover;

function getTopPodcastsByLanguage() {
    const country = mapLangCountry(document.documentElement.lang);
    const topPodcastsUrl = `https://rss.applemarketingtools.com/api/v2/${country}/podcasts/top-podcasts/20/podcasts.json`;

    return request.requestPodcastFeed(topPodcastsUrl, true)
        .then((json) => normalizeTopPodcastsResults(json));
}

async function resolveSearchResults(searchData) {
    if (!searchData || !Array.isArray(searchData.results)) {
        return searchData;
    }

    const itunesApi = new ITunesSearchApi();
    const lookupCache = new Map();

    const results = await Promise.all(searchData.results.map(async (item) => {
        const feedUrl = normalizeFeedUrl(item.feedUrl);

        if (feedUrl) {
            return {
                ...item,
                feedUrl
            };
        }

        const collectionId = item.collectionId;

        if (!collectionId) {
            return item;
        }

        if (!lookupCache.has(collectionId)) {
            lookupCache.set(collectionId, request
                .requestPodcastFeed(itunesApi.lookup(collectionId), true)
                .then((lookupData) => normalizeLookupFeedUrl(lookupData))
                .catch((error) => {
                    console.error(error);
                    return '';
                }));
        }

        const resolvedFeedUrl = await lookupCache.get(collectionId);

        if (!resolvedFeedUrl) {
            return item;
        }

        return {
            ...item,
            feedUrl: resolvedFeedUrl
        };
    }));

    return {
        ...searchData,
        results
    };
}

function normalizeFeedUrl(value) {
    if (typeof value !== 'string') {
        return '';
    }

    const trimmedValue = value.trim();

    if (trimmedValue === '' || trimmedValue === 'undefined' || trimmedValue === 'null') {
        return '';
    }

    return trimmedValue;
}

function normalizeTopPodcastsResults(json) {
    if (!json || !json.feed || !Array.isArray(json.feed.results)) {
        return { results: [] };
    }

    return {
        results: json.feed.results.map((item) => ({
            artistName: item.artistName,
            artworkUrl30: item.artworkUrl100,
            artworkUrl60: item.artworkUrl100,
            artworkUrl100: item.artworkUrl100,
            collectionName: item.name,
            collectionId: item.id
        }))
    };
}

function mapLangCountry(lang) {
    switch (lang) {
        case 'de': return 'de';
        case 'en': return 'us';
        case 'es': return 'es';
        case 'fr': return 'fr';
        case 'it': return 'it';
        case 'ja': return 'jp';
        case 'nl': return 'nl';
        case 'pt': return 'pt';
        case 'pt-BR': return 'pt';
        case 'pt-PT': return 'pt';
        case 'ru': return 'ru';
        default: return 'us';
    }
}

function normalizeLookupFeedUrl(lookupData) {
    if (!lookupData || !Array.isArray(lookupData.results)) {
        return '';
    }

    const resolvedItem = lookupData.results.find((item) => normalizeFeedUrl(item.feedUrl));

    return resolvedItem ? normalizeFeedUrl(resolvedItem.feedUrl) : '';
}


// ---------------------------------------------------------------------------------------------------------------------
// MARK: Image Icons
// ---------------------------------------------------------------------------------------------------------------------

function getIcon(_PodcastInfos) {
    // TODO: figure out how to resolve these lint warnings without ruining the replace logic
    // eslint-disable-next-line quotes, no-useless-escape
    let artists = _PodcastInfos.artistName.replace(/([\'])/g, "\\'").replace(/([\"])/g, '&quot;');
    // eslint-disable-next-line quotes, no-useless-escape
    let collection = _PodcastInfos.collectionName.replace(/([\'])/g, "\\'").replace(/([\"])/g, '&quot;');
    let artwork30 = _PodcastInfos.artworkUrl30;
    let artwork60 = _PodcastInfos.artworkUrl60;
    let artwork100 = _PodcastInfos.artworkUrl100;
    let feedUrl = _PodcastInfos.feedUrl;

    return `<i
      class="bi bi-bookmark"
            title="${translateSync('Subscribe')}"
      onclick="window.navAPI.subscribePodcast(this, '${artists}', '${collection}', '${artwork30}', '${artwork60}', '${artwork100}', '${feedUrl}')"
      style="font-size: 1.5rem;">
    </i>`;
}
module.exports.getIcon = getIcon;

function getFullIcon() {
        return `<i class="bi bi-bookmark set-favorite" title="${translateSync('Unsubscribe')}" style="font-size: 1.5rem;"></i>`;
}
module.exports.getFullIcon = getFullIcon;
