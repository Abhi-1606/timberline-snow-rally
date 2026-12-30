// Optional recordings. Every entry is optional: anything not listed, missing or unreadable uses the generated sound.
// See docs/ASSET-SHOPPING-LIST.md for what to record or buy, and assets/CREDITS.md for licences.
//
// engines: one entry per car in rally-garage.js order. Each set is a list of [rpm, file] loops.
//   {on:[[900,'alpine-900-on.ogg'], ...], off:[...], interiorOn:[...], interiorOff:[...]}
// points: single recorded loops that replace one generated loop: {6500:{rpm:<true rpm>,on:'file or data URL',off:...}}
// surfaces: snow, fresh, ice, gravel, mud, wood, asphalt, squeal, brake, wind   (one looping file each)
// shots: pop, shift, blowoff, starter, stone, thump, fence, tree, rock, vehicle, snowbank, glass, debris ... (list of files)
export const rallySoundFiles={
  folder:'assets/audio/',
  engines:[null,null,null,null],
  points:[null,null,null,null],
  surfaces:{},
  shots:{}
};
