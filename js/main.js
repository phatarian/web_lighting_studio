import { App } from './App.js';

const app = new App();
app.start();
if (new URLSearchParams(location.search).has('debug')) window.__phatarian = app;   // test/debug hook, off by default
