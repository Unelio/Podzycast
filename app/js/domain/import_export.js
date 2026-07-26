'use strict';

// const { dialog, BrowserWindow } = require('electron');
const fs = require('fs');
const nav = require('./nav');
const request = require('./request');
const global = require('../helper/helper_global');
const setFavorite = require('../helper/favorite').setFavorite;

function ensureOpmlExtension(filePath) {
    return filePath.endsWith('.opml') ? filePath : `${filePath}.opml`;
}

function createIndentationNode(xmlDoc, level) {
    return xmlDoc.createTextNode(`\n${'    '.repeat(level)}`);
}

module.exports = {
    import: (filePath) => {
        let data = fs.readFileSync(filePath, {encoding: 'utf-8', flag: 'r'});
        const parser = new DOMParser();
        const xmlDoc = parser.parseFromString(data, 'text/xml');

        Array.from(xmlDoc.getElementsByTagName('outline')).forEach((element) => {
            let feedUrl = element.getAttribute('xmlUrl');

            if (feedUrl) {
                request.requestPodcastFeed(feedUrl).then(result => {
                    let podcast = result;
                    let artist = podcast.items[0].author === undefined ? podcast.title : podcast.items[0].author;
                    let collection = podcast.title;
                    let artwork = podcast.image;
                    let url = feedUrl;
                    if (url) {
                        setFavorite(null, artist, collection, artwork, artwork, artwork, url);
                        nav.selectMenuItem('menu-favorites');
                        nav.showFavorites();
                    }
                });

            }
        });
    },

    export: (filePath) => {
        const targetFilePath = ensureOpmlExtension(filePath);
        const JsonContent = JSON.parse(fs.readFileSync(global.saveFilePath, 'utf-8'));

        let rootString = '<opml version="1.0"></opml>';
        let parser = new DOMParser();
        let xmlDoc = parser.parseFromString(rootString, 'text/xml');
        let root = xmlDoc.getElementsByTagName('opml')[0];
        let head = xmlDoc.createElement('head');
        let title = xmlDoc.createElement('title');
        title.innerHTML = 'Podzycast Export';
        let dateCreated = xmlDoc.createElement('dateCreated');
        dateCreated.innerHTML = (new Date(Date.now())).toUTCString();
        let dateModified = xmlDoc.createElement('dateModified');
        dateModified.innerHTML = (new Date(Date.now())).toUTCString();
        head.appendChild(createIndentationNode(xmlDoc, 2));
        head.appendChild(title);
        head.appendChild(createIndentationNode(xmlDoc, 2));
        head.appendChild(dateCreated);
        head.appendChild(createIndentationNode(xmlDoc, 2));
        head.appendChild(dateModified);
        head.appendChild(createIndentationNode(xmlDoc, 1));
        let body = xmlDoc.createElement('body');
        root.appendChild(createIndentationNode(xmlDoc, 1));
        root.appendChild(head);
        root.appendChild(createIndentationNode(xmlDoc, 1));
        root.appendChild(body);
        root.appendChild(createIndentationNode(xmlDoc, 0));

        JsonContent.forEach(element => {
            let type = xmlDoc.createAttribute('type');
            type.nodeValue = 'rss';
            let text = xmlDoc.createAttribute('text');
            let title = xmlDoc.createAttribute('title');
            let xmlUrl = xmlDoc.createAttribute('xmlUrl');
            let outline = xmlDoc.createElement('outline');
            text.nodeValue = element.collectionName;
            title.nodeValue = element.collectionName;
            xmlUrl.nodeValue = element.feedUrl;
            outline.setAttributeNode(type);
            outline.setAttributeNode(text);
            outline.setAttributeNode(title);
            outline.setAttributeNode(xmlUrl);
            body.appendChild(createIndentationNode(xmlDoc, 2));
            body.appendChild(outline);
        });
        body.appendChild(createIndentationNode(xmlDoc, 1));

        let serializer = new XMLSerializer();
        let xmlString = serializer.serializeToString(xmlDoc);
        fs.writeFileSync(targetFilePath, xmlString);
        fs.close();
    }
};
