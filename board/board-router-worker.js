'use strict';
// Routes arrows off the main thread for large boards. Receives { job, layout, connections } where
// layout.cards is an array of [id, rect] entries; replies { job, result }.
importScripts('board-model.js', 'board-query.js', 'board-layout.js', 'board-router.js');
onmessage = e => {
  const { job, layout, connections } = e.data;
  layout.cards = new Map(layout.cards);
  postMessage({ job, result: BoardRouter.route(layout, connections) });
};
