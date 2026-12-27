import {copyFile} from 'node:fs/promises';
await copyFile(new URL('../tgcloud/lib/core.js',import.meta.url), new URL('../public/core.js',import.meta.url));
console.log('Build ready: public/');
