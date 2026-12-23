'use strict';

const fs = require('fs');
const http = require('http');
const https = require('https');
const axios = require('axios');
const { XMLParser } = require('fast-xml-parser');
const global = require('../helper/helper_global');

const axiosInstance = axios.create({
    // fixes issue with proxy mode due to how electron apps are packaged
    adapter: 'http',
    headers: {
        'Accept': 'application/xml, text/xml',
        'User-Agent': 'Poddcast App'
    }
});

/**
 * Request the entire RSS feed for a given podcast URL.
 * @param {string} feedUrl RSS URL of the podcast feed.
 * @param {boolean} returnRawData Whether the response should be parsed from xml into a podcast JSON object.
 * @returns RSS feed in JSON format. If returnRawData is true, returns unparsed data.
 */
function requestPodcastFeed(feedUrl, returnRawData, maxItems, options = {}) {
    return new Promise((resolve, reject) => {

        let requestConfig = {};
        let feedUrlObject = null;

        try {
            feedUrlObject = new URL(feedUrl);
        } catch (error) {
            reject(error);
            return;
        }

        // if proxy is not enabled, explicitly disable for axios
        if (!global.isProxySet()) {
            requestConfig = {
                proxy: false
            };
        }

        if (options.timeout) {
            requestConfig.timeout = options.timeout;
        }

        if (feedUrlObject.protocol === 'https:') {
            /**
             * NOTE: Allow URLs with expired SSL certificate. Do not reject them.
             * TODO: Could be a config option for the user to enable/disable more security
             */
            requestConfig.httpsAgent = new https.Agent({
                rejectUnauthorized: false
            });
        } else if (feedUrlObject.protocol === 'http:') {
            requestConfig.httpAgent = new http.Agent();
        }

        axiosInstance
            .get(feedUrl, requestConfig)
            .then(async function (response) {
                updateFeedStatus(feedUrl, response.status);

                if (response.status >= 400) {
                    reject(`Feed request to ${feedUrl} failed with status code ${response.status}.`);
                }

                if (returnRawData === undefined || returnRawData === false) {
                    resolve(options.parse ? await options.parse(response.data, maxItems) : parseXmlToJson(response.data, maxItems));
                } else {
                    resolve(response.data);
                }
            })
            .catch(function (error) {
                console.error('Broken FeedUrl:', feedUrl);
                updateFeedStatus(feedUrl, 503);
                reject(error);
            });
    });
}
module.exports.requestPodcastFeed = requestPodcastFeed;

function parseXmlToJson(xml, maxItems) {
    let rss = { items: [] };

    const parserOptions = {
        ignoreAttributes: false,
        processEntities: {
            enabled: true,
            maxTotalExpansions: 10000
        }
    };

    let result;

    try {
        result = new XMLParser(parserOptions).parse(xml);
    } catch (error) {
        if (error && error.message && error.message.includes('Entity expansion limit exceeded')) {
            result = new XMLParser({
                ignoreAttributes: false,
                processEntities: false
            }).parse(xml);
        } else {
            throw error;
        }
    }

    let channel = result.rss && result.rss.channel ? result.rss.channel : result.feed;
    if (Array.isArray(channel)) channel = channel[0];

    if (channel.title) {
        rss.title = channel.title;
    }

    if (channel.description) {
        rss.description = channel.description;
    }

    rss.link = channel.link && channel.link.href ? channel.link.href : channel.link;
    rss.category = channel.category || [];

    if (channel.image) {
        rss.image = channel.image.url;
    }

    if (!rss.image && channel['itunes:image']) {
        rss.image = channel['itunes:image']['@_href'];
    }


    let items = channel.item !== undefined ? channel.item : channel.entry;
    if (items && !Array.isArray(items)) {
        /**
         * the main 'items' code block below expects the items variable to be an Array of Objects
         * but if in the originating XML the channel element contains only a single item, the items
         * variable is set to a literal Object instead of an Array of Objects of length 1. It is fixed
         * here so the items variable behaves the same whether it contains 1 or many items
         */
        items = [items];
    }

    if (Array.isArray(items)) {
        const itemsToProcess = maxItems ? items.slice(0, maxItems) : items;

        itemsToProcess.forEach(val => {
            /**
             * TODO: Update podcast episode object keys to use camelcase.
             *      This will require updating the names in other files.
             */
            /* eslint-disable camelcase */
            let obj = {};
            obj.title = val['itunes:title'] !== undefined ? val['itunes:title'] : val.title;
            obj.id = val.guid && val.guid.$t ? val.guid.$t : val.id;
            obj.description = val.summary && val.summary.$t ? val.summary.$t : val.description;

            if (val.enclosure === undefined) {
                // skip processing this episode because it is missing a link
                return;
            }
            obj.url = val.enclosure['@_url'];

            obj.type = val.enclosure['@_type'];
            obj.link = obj.url;
            obj.author = val.author && val.author.name ? val.author.name : val['dc:creator'];
            obj.published = val.created ? Date.parse(val.created) : val.pubDate ? Date.parse(val.pubDate) : Date.now();
            obj.created = val.updated ? Date.parse(val.updated) : val.pubDate ? Date.parse(val.pubDate) : val.created ? Date.parse(val.created) : Date.now();
            obj.category = val.category || [];
            obj.content = val.content && val.content.$t ? val.content.$t : null;

            // Medium Support via @sstrubberg
            if (val['content:encoded']) {
                obj.content_encoded = val['content:encoded'];
                obj.content = obj.content_encoded;
            }
            // Captivate Support via @cvburgess
            if (val['podcast:transcript']) {
                obj.podcast_transcript = val['podcast:transcript']['@_url'];
            }
            if (val['itunes:subtitle']) {
                obj.itunes_subtitle = val['itunes:subtitle'];
            }
            if (val['itunes:summary']) {
                obj.itunes_summary = val['itunes:summary'];
            }
            if (val['itunes:author']) {
                obj.itunes_author = val['itunes:author'];
            }
            if (val['itunes:explicit']) {
                obj.itunes_explicit = val['itunes:explicit'];
            }
            if (val['itunes:duration']) {
                obj.itunes_duration = val['itunes:duration'];
            }
            if (val['itunes:season']) {
                obj.itunes_season = val['itunes:season'];
            }
            if (val['itunes:episode']) {
                obj.itunes_episode = val['itunes:episode'];
            }
            if (val['itunes:episodeType']) {
                obj.itunes_episode_type = val['itunes:episodeType'];
            }
            if (val['itunes:image']) {
                obj.itunes_image = val['itunes:image']['@_href'];
            }

            obj.duration = global.normalizeEpisodeDuration(obj.itunes_duration);

            let duration_formatted = '';
            if (obj.duration !== '' && typeof obj.duration === 'string') {
                const timeObject = global.parseFeedEpisodeDuration(obj.duration.split(':'));
                if (timeObject.hours === '0' && timeObject.minutes === '0') {
                    duration_formatted = '';
                } else if (timeObject !== {}) {
                    duration_formatted = (timeObject.hours !== '0' ? timeObject.hours + 'h ' : '') + timeObject.minutes + 'min';
                }
            }
            obj.duration_formatted = obj.duration === '' ? '-' : duration_formatted;

            obj.description = obj.itunes_subtitle || val['description'];

            obj.enclosures = val.enclosure ? Array.isArray(val.enclosure) ? val.enclosure : [val.enclosure] : [];

            if (val['media:thumbnail']) {
                obj.media = val.media || {};
                obj.media.thumbnail = val['media:thumbnail'];
                obj.enclosures.push(val['media:thumbnail']);
            }

            if (val['media:content']) {
                obj.media = val.media || {};
                obj.media.content = val['media:content'];

                obj.enclosures.push(val['media:content']);
            }

            if (val['media:group']) {
                if (val['media:group']['media:title'])
                    obj.title = val['media:group']['media:title'];

                if (val['media:group']['media:description'])
                    obj.description = val['media:group']['media:description'];

                if (val['media:group']['media:thumbnail'])
                    obj.enclosures.push(val['media:group']['media:thumbnail'].url);
            }

            rss.items.push(obj);
            /* eslint-enable camelcase */
        });

    }

    return rss;
}
module.exports.parseXmlToJson = parseXmlToJson;

function updateFeedStatus(feedUrl, status) {
    const content = fs.readFileSync(global.saveFilePath, 'utf-8');

    if (content === '') {
        return;
    }

    const podcasts = JSON.parse(content);
    const podcast = podcasts.find((entry) => entry.feedUrl === feedUrl);

    if (podcast && podcast.feedUrlStatus !== status) {
        podcast.feedUrlStatus = status;
        fs.writeFileSync(global.saveFilePath, JSON.stringify(podcasts, null, 2));
    }
}

